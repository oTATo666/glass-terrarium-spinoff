import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BattleEngine } from '@/core';
import {
  LocalTabTransport,
  MultiplayerSession,
  evaluateVersionManifest,
  normalizeInviteCode,
} from '@/network';
import type {
  IMultiplayerTransport,
  InviteRoomRole,
  LockstepWireMessage,
  UnitId,
  VersionManifest,
} from '@/types';
import {
  APP_BUILD_ID,
  APP_VERSION,
  LOCKSTEP_HASH_INTERVAL_TICKS,
  LOCKSTEP_TURN_TICKS,
  MAX_HEARTS,
  MIRROR_SUM_Y,
  MULTIPLAYER_PROTOCOL_VERSION,
} from '@/types';

const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;
const MAX_MESSAGE_BYTES = 32768;

interface WireLogEntry {
  readonly room: string;
  readonly from: InviteRoomRole;
  readonly msg: LockstepWireMessage;
}

class SimulatedRelayTransport implements IMultiplayerTransport {
  readonly mode = 'WS_RELAY' as const;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private closed = false;

  constructor(
    private readonly hub: SimulatedRelayHub,
    readonly roomCode: string,
    readonly role: InviteRoomRole,
  ) {}

  send(msg: LockstepWireMessage): void {
    if (this.closed) return;
    const raw = JSON.stringify(msg);
    if (raw.length > MAX_MESSAGE_BYTES) return;
    const parsed = JSON.parse(raw) as LockstepWireMessage;
    this.hub.relay(this, parsed);
  }

  onMessage(handler: (msg: LockstepWireMessage) => void): void {
    this.messageHandler = handler;
  }

  onOpen(handler: () => void): void {
    this.openHandler = handler;
  }

  onClose(handler: (reason: string) => void): void {
    this.closeHandler = handler;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.hub.disconnect(this, '已退出联机房间');
    this.closeHandler?.('已退出联机房间');
  }

  deliverOpen(): void {
    if (!this.closed) this.openHandler?.();
  }

  deliverMessage(msg: LockstepWireMessage): void {
    if (!this.closed) this.messageHandler?.(msg);
  }

  deliverRemoteClose(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    this.closeHandler?.(reason);
  }
}

/**
 * 模拟 Cloudflare Durable Object（InviteRoomDO）1v1 中继语义：
 * - 房间严格限制 1 HOST + 1 GUEST；重复角色或第 3 人收到 REJECT(ROOM_FULL) 且不干扰已连接双方；
 * - 全部报文经 JSON 序列化/反序列化往返，验证线协议保真；
 * - 支持模拟网络突然中断并向对端派发 LEAVE，释放该角色座位以供重连。
 */
class SimulatedRelayHub {
  private readonly rooms = new Map<string, Map<InviteRoomRole, SimulatedRelayTransport>>();
  readonly wireLog: WireLogEntry[] = [];

  connect(inviteCode: string, role: InviteRoomRole): SimulatedRelayTransport {
    const roomCode = normalizeInviteCode(inviteCode);
    if (!ROOM_CODE_PATTERN.test(roomCode)) {
      throw new Error(`无效邀请码: ${inviteCode}`);
    }
    const transport = new SimulatedRelayTransport(this, roomCode, role);
    let room = this.rooms.get(roomCode);
    if (!room) {
      room = new Map<InviteRoomRole, SimulatedRelayTransport>();
      this.rooms.set(roomCode, room);
    }

    const roleTaken = room.has(role);
    if (room.size >= 2 || roleTaken) {
      queueMicrotask(() => {
        const rejectMsg: LockstepWireMessage = {
          type: 'REJECT',
          reason: 'ROOM_FULL',
          message: roleTaken
            ? `该身份 (${role === 'HOST' ? '房主' : '受邀方'}) 已被占用。`
            : '房间已满（仅限 1v1 两人受邀对战）。',
        };
        transport.deliverMessage(rejectMsg);
        transport.deliverRemoteClose('room_full');
      });
      return transport;
    }

    room.set(role, transport);
    return transport;
  }

