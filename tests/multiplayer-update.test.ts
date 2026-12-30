import { describe, expect, it } from 'vitest';
import { BattleEngine } from '@/core';
import {
  MultiplayerSession,
  buildInviteUrl,
  checkForAppUpdate,
  compareSemver,
  decodeSignalToken,
  encodeSignalToken,
  evaluateVersionManifest,
  normalizeInviteCode,
  readInviteCodeFromUrl,
} from '@/network';
import type { IMultiplayerTransport, LockstepWireMessage, VersionManifest } from '@/types';
import {
  APP_BUILD_ID,
  APP_VERSION,
  MIRROR_SUM_Y,
  MULTIPLAYER_PROTOCOL_VERSION,
} from '@/types';

class MemoryTransport implements IMultiplayerTransport {
  readonly mode = 'LOCAL_TAB' as const;
  private messageHandler: ((msg: LockstepWireMessage) => void) | null = null;
  private openHandler: (() => void) | null = null;
  private closeHandler: ((reason: string) => void) | null = null;
  private peer: MemoryTransport | null = null;
  public lastSent: LockstepWireMessage | null = null;

  static createPair(): [MemoryTransport, MemoryTransport] {
    const a = new MemoryTransport();
    const b = new MemoryTransport();
    a.peer = b;
    b.peer = a;
    return [a, b];
  }

  open(): void {
    this.openHandler?.();
  }

  send(msg: LockstepWireMessage): void {
    this.lastSent = msg;
    this.peer?.messageHandler?.(msg);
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
    this.closeHandler?.('closed');
  }
}