  relay(sender: SimulatedRelayTransport, msg: LockstepWireMessage): void {
    const room = this.rooms.get(sender.roomCode);
    if (!room || room.get(sender.role) !== sender) return;
    this.wireLog.push({ room: sender.roomCode, from: sender.role, msg });
    for (const [peerRole, peer] of room.entries()) {
      if (peerRole === sender.role || peer === sender) continue;
      peer.deliverMessage(msg);
    }
  }

  disconnect(socket: SimulatedRelayTransport, reason: string): void {
    const room = this.rooms.get(socket.roomCode);
    if (!room || room.get(socket.role) !== socket) return;
    room.delete(socket.role);
    for (const [peerRole, peer] of room.entries()) {
      if (peerRole === socket.role) continue;
      const leaveMsg: LockstepWireMessage = {
        type: 'LEAVE',
        role: socket.role,
        reason,
      };
      this.wireLog.push({ room: socket.roomCode, from: socket.role, msg: leaveMsg });
      peer.deliverMessage(leaveMsg);
    }
    if (room.size === 0) {
      this.rooms.delete(socket.roomCode);
    }
  }

  drop(inviteCode: string, role: InviteRoomRole, reason: string): void {
    const roomCode = normalizeInviteCode(inviteCode);
    const room = this.rooms.get(roomCode);
    const target = room?.get(role);
    if (!target) return;
    target.deliverRemoteClose(reason);
    this.disconnect(target, reason);
  }
}

class MemoryBroadcastChannel {
  private static readonly bus = new Map<string, Set<MemoryBroadcastChannel>>();
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  private closed = false;

  constructor(private readonly name: string) {
    let set = MemoryBroadcastChannel.bus.get(name);
    if (!set) {
      set = new Set<MemoryBroadcastChannel>();
      MemoryBroadcastChannel.bus.set(name, set);
    }
    set.add(this);
  }

  postMessage(data: unknown): void {
    if (this.closed) return;
    const peers = MemoryBroadcastChannel.bus.get(this.name);
    if (!peers) return;
    const cloned = JSON.parse(JSON.stringify(data)) as unknown;
    for (const peer of Array.from(peers)) {
      if (peer === this || peer.closed) continue;
      peer.onmessage?.({ data: cloned } as MessageEvent<unknown>);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    const peers = MemoryBroadcastChannel.bus.get(this.name);
    peers?.delete(this);
    if (peers && peers.size === 0) {
      MemoryBroadcastChannel.bus.delete(this.name);
    }
  }

  static reset(): void {
    MemoryBroadcastChannel.bus.clear();
  }
}

async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

function runFullLockstepMatch(
  seed: number,
  inviteCode: string,
  hostDeck: readonly UnitId[],
  guestDeck: readonly UnitId[],
) {
  const hub = new SimulatedRelayHub();
  // 双端故意从不同的单机场景和种子启动，验证 startOnlineMatch 的彻底重置与对称性
  const hostEngine = new BattleEngine({ seed: 101, scenario: 'SIEGE_NIGHTMARE' });
  const guestEngine = new BattleEngine({ seed: 999, scenario: 'BOSS_LANDLADY' });

  const hostSession = new MultiplayerSession({
    onMatchStart: (cfg) => hostEngine.startOnlineMatch(cfg),
  });
  const guestSession = new MultiplayerSession({
    onMatchStart: (cfg) => guestEngine.startOnlineMatch(cfg),
  });

  const tHost = hub.connect(inviteCode, 'HOST');
  const tGuest = hub.connect(inviteCode, 'GUEST');
  hostSession.attachTransport(tHost, 'HOST', inviteCode, {
    nickname: '验收房主',
    deckUnitIds: hostDeck,
  });
  guestSession.attachTransport(tGuest, 'GUEST', inviteCode, {
    nickname: '验收访客',
    deckUnitIds: guestDeck,
  });

  tHost.deliverOpen();
  tGuest.deliverOpen();

  expect(hostSession.getSnapshot().state).toBe('CONNECTED');
  expect(guestSession.getSnapshot().state).toBe('CONNECTED');
  expect(hostSession.getSnapshot().peerConnected).toBe(true);
  expect(guestSession.getSnapshot().peerConnected).toBe(true);

  expect(hostSession.startMatch(seed)).toBe(true);
  expect(hostEngine.computeStateHash()).toBe(guestEngine.computeStateHash());

  const frameHashes: number[] = [];
  let roundsPlayed = 1;
  let lastQueuedRoundResult = 0;
  const maxTurns = 4500;
  let totalTurns = 0;

  for (let turn = 0; turn < maxTurns; turn += 1) {
    const hView = hostEngine.getRenderSnapshot('PLAYER');
    const gView = guestEngine.getRenderSnapshot('ENEMY');

    if (hView.hud.phase === 'MATCH_END') {
      expect(gView.hud.phase).toBe('MATCH_END');
      break;
    }

    if (hView.hud.phase === 'COMBAT') {
      // 房主高频出兵 + 桌边道具 + 轮盘，确保稳定推动各回合至结算
      if (turn % 14 === 0) {
        const hostEnergy = hView.hud.player.deployEnergy ?? 0;
        const tax = (hView.hud.deployOverheatStacks ?? 0) * 8;
        const affordable = hView.hud.draftCards.find(
          (card) => hostEnergy >= (card.cost ?? 20) + tax,
        );
        if (affordable) {
          hostSession.queueLocalCommand({
            type: 'DEPLOY_CARD',
            cardId: affordable.cardId,
            tick: hostEngine.tick,
            deployX: 2200 + ((turn * 379) % 4600),
            deployY: 8600 + ((turn * 173) % 1000),
          });
        }
      }
      if (turn % 120 === 30) {
        hostSession.queueLocalCommand({
          type: 'USE_DESK_TOOL',
          toolId: 'OVERDRAFT',
          tick: hostEngine.tick,
        });
      }
      if (turn % 160 === 70) {
        hostSession.queueLocalCommand({
          type: 'USE_DESK_TOOL',
          toolId: 'REDACTION',
          tick: hostEngine.tick,
        });
      }
      if (turn % 90 === 45) {
        hostSession.queueLocalCommand({
          type: 'REFRESH_DRAFT',
          tick: hostEngine.tick,
        });
      }
      if (turn % 50 === 12) {
        hostSession.queueLocalCommand({
          type: 'ROULETTE_ACTION',
          action: turn % 100 === 12 ? 'PEEK' : 'SHOOT_ENEMY',
          tick: hostEngine.tick,
        });
      }
      if (turn % 150 === 95) {
        hostSession.queueLocalCommand({
          type: 'ROULETTE_ACTION',
          action: 'RELOAD',
          tick: hostEngine.tick,
        });
      }

      // 受邀方低频出兵（含受邀方下半场坐标，覆盖 MIRROR_SUM_Y 镜像映射）+ 越权指令拦截验证
      if (turn % 40 === 6) {
        const guestEnergy = gView.hud.player.deployEnergy ?? 0;
        const gCard = gView.hud.draftCards.find((card) => guestEnergy >= (card.cost ?? 20));
        if (gCard) {
          guestSession.queueLocalCommand({
            type: 'DEPLOY_CARD',
            cardId: gCard.cardId,
            tick: guestEngine.tick,
            deployX: 2800 + ((turn * 251) % 3600),
            deployY: turn % 80 === 6 ? 8800 : 9100,
          });
        }
      }
      if (turn % 140 === 50) {
        guestSession.queueLocalCommand({
          type: 'USE_DESK_TOOL',
          toolId: 'OVERDRAFT',
          tick: guestEngine.tick,
        });
      }
      if (turn % 110 === 20) {
        guestSession.queueLocalCommand({
          type: 'ROULETTE_ACTION',
          action: turn % 220 === 20 ? 'PEEK' : 'SHOOT_SELF',
          tick: guestEngine.tick,
        });
      }
      if (turn === 15) {
        // 验证单机破坏性指令在 PVP_ONLINE 下被双端一致拦截
        hostSession.queueLocalCommand({
          type: 'SWITCH_SCENARIO',
          scenario: 'SIEGE_NIGHTMARE',
          tick: hostEngine.tick,
        });
        guestSession.queueLocalCommand({
          type: 'TOGGLE_SPEED',
          requested2x: true,
          tick: guestEngine.tick,
        });
      }
    } else if (hView.hud.phase === 'ROUND_RESULT') {
      expect(gView.hud.phase).toBe('ROUND_RESULT');
      expect(gView.hud.player.hearts).toBe(hView.hud.enemy.hearts);
      expect(gView.hud.enemy.hearts).toBe(hView.hud.player.hearts);
      if (lastQueuedRoundResult !== hView.hud.round) {
        lastQueuedRoundResult = hView.hud.round;
        roundsPlayed = hView.hud.round + 1;
        if (hView.hud.round === 1) {
          hostSession.queueLocalCommand({ type: 'START_NEXT_ROUND', tick: hostEngine.tick });
        } else if (hView.hud.round === 2) {
          // 双方同时发送 START_NEXT_ROUND，验证回合推进幂等性
          hostSession.queueLocalCommand({ type: 'START_NEXT_ROUND', tick: hostEngine.tick });
          guestSession.queueLocalCommand({ type: 'START_NEXT_ROUND', tick: guestEngine.tick });
        } else {
          guestSession.queueLocalCommand({ type: 'START_NEXT_ROUND', tick: guestEngine.tick });
        }
      }
    }

    expect(hostSession.advanceStep(hostEngine)).toBe(true);
    expect(guestSession.advanceStep(guestEngine)).toBe(true);
    expect(hostEngine.tick).toBe(guestEngine.tick);

    const hHash = hostEngine.computeStateHash();
    const gHash = guestEngine.computeStateHash();
    expect(hHash).toBe(gHash);
    frameHashes.push(hHash);
    totalTurns += 1;

    expect(hostSession.getSnapshot().desyncDetected).toBe(false);
    expect(guestSession.getSnapshot().desyncDetected).toBe(false);
  }

  const hostSnap = hostEngine.getRenderSnapshot('PLAYER');
  const guestSnap = guestEngine.getRenderSnapshot('ENEMY');
  const hashExchangesCount = hub.wireLog.filter(
    (entry) => entry.msg.type === 'LOCKSTEP_FRAME' && entry.msg.stateHash !== null,
  ).length;

  return {
    totalTurns,
    finalTick: hostEngine.tick,
    roundsPlayed,
    frameHashes,
    finalHash: hostEngine.computeStateHash(),
    hostSnap,
    guestSnap,
    hashExchangesCount,
    wireLog: hub.wireLog,
  };
}

describe('双客户端锁步一致性自动化验收（Task 1）', () => {
  it('同房间双客户端跑完整局（MATCH_END），每帧 state hash 完全一致且两次运行比特级可复现', () => {
    const hostDeck: readonly UnitId[] = ['A01', 'A02', 'B01', 'C02', 'D01'];
    const guestDeck: readonly UnitId[] = ['A05', 'B04', 'C03', 'C04', 'D02'];

    const run1 = runFullLockstepMatch(20270101, 'ACPT27', hostDeck, guestDeck);

    expect(run1.hostSnap.hud.phase).toBe('MATCH_END');
    expect(run1.guestSnap.hud.phase).toBe('MATCH_END');
    expect(run1.hostSnap.settlement?.matchEnded).toBe(true);
    expect(run1.guestSnap.settlement?.matchEnded).toBe(true);
    expect(run1.roundsPlayed).toBeGreaterThanOrEqual(MAX_HEARTS);
    expect(run1.totalTurns).toBeGreaterThan(50);
    expect(run1.frameHashes.length).toBe(run1.totalTurns);
    expect(run1.finalTick).toBe(run1.totalTurns * LOCKSTEP_TURN_TICKS);
    expect(run1.hashExchangesCount).toBeGreaterThanOrEqual(2);
    expect(run1.finalTick).toBeGreaterThanOrEqual(LOCKSTEP_HASH_INTERVAL_TICKS);

    // 验证终局镜像视角完全对称
    expect(run1.guestSnap.hud.player.hp).toBe(run1.hostSnap.hud.enemy.hp);
    expect(run1.guestSnap.hud.enemy.hp).toBe(run1.hostSnap.hud.player.hp);
    expect(run1.guestSnap.hud.player.hearts).toBe(run1.hostSnap.hud.enemy.hearts);
    expect(run1.guestSnap.hud.enemy.hearts).toBe(run1.hostSnap.hud.player.hearts);
    expect(run1.hostSnap.hud.activeScenarioId).toBe('PVP_ONLINE');
    expect(run1.guestSnap.hud.activeScenarioId).toBe('PVP_ONLINE');

    // 验证线协议握手包含 HELLO / WELCOME / START_MATCH
    expect(run1.wireLog.some((e) => e.msg.type === 'HELLO')).toBe(true);
    expect(run1.wireLog.some((e) => e.msg.type === 'WELCOME')).toBe(true);
    expect(run1.wireLog.some((e) => e.msg.type === 'START_MATCH')).toBe(true);

    // 可重复性断言：同种子同卡组跑第二次，每帧 state hash 序列完全一致
    const run2 = runFullLockstepMatch(20270101, 'ACPT27', hostDeck, guestDeck);
    expect(run2.finalTick).toBe(run1.finalTick);
    expect(run2.finalHash).toBe(run1.finalHash);
    expect(run2.frameHashes).toEqual(run1.frameHashes);
  });

  it('断线冻结、同房间重连恢复并继续每帧哈希一致（Relay 中继 + LocalTab 双路径）', async () => {
    // 2A: SimulatedRelayHub 突然断线 -> 房主冻结 -> 第 3 人挤房被拒 -> 原座位重连开新局 + 过滤旧 matchId 帧
    const hub = new SimulatedRelayHub();
    const hostEngine = new BattleEngine({ seed: 20270102, scenario: 'PVP_ONLINE' });
    const guestEngine1 = new BattleEngine({ seed: 20270102, scenario: 'PVP_ONLINE' });

    const hostSession = new MultiplayerSession({
      onMatchStart: (cfg) => hostEngine.startOnlineMatch(cfg),
    });
    const guestSession1 = new MultiplayerSession({
      onMatchStart: (cfg) => guestEngine1.startOnlineMatch(cfg),
    });

    const hostDeck: readonly UnitId[] = ['A01', 'A02', 'B01', 'C02', 'D01'];
    const guestDeck: readonly UnitId[] = ['A05', 'B04', 'C03', 'C04', 'D02'];

    const tHost = hub.connect('RCN888', 'HOST');
    const tGuest1 = hub.connect('RCN888', 'GUEST');
    hostSession.attachTransport(tHost, 'HOST', 'RCN888', {
      nickname: '房主',
      deckUnitIds: hostDeck,
    });
    guestSession1.attachTransport(tGuest1, 'GUEST', 'RCN888', {
      nickname: '访客1',
      deckUnitIds: guestDeck,
    });
    tHost.deliverOpen();
    tGuest1.deliverOpen();

    expect(hostSession.startMatch(20270102)).toBe(true);
    for (let turn = 0; turn < 25; turn += 1) {
      if (turn === 2) {
        const hCard = hostEngine.getRenderSnapshot('PLAYER').hud.draftCards[0];
        const gCard = guestEngine1.getRenderSnapshot('ENEMY').hud.draftCards[0];
        hostSession.queueLocalCommand({
          type: 'DEPLOY_CARD',
          cardId: hCard.cardId,
          tick: hostEngine.tick,
          deployX: 3000,
          deployY: 8800,
        });
        guestSession1.queueLocalCommand({
          type: 'DEPLOY_CARD',
          cardId: gCard.cardId,
          tick: guestEngine1.tick,
          deployX: 5200,
          deployY: 9000,
        });
      }
      expect(hostSession.advanceStep(hostEngine)).toBe(true);
      expect(guestSession1.advanceStep(guestEngine1)).toBe(true);
      expect(hostEngine.computeStateHash()).toBe(guestEngine1.computeStateHash());
    }
    expect(hostEngine.tick).toBe(50);

    // 模拟访客网络突然断开
    hub.drop('RCN888', 'GUEST', '网络波动断开');
    expect(hostSession.getSnapshot().state).toBe('DISCONNECTED');
    expect(hostSession.getSnapshot().peerConnected).toBe(false);
    expect(hostSession.getSnapshot().errorMessage).toContain('网络波动断开');
    // 断线后绝不回退单人推进
    expect(hostSession.advanceStep(hostEngine)).toBe(false);
    expect(hostEngine.tick).toBe(50);

    // 同房间重连：新访客会话接管空出的 GUEST 座位
    const guestEngine2 = new BattleEngine({ seed: 7777, scenario: 'SIEGE_NIGHTMARE' });
    const guestSession2 = new MultiplayerSession({
      onMatchStart: (cfg) => guestEngine2.startOnlineMatch(cfg),
    });
    const tGuest2 = hub.connect('RCN888', 'GUEST');
    guestSession2.attachTransport(tGuest2, 'GUEST', 'RCN888', {
      nickname: '访客重连',
      deckUnitIds: guestDeck,
    });
    tGuest2.deliverOpen();

    expect(hostSession.getSnapshot().state).toBe('CONNECTED');
    expect(guestSession2.getSnapshot().state).toBe('CONNECTED');
    expect(hostSession.getSnapshot().peerConnected).toBe(true);
    expect(guestSession2.getSnapshot().peerConnected).toBe(true);
    // 重连成功后必须清空上一次断线遗留的错误文案
    expect(hostSession.getSnapshot().errorMessage).toBeNull();
    expect(guestSession2.getSnapshot().errorMessage).toBeNull();

    // 双方就座后第 3 人尝试挤房，必须收到 ROOM_FULL 且不影响已重连双方
    const intruderSession = new MultiplayerSession();
    const tIntruder = hub.connect('RCN888', 'GUEST');
    intruderSession.attachTransport(tIntruder, 'GUEST', 'RCN888');
    await flushMicrotasks();
    expect(intruderSession.getSnapshot().state).toBe('ERROR');
    expect(intruderSession.getSnapshot().errorMessage).toContain('已被占用');
    expect(hostSession.getSnapshot().peerConnected).toBe(true);

    // 访客请求重开（matchId = 2）
    guestSession2.requestRematch(20270103);
    expect(hostSession.isInMatch()).toBe(true);
    expect(guestSession2.isInMatch()).toBe(true);
    expect(hostEngine.computeStateHash()).toBe(guestEngine2.computeStateHash());

    // 向线协议注入一条陈旧 matchId = 1 的旧帧，必须被忽略
    tGuest2.send({
      type: 'LOCKSTEP_FRAME',
      matchId: 1,
      turn: 0,
      faction: 'ENEMY',
      commands: [],
      stateHash: 12345678,
    });

    for (let turn = 0; turn < 40; turn += 1) {
      if (turn === 3) {
        const hCard = hostEngine.getRenderSnapshot('PLAYER').hud.draftCards[0];
        const gCard = guestEngine2.getRenderSnapshot('ENEMY').hud.draftCards[0];
        hostSession.queueLocalCommand({
          type: 'DEPLOY_CARD',
          cardId: hCard.cardId,
          tick: hostEngine.tick,
          deployX: 3600,
          deployY: 8700,
        });
        guestSession2.queueLocalCommand({
          type: 'DEPLOY_CARD',
          cardId: gCard.cardId,
          tick: guestEngine2.tick,
          deployX: 4800,
          deployY: 9100,
        });
      }
      if (turn === 12) {
        guestSession2.queueLocalCommand({
          type: 'USE_DESK_TOOL',
          toolId: 'OVERDRAFT',
          tick: guestEngine2.tick,
        });
      }
      if (turn === 18) {
        hostSession.queueLocalCommand({
          type: 'ROULETTE_ACTION',
          action: 'PEEK',
          tick: hostEngine.tick,
        });
      }
      expect(hostSession.advanceStep(hostEngine)).toBe(true);
      expect(guestSession2.advanceStep(guestEngine2)).toBe(true);
      expect(hostEngine.computeStateHash()).toBe(guestEngine2.computeStateHash());
    }
    expect(hostSession.getSnapshot().desyncDetected).toBe(false);
    expect(guestSession2.getSnapshot().desyncDetected).toBe(false);

    // 验证镜像坐标一致
    const hEntities = hostEngine.getRenderSnapshot('PLAYER').entities;
    const gEntities = guestEngine2.getRenderSnapshot('ENEMY').entities;
    if (hEntities.length > 0) {
      const sample = hEntities[0];
      const mirrored = gEntities.find((e) => e.entityId === sample.entityId);
      expect(mirrored?.pos.y).toBe(MIRROR_SUM_Y - sample.pos.y);
    }

    // 2B: LocalTabTransport 断线退出后新访客重连回归（验证 boundPeerId 正确释放）
    const globalWithBC = globalThis as { BroadcastChannel?: unknown };
    const prevBC = globalWithBC.BroadcastChannel;
    globalWithBC.BroadcastChannel = MemoryBroadcastChannel;
    MemoryBroadcastChannel.reset();
    try {
      const ltHostEngine = new BattleEngine({ seed: 20270109, scenario: 'PVP_ONLINE' });
      const ltGuestEngine2 = new BattleEngine({ seed: 20270109, scenario: 'PVP_ONLINE' });
      const ltHost = new MultiplayerSession({
        onMatchStart: (cfg) => ltHostEngine.startOnlineMatch(cfg),
      });
      const ltGuest1 = new MultiplayerSession();
      const ltGuest2 = new MultiplayerSession({
        onMatchStart: (cfg) => ltGuestEngine2.startOnlineMatch(cfg),
      });

      await ltHost.createRoom({
        mode: 'LOCAL_TAB',
        nickname: '本地房主',
        deckUnitIds: hostDeck,
        inviteCode: 'TAB202',
      });
      ltGuest1.joinRoom({
        mode: 'LOCAL_TAB',
        nickname: '本地访客1',
        deckUnitIds: guestDeck,
        inviteCode: 'TAB202',
      });
      await flushMicrotasks();
      expect(ltHost.getSnapshot().peerConnected).toBe(true);
      expect(ltGuest1.getSnapshot().peerConnected).toBe(true);

      // 访客 1 离开后，房主释放绑定并收到 LEAVE
      ltGuest1.leaveRoom(true);
      await flushMicrotasks();
      expect(ltHost.getSnapshot().state).toBe('DISCONNECTED');
      expect(ltHost.getSnapshot().peerConnected).toBe(false);

      // 访客 2 凭新 clientId 重连，不应被误判为 ROOM_FULL
      ltGuest2.joinRoom({
        mode: 'LOCAL_TAB',
        nickname: '本地访客2',
        deckUnitIds: guestDeck,
        inviteCode: 'TAB202',
      });
      await flushMicrotasks();
      expect(ltGuest2.getSnapshot().state).toBe('CONNECTED');
      expect(ltHost.getSnapshot().state).toBe('CONNECTED');
      expect(ltHost.getSnapshot().peerConnected).toBe(true);
      expect(ltHost.getSnapshot().errorMessage).toBeNull();
      expect(ltGuest2.getSnapshot().errorMessage).toBeNull();

      expect(ltHost.startMatch(20270110)).toBe(true);
      await flushMicrotasks();
      for (let turn = 0; turn < 15; turn += 1) {
        expect(ltHost.advanceStep(ltHostEngine)).toBe(true);
        expect(ltGuest2.advanceStep(ltGuestEngine2)).toBe(true);
        expect(ltHostEngine.computeStateHash()).toBe(ltGuestEngine2.computeStateHash());
      }

      // 保持对 LocalTabTransport 类型的显式回归引用
      const probe = new LocalTabTransport('TAB999', 'HOST');
      probe.close();
      ltHost.leaveRoom(false);
      ltGuest2.leaveRoom(false);
    } finally {
      MemoryBroadcastChannel.reset();
      if (prevBC === undefined) {
        delete globalWithBC.BroadcastChannel;
      } else {
        globalWithBC.BroadcastChannel = prevBC;
      }
    }
  });

  it('旧协议 v1 被双向拒绝、房间不被污染，且 public/version.json 正确拦截协议 v1', () => {
    expect(MULTIPLAYER_PROTOCOL_VERSION).toBe(2);

    // 3A: v1 访客连接 v2 房主 -> REJECT(PROTOCOL_MISMATCH)，房间仍可正常接受 v2 访客
    const hub = new SimulatedRelayHub();
    const hostEngine = new BattleEngine({ seed: 20270104, scenario: 'PVP_ONLINE' });
    const v2GuestEngine = new BattleEngine({ seed: 20270104, scenario: 'PVP_ONLINE' });

    const hostSession = new MultiplayerSession({
      onMatchStart: (cfg) => hostEngine.startOnlineMatch(cfg),
    });
    const legacyGuest = new MultiplayerSession();

    const tHost = hub.connect('OLDV01', 'HOST');
    const tLegacy = hub.connect('OLDV01', 'GUEST');
    hostSession.attachTransport(tHost, 'HOST', 'OLDV01', {
      nickname: '新版房主',
      deckUnitIds: ['A01', 'A02', 'B01', 'C02', 'D01'],
    });
    legacyGuest.attachTransport(tLegacy, 'GUEST', 'OLDV01', {
      nickname: '旧版v1访客',
      deckUnitIds: ['A05', 'B04', 'C03', 'C04', 'D02'],
      protocolVersion: 1,
    });
    tHost.deliverOpen();
    tLegacy.deliverOpen();

    const rejectEntry = hub.wireLog.find(
      (entry) => entry.room === 'OLDV01' && entry.from === 'HOST' && entry.msg.type === 'REJECT',
    );
    expect(rejectEntry).toBeDefined();
    if (rejectEntry?.msg.type === 'REJECT') {
      expect(rejectEntry.msg.reason).toBe('PROTOCOL_MISMATCH');
    }
    expect(legacyGuest.getSnapshot().state).toBe('ERROR');
    expect(legacyGuest.getSnapshot().peerConnected).toBe(false);
    expect(legacyGuest.getSnapshot().errorMessage).toContain('协议');
    expect(hostSession.getSnapshot().peerConnected).toBe(false);
    expect(hostSession.startMatch(20270104)).toBe(false);

    // 房间未被旧协议拒绝污染：合法 v2 访客随后加入并顺利跑通 10 回合
    const v2Guest = new MultiplayerSession({
      onMatchStart: (cfg) => v2GuestEngine.startOnlineMatch(cfg),
    });
    const tV2Guest = hub.connect('OLDV01', 'GUEST');
    v2Guest.attachTransport(tV2Guest, 'GUEST', 'OLDV01', {
      nickname: '新版v2访客',
      deckUnitIds: ['A05', 'B04', 'C03', 'C04', 'D02'],
      protocolVersion: 2,
    });
    tV2Guest.deliverOpen();

    expect(hostSession.getSnapshot().state).toBe('CONNECTED');
    expect(v2Guest.getSnapshot().state).toBe('CONNECTED');
    expect(hostSession.getSnapshot().errorMessage).toBeNull();
    expect(hostSession.startMatch(20270104)).toBe(true);
    for (let turn = 0; turn < 10; turn += 1) {
      expect(hostSession.advanceStep(hostEngine)).toBe(true);
      expect(v2Guest.advanceStep(v2GuestEngine)).toBe(true);
      expect(hostEngine.computeStateHash()).toBe(v2GuestEngine.computeStateHash());
    }

    // 3B: v1 房主向 v2 访客发送 WELCOME -> v2 访客进入 ERROR
    const hub2 = new SimulatedRelayHub();
    const newGuest = new MultiplayerSession();
    const tFakeHost = hub2.connect('OLDV02', 'HOST');
    const tNewGuest = hub2.connect('OLDV02', 'GUEST');
    newGuest.attachTransport(tNewGuest, 'GUEST', 'OLDV02');
    tFakeHost.send({
      type: 'WELCOME',
      inviteCode: 'OLDV02',
      hostNickname: '旧版v1房主',
      hostDeckUnitIds: ['A01', 'A02', 'B01', 'C02', 'D01'],
      appVersion: APP_VERSION,
      buildId: '20261230-mp1',
      protocolVersion: 1,
    });
    expect(newGuest.getSnapshot().state).toBe('ERROR');
    expect(newGuest.getSnapshot().peerConnected).toBe(false);
    expect(newGuest.getSnapshot().errorMessage).toContain('协议');

    // 3C: public/version.json 强校验 minCompatibleProtocol === 2
    const manifestPath = path.resolve(process.cwd(), 'public', 'version.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as VersionManifest;
    expect(manifest.minCompatibleProtocol).toBe(2);

    const legacyCheck = evaluateVersionManifest(manifest, APP_VERSION, APP_BUILD_ID, 1);
    expect(legacyCheck.status).toBe('PROTOCOL_OUTDATED');
    expect(legacyCheck.forceReload).toBe(true);

    const currentCheck = evaluateVersionManifest(manifest, APP_VERSION, APP_BUILD_ID, 2);
    expect(currentCheck.status).toBe('UP_TO_DATE');
  });
});