describe('InviteCode & UpdateChecker', () => {
  it('规范化邀请码、构建/解析 ?invite= 链接及 Base64URL 口令往返一致', () => {
    expect(normalizeInviteCode(' ab-c1 23 ')).toBe('ABC123');
    const url = buildInviteUrl('https://example.com/', '/game/', 'ab23cd');
    expect(url).toBe('https://example.com/game/?invite=AB23CD');
    expect(readInviteCodeFromUrl('?foo=1&invite=ab23cd')).toBe('AB23CD');
    expect(readInviteCodeFromUrl('?foo=1')).toBeNull();

    const token = encodeSignalToken({ kind: 'offer', code: 'ZK94MP', text: '测试口令' });
    expect(decodeSignalToken<{ kind: string; code: string; text: string }>(token)).toEqual({
      kind: 'offer',
      code: 'ZK94MP',
      text: '测试口令',
    });
  });

  it('compareSemver 与 evaluateVersionManifest 正确识别最新 / 新版本 / 协议过旧', () => {
    expect(compareSemver('0.2.0', '0.2.1')).toBe(-1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);

    const baseManifest: VersionManifest = {
      version: APP_VERSION,
      buildId: APP_BUILD_ID,
      releasedAt: '2026-12-30',
      minCompatibleProtocol: MULTIPLAYER_PROTOCOL_VERSION,
      forceReload: false,
      changelog: ['无变更'],
    };
    expect(evaluateVersionManifest(baseManifest).status).toBe('UP_TO_DATE');
    expect(evaluateVersionManifest({ ...baseManifest, buildId: '20261231-hotfix' }).status).toBe(
      'UPDATE_AVAILABLE',
    );
    expect(evaluateVersionManifest({ ...baseManifest, version: '0.3.0' }).status).toBe(
      'UPDATE_AVAILABLE',
    );
    expect(
      evaluateVersionManifest({
        ...baseManifest,
        minCompatibleProtocol: MULTIPLAYER_PROTOCOL_VERSION + 1,
      }).status,
    ).toBe('PROTOCOL_OUTDATED');
  });

  it('checkForAppUpdate 正常解析远端清单并安全捕获网络异常', async () => {
    const okRes = await checkForAppUpdate({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            version: '9.9.9',
            buildId: 'future-build',
            releasedAt: '2027-01-01',
            minCompatibleProtocol: 1,
            forceReload: false,
            changelog: ['全新 Boss'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    expect(okRes.status).toBe('UPDATE_AVAILABLE');
    expect(okRes.remoteVersion).toBe('9.9.9');
    expect(okRes.changelog).toEqual(['全新 Boss']);

    const errRes = await checkForAppUpdate({
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });
    expect(errRes.status).toBe('ERROR');
  });
});

describe('MultiplayerSession（邀请制 1v1 确定性帧同步）', () => {
  it('双端邀请配对、镜像拖拽出兵、桌边道具推进 60 ticks 后状态哈希完全一致', () => {
    const [tHost, tGuest] = MemoryTransport.createPair();
    const hostEngine = new BattleEngine({ seed: 1001, scenario: 'PVP_ONLINE' });
    const guestEngine = new BattleEngine({ seed: 1001, scenario: 'PVP_ONLINE' });

    const hostSession = new MultiplayerSession({
      onMatchStart: (cfg) => hostEngine.startOnlineMatch(cfg),
    });
    const guestSession = new MultiplayerSession({
      onMatchStart: (cfg) => guestEngine.startOnlineMatch(cfg),
    });

    const hostDeck = ['A01', 'A02', 'B01', 'C02', 'D01'];
    const guestDeck = ['A05', 'B04', 'C03', 'C04', 'D02'];

    hostSession.attachTransport(tHost, 'HOST', 'K7M9P2', {
      nickname: '房主A',
      deckUnitIds: hostDeck,
    });
    guestSession.attachTransport(tGuest, 'GUEST', 'K7M9P2', {
      nickname: '访客B',
      deckUnitIds: guestDeck,
    });

    tHost.open();
    tGuest.open();

    expect(hostSession.getSnapshot().peerConnected).toBe(true);
    expect(guestSession.getSnapshot().peerConnected).toBe(true);

    expect(hostSession.startMatch(20261230)).toBe(true);
    expect(hostSession.isInMatch()).toBe(true);
    expect(guestSession.isInMatch()).toBe(true);

    // 确认双端初始哈希相同且受邀方视角已镜像
    expect(hostEngine.computeStateHash()).toBe(guestEngine.computeStateHash());
    expect(guestEngine.getRenderSnapshot('ENEMY').hud.player.label).toBe('我方温室');

    // 房主与受邀方各下 1 张卡牌（受邀方传入自己视角下的下半场拖拽坐标）
    const hostCard = hostEngine.getRenderSnapshot('PLAYER').hud.draftCards[0];
    const guestCard = guestEngine.getRenderSnapshot('ENEMY').hud.draftCards[0];
    hostSession.queueLocalCommand({
      type: 'DEPLOY_CARD',
      cardId: hostCard.cardId,
      tick: hostEngine.tick,
      deployX: 3200,
      deployY: 8800,
    });
    guestSession.queueLocalCommand({
      type: 'DEPLOY_CARD',
      cardId: guestCard.cardId,
      tick: guestEngine.tick,
      deployX: 5400,
      deployY: 9000,
    });

    // 推进 30 个锁步回合（60 ticks）
    for (let turn = 0; turn < 30; turn += 1) {
      if (turn === 10) {
        guestSession.queueLocalCommand({
          type: 'USE_DESK_TOOL',
          toolId: 'OVERDRAFT',
          tick: guestEngine.tick,
        });
      }
      expect(hostSession.advanceStep(hostEngine)).toBe(true);
      expect(guestSession.advanceStep(guestEngine)).toBe(true);
      expect(hostEngine.computeStateHash()).toBe(guestEngine.computeStateHash());
    }

    expect(hostEngine.tick).toBe(60);
    expect(guestEngine.tick).toBe(60);
    expect(hostSession.getSnapshot().desyncDetected).toBe(false);
    expect(guestSession.getSnapshot().desyncDetected).toBe(false);

    // 验证受邀方渲染投影正确镜像了单位 y 坐标
    const hostSnap = hostEngine.getRenderSnapshot('PLAYER');
    const guestSnap = guestEngine.getRenderSnapshot('ENEMY');
    expect(guestSnap.hud.player.hp).toBe(hostSnap.hud.enemy.hp);
    expect(guestSnap.hud.enemy.hp).toBe(hostSnap.hud.player.hp);
    if (hostSnap.entities.length > 0) {
      const hEntity = hostSnap.entities[0];
      const gEntity = guestSnap.entities.find((e) => e.entityId === hEntity.entityId);
      expect(gEntity).toBeDefined();
      expect(gEntity?.pos.y).toBe(MIRROR_SUM_Y - hEntity.pos.y);
    }
  });

  it('严格执行邀请制准入：错误邀请码、协议不一致与第 3 人挤房均被拒绝', () => {
    // 1) 错误邀请码
    const [tHost1, tBadCode] = MemoryTransport.createPair();
    const host1 = new MultiplayerSession();
    const badGuest = new MultiplayerSession();
    host1.attachTransport(tHost1, 'HOST', 'AAA222');
    badGuest.attachTransport(tBadCode, 'GUEST', 'ZZZ999');
    tHost1.open();
    tBadCode.open();
    expect(badGuest.getSnapshot().state).toBe('ERROR');
    expect(badGuest.getSnapshot().errorMessage).toContain('邀请码');

    // 2) 协议不一致
    const [tHost2, tBadProto] = MemoryTransport.createPair();
    const host2 = new MultiplayerSession();
    const oldGuest = new MultiplayerSession();
    host2.attachTransport(tHost2, 'HOST', 'BBB333');
    oldGuest.attachTransport(tBadProto, 'GUEST', 'BBB333', {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION + 5,
    });
    tHost2.open();
    tBadProto.open();
    expect(oldGuest.getSnapshot().state).toBe('ERROR');
    expect(oldGuest.getSnapshot().errorMessage).toContain('协议');

    // 3) 房间已满（第 3 人）
    const [tHost3, tFirstGuest] = MemoryTransport.createPair();
    const host3 = new MultiplayerSession();
    const firstGuest = new MultiplayerSession();
    host3.attachTransport(tHost3, 'HOST', 'CCC444');
    firstGuest.attachTransport(tFirstGuest, 'GUEST', 'CCC444');
    tHost3.open();
    tFirstGuest.open();
    expect(host3.getSnapshot().peerConnected).toBe(true);

    // 模拟第 3 个访客直接向房主发 HELLO
    tFirstGuest.send({
      type: 'HELLO',
      inviteCode: 'CCC444',
      nickname: '偷渡者',
      deckUnitIds: ['A01', 'A02', 'B01', 'C02'],
      appVersion: APP_VERSION,
      buildId: APP_BUILD_ID,
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    });
    expect(tHost3.lastSent?.type).toBe('REJECT');
    if (tHost3.lastSent?.type === 'REJECT') {
      expect(tHost3.lastSent.reason).toBe('ROOM_FULL');
    }
  });
});
