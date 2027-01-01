import type {
  IMultiplayerTransport,
  InviteRoomRole,
  InviteRoomSnapshot,
  LockstepWireMessage,
  MultiplayerTransportMode,
  PlayableFaction,
  PlayerCommand,
  UnitId,
} from '@/types';
import {
  APP_BUILD_ID,
  APP_VERSION,
  LOCKSTEP_HASH_INTERVAL_TICKS,
  LOCKSTEP_TURN_TICKS,
  MIRROR_SUM_Y,
  MULTIPLAYER_PROTOCOL_VERSION,
} from '@/types';
import type { BattleEngine } from '@/core';
import {
  buildInviteUrl,
  generateInviteCode,
  generateMatchSeed,
  normalizeInviteCode,
} from './InviteCode';
import { LocalTabTransport } from './LocalTabTransport';
import { WebRtcManualTransport } from './WebRtcManualTransport';
import { WebSocketRelayTransport } from './WebSocketRelayTransport';

export interface MultiplayerSessionCallbacks {
  readonly onSnapshot?: (snapshot: InviteRoomSnapshot) => void;
  readonly onMatchStart?: (config: {
    readonly seed: number;
    readonly hostDeckUnitIds: readonly UnitId[];
    readonly guestDeckUnitIds: readonly UnitId[];
  }) => void;
}

export interface RoomActionOptions {
  readonly mode: MultiplayerTransportMode;
  readonly nickname: string;
  readonly deckUnitIds: readonly UnitId[];
  readonly inviteCode?: string;
  readonly relayUrl?: string;
}

/**
 * 邀请制 1v1 确定性帧同步会话控制器：
 * - 严格校验邀请码、双人座位上限与联机协议版本；
 * - 支持 LOCAL_TAB（同机双开）、WS_RELAY（Cloudflare Durable Object 中继）、WEBRTC_P2P（无服务器直连）；
 * - 帧同步双端严格按 PLAYER → ENEMY 规范顺序执行，每 20 ticks 交换 FNV-1a 状态哈希检测失步。
 */
export class MultiplayerSession {
  private readonly callbacks: MultiplayerSessionCallbacks;
  private transport: IMultiplayerTransport | null = null;
  private state: InviteRoomSnapshot['state'] = 'IDLE';
  private mode: MultiplayerTransportMode = 'LOCAL_TAB';
  private role: InviteRoomRole | null = null;
  private inviteCode = '';
  private localNickname = '温室管理员';
  private peerNickname = '';
  private localDeckUnitIds: UnitId[] = [];
  private peerDeckUnitIds: UnitId[] = [];
  private localReady = false;
  private peerReady = false;
  private peerConnected = false;
  private versionWarning: string | null = null;
  private errorMessage: string | null = null;
  private relayUrl = '';
  private p2pOfferToken = '';
  private p2pAnswerToken = '';

  // 帧同步运行态
  private activeMatchId = 0;
  private currentTurn = 0;
  private sentUpToTurn = -1;
  private pendingLocalCommands: PlayerCommand[] = [];
  private readonly remoteFrames = new Map<
    number,
    { readonly commands: readonly PlayerCommand[]; readonly stateHash: number | null }
  >();
  private readonly localFrames = new Map<
    number,
    { readonly commands: readonly PlayerCommand[]; readonly stateHash: number | null }
  >();
  private readonly localHashHistory = new Map<number, number>();
  private desyncDetected = false;
  private lastKnownEngineTick = 0;

  constructor(callbacks: MultiplayerSessionCallbacks = {}) {
    this.callbacks = callbacks;
  }

  getLocalFaction(): PlayableFaction {
    return this.role === 'GUEST' ? 'ENEMY' : 'PLAYER';
  }

  isInMatch(): boolean {
    return this.state === 'IN_MATCH';
  }

  getSnapshot(): InviteRoomSnapshot {
    const inviteUrl =
      this.inviteCode.length > 0 && typeof window !== 'undefined' && window.location
        ? buildInviteUrl(window.location.origin, window.location.pathname, this.inviteCode)
        : this.inviteCode.length > 0
          ? `?invite=${this.inviteCode}`
          : '';
    return {
      state: this.state,
      mode: this.mode,
      role: this.role,
      inviteCode: this.inviteCode,
      inviteUrl,
      localNickname: this.localNickname,
      peerNickname: this.peerNickname,
      localReady: this.localReady,
      peerReady: this.peerReady,
      peerConnected: this.peerConnected,
      versionWarning: this.versionWarning,
      errorMessage: this.errorMessage,
      turn: this.currentTurn,
      desyncDetected: this.desyncDetected,
      p2pOfferToken: this.p2pOfferToken,
      p2pAnswerToken: this.p2pAnswerToken,
      relayUrl: this.relayUrl,
    };
  }

  private emit(): void {
    this.callbacks.onSnapshot?.(this.getSnapshot());
  }

  private resetLockstepBuffers(): void {
    this.currentTurn = 0;
    this.sentUpToTurn = -1;
    this.pendingLocalCommands = [];
    this.remoteFrames.clear();
    this.localFrames.clear();
    this.localHashHistory.clear();
    this.desyncDetected = false;
    this.lastKnownEngineTick = 0;
  }

  /** 房主：创建邀请制房间 */
  async createRoom(options: RoomActionOptions): Promise<InviteRoomSnapshot> {
    this.leaveRoom(false);
    this.mode = options.mode;
    this.role = 'HOST';
    this.inviteCode = options.inviteCode
      ? normalizeInviteCode(options.inviteCode)
      : generateInviteCode();
    this.localNickname = options.nickname.trim() || '房主';
    this.localDeckUnitIds = options.deckUnitIds.slice();
    this.relayUrl = options.relayUrl?.trim() ?? '';
    this.localReady = true;
    this.peerReady = false;
    this.peerConnected = false;
    this.versionWarning = null;
    this.errorMessage = null;
    this.state = 'WAITING_GUEST';

    if (options.mode === 'LOCAL_TAB') {
      this.attachTransport(new LocalTabTransport(this.inviteCode, 'HOST'), 'HOST', this.inviteCode);
    } else if (options.mode === 'WS_RELAY') {
      this.attachTransport(
        new WebSocketRelayTransport(this.relayUrl, this.inviteCode, 'HOST'),
        'HOST',
        this.inviteCode,
      );
    } else {
      const rtc = new WebRtcManualTransport(this.inviteCode);
      this.attachTransport(rtc, 'HOST', this.inviteCode);
      try {
        this.p2pOfferToken = await rtc.createOfferToken();
      } catch (err) {
        this.state = 'ERROR';
        this.errorMessage = err instanceof Error ? err.message : '生成 P2P 邀请口令失败';
      }
    }

    this.emit();
    return this.getSnapshot();
  }

  /** 受邀方：凭邀请码加入房间 */
  joinRoom(options: RoomActionOptions): InviteRoomSnapshot {
    if (options.mode === 'WEBRTC_P2P') {
      this.state = 'ERROR';
      this.errorMessage = 'P2P 模式请粘贴房主的邀请口令后点击「解析口令并生成回执」';
      this.emit();
      return this.getSnapshot();
    }
    const code = normalizeInviteCode(options.inviteCode ?? '');
    if (code.length < 4) {
      this.state = 'ERROR';
      this.errorMessage = '请输入至少 4 位有效邀请码';
      this.emit();
      return this.getSnapshot();
    }

    this.leaveRoom(false);
    this.mode = options.mode;
    this.role = 'GUEST';
    this.inviteCode = code;
    this.localNickname = options.nickname.trim() || '受邀访客';
    this.localDeckUnitIds = options.deckUnitIds.slice();
    this.relayUrl = options.relayUrl?.trim() ?? '';
    this.localReady = true;
    this.peerReady = false;
    this.peerConnected = false;
    this.versionWarning = null;
    this.errorMessage = null;
    this.state = 'JOINING';

    if (options.mode === 'LOCAL_TAB') {
      this.attachTransport(new LocalTabTransport(code, 'GUEST'), 'GUEST', code);
    } else if (options.mode === 'WS_RELAY') {
      this.attachTransport(
        new WebSocketRelayTransport(this.relayUrl, code, 'GUEST'),
        'GUEST',
        code,
      );
    }
    this.emit();
    return this.getSnapshot();
  }

  /** 受邀方（P2P）：解析房主口令并生成回执口令 */
  async joinWithP2POffer(
    offerToken: string,
    nickname: string,
    deckUnitIds: readonly UnitId[],
  ): Promise<InviteRoomSnapshot> {
    this.leaveRoom(false);
    this.mode = 'WEBRTC_P2P';
    this.role = 'GUEST';
    this.localNickname = nickname.trim() || '受邀访客';
    this.localDeckUnitIds = deckUnitIds.slice();
    this.localReady = true;
    this.state = 'JOINING';
    this.errorMessage = null;

    const rtc = new WebRtcManualTransport('');
    try {
      const res = await rtc.acceptOfferAndCreateAnswer(offerToken);
      this.inviteCode = normalizeInviteCode(res.inviteCode) || 'P2P001';
      this.p2pOfferToken = offerToken.trim();
      this.p2pAnswerToken = res.answerToken;
      this.attachTransport(rtc, 'GUEST', this.inviteCode);
    } catch (err) {
      rtc.close();
      this.state = 'ERROR';
      this.errorMessage = err instanceof Error ? err.message : '解析 P2P 邀请口令失败';
    }
    this.emit();
    return this.getSnapshot();
  }

  /** 房主（P2P）：导入受邀方回执口令完成握手 */
  async acceptP2PAnswer(answerToken: string): Promise<InviteRoomSnapshot> {
    if (!(this.transport instanceof WebRtcManualTransport)) {
      this.errorMessage = '当前不是 P2P 房主模式';
      this.emit();
      return this.getSnapshot();
    }
    try {
      this.p2pAnswerToken = answerToken.trim();
      await this.transport.acceptAnswerToken(answerToken);
      this.errorMessage = null;
    } catch (err) {
      // 保留当前 WAITING_GUEST 房间态与 P2P 传输对象，允许房主重新粘贴回执口令
      this.state = 'WAITING_GUEST';
      this.errorMessage = err instanceof Error ? err.message : '无效的 P2P 回执口令';
    }
    this.emit();
    return this.getSnapshot();
  }

  /** 注入传输通道（也供单元测试直接对接内存双向管道） */
  attachTransport(
    transport: IMultiplayerTransport,
    role: InviteRoomRole,
    inviteCode: string,
    localMeta?: {
      readonly nickname?: string;
      readonly deckUnitIds?: readonly UnitId[];
      readonly protocolVersion?: number;
    },
  ): void {
    this.transport = transport;
    this.role = role;
    this.mode = transport.mode;
    this.inviteCode = normalizeInviteCode(inviteCode);
    if (localMeta?.nickname) this.localNickname = localMeta.nickname;
    if (localMeta?.deckUnitIds) this.localDeckUnitIds = localMeta.deckUnitIds.slice();
    if (role === 'HOST' && this.state === 'IDLE') {
      this.state = 'WAITING_GUEST';
      this.localReady = true;
    } else if (role === 'GUEST' && this.state === 'IDLE') {
      this.state = 'JOINING';
      this.localReady = true;
    }

    const helloProto = localMeta?.protocolVersion ?? MULTIPLAYER_PROTOCOL_VERSION;

    transport.onMessage((msg) => this.handleWireMessage(msg));
    transport.onClose((reason) => {
      if (this.state !== 'IDLE' && this.state !== 'ERROR') {
        this.state = 'DISCONNECTED';
        this.peerConnected = false;
        this.errorMessage = reason;
        this.emit();
      }
    });
    transport.onOpen(() => {
      if (this.role === 'GUEST') {
        transport.send({
          type: 'HELLO',
          inviteCode: this.inviteCode,
          nickname: this.localNickname,
          deckUnitIds: this.localDeckUnitIds.slice(),
          appVersion: APP_VERSION,
          buildId: APP_BUILD_ID,
          protocolVersion: helloProto,
        });
      }
    });
  }

  toggleReady(): void {
    if (!this.peerConnected || this.state === 'IN_MATCH') return;
    this.localReady = !this.localReady;
    this.transport?.send({
      type: 'READY_UPDATE',
      role: this.role ?? 'HOST',
      ready: this.localReady,
      deckUnitIds: this.localDeckUnitIds.slice(),
      nickname: this.localNickname,
    });
    this.emit();
  }

  updateLocalDeck(deckUnitIds: readonly UnitId[]): void {
    this.localDeckUnitIds = deckUnitIds.slice();
    if (this.peerConnected && this.role) {
      this.transport?.send({
        type: 'READY_UPDATE',
        role: this.role,
        ready: this.localReady,
        deckUnitIds: this.localDeckUnitIds.slice(),
        nickname: this.localNickname,
      });
    }
  }

  sendHeartbeat(): void {
    if (!this.transport || !this.peerConnected) return;
    if (this.state === 'CONNECTED' || this.state === 'IN_MATCH') {
      this.transport.send({ type: 'PING' });
    }
  }

  /** 房主：开启同步 1v1 对局 */
  startMatch(explicitSeed?: number): boolean {
    if (this.role !== 'HOST' || !this.peerConnected || !this.transport) return false;
    const seed = explicitSeed !== undefined ? explicitSeed >>> 0 : generateMatchSeed();
    const matchId = this.activeMatchId + 1;
    const hostDeck = this.localDeckUnitIds.slice();
    const guestDeck = this.peerDeckUnitIds.slice();

    this.beginLocalMatch(matchId, seed, hostDeck, guestDeck, false);
    this.transport.send({
      type: 'START_MATCH',
      matchId,
      seed,
      hostDeckUnitIds: hostDeck,
      guestDeckUnitIds: guestDeck,
    });
    this.flushLocalFrameIfNeeded(0, null);
    return true;
  }

  requestRematch(explicitSeed?: number): void {
    if (!this.transport || !this.role) return;
    const seed = explicitSeed !== undefined ? explicitSeed >>> 0 : generateMatchSeed();
    if (this.role === 'HOST') {
      this.startMatch(seed);
    } else {
      this.transport.send({
        type: 'REMATCH_REQ',
        role: 'GUEST',
        seed,
      });
    }
  }

  /** 缓存本地指令并镜像受邀方拖拽坐标，等待本回合锁步帧广播 */
  queueLocalCommand(cmd: PlayerCommand): void {
    if (this.state !== 'IN_MATCH') return;
    if (this.getLocalFaction() === 'ENEMY' && cmd.type === 'DEPLOY_CARD' && cmd.deployY !== undefined) {
      this.pendingLocalCommands.push({
        ...cmd,
        deployY: MIRROR_SUM_Y - cmd.deployY,
      });
      return;
    }
    this.pendingLocalCommands.push(cmd);
  }

  /**
   * 推进一个锁步回合（2 ticks）：
   * 仅当双方该回合帧都到齐后，按 PLAYER → ENEMY 规范顺序执行指令并推进引擎。
   */
  advanceStep(engine: BattleEngine): boolean {
    if (this.state !== 'IN_MATCH' || !this.transport) return false;

    // 预发当前回合帧（若尚未发送）
    this.flushLocalFrameIfNeeded(this.currentTurn, null);

    const localFrame = this.localFrames.get(this.currentTurn);
    const remoteFrame = this.remoteFrames.get(this.currentTurn);
    if (!localFrame || !remoteFrame) {
      return false;
    }

    const hostFrame = this.role === 'HOST' ? localFrame : remoteFrame;
    const guestFrame = this.role === 'HOST' ? remoteFrame : localFrame;

    // 规范顺序：先房主 (PLAYER)，后受邀方 (ENEMY)
    for (const cmd of hostFrame.commands) {
      engine.dispatchFactionCommand('PLAYER', cmd);
    }
    for (const cmd of guestFrame.commands) {
      engine.dispatchFactionCommand('ENEMY', cmd);
    }

    for (let i = 0; i < LOCKSTEP_TURN_TICKS; i += 1) {
      engine.stepTick();
    }
    this.lastKnownEngineTick = engine.tick;

    let checkHash: number | null = null;
    if (engine.tick % LOCKSTEP_HASH_INTERVAL_TICKS === 0) {
      const computed = engine.computeStateHash();
      checkHash = computed;
      this.localHashHistory.set(this.currentTurn, computed);
    }

    // 对比远端之前/本帧携带的哈希
    if (remoteFrame.stateHash !== null) {
      const localMatch = this.localHashHistory.get(this.currentTurn - 1);
      if (localMatch !== undefined && localMatch !== remoteFrame.stateHash) {
        this.desyncDetected = true;
        this.transport.send({
          type: 'DESYNC_ALERT',
          turn: this.currentTurn - 1,
          localHash: localMatch,
          remoteHash: remoteFrame.stateHash,
        });
        this.emit();
      }
    }

    this.localFrames.delete(this.currentTurn);
    this.remoteFrames.delete(this.currentTurn);
    this.currentTurn += 1;

    // 立即预发下一回合帧，保证 1-turn 流水线低延迟
    this.flushLocalFrameIfNeeded(this.currentTurn, checkHash);
    return true;
  }

  leaveRoom(notify = true): void {
    if (notify && this.transport && this.role) {
      try {
        this.transport.send({
          type: 'LEAVE',
          role: this.role,
          reason: '对方已退出房间',
        });
      } catch {
        // 忽略发送失败
      }
    }
    const old = this.transport;
    this.transport = null;
    if (old) {
      old.close();
    }
    this.state = 'IDLE';
    this.role = null;
    this.peerConnected = false;
    this.peerReady = false;
    this.peerNickname = '';
    this.versionWarning = null;
    this.p2pOfferToken = '';
    this.p2pAnswerToken = '';
    this.resetLockstepBuffers();
    if (notify) this.emit();
  }

  private flushLocalFrameIfNeeded(turn: number, prevTurnHash: number | null): void {
    if (!this.transport || this.sentUpToTurn >= turn) return;
    const cmds = this.pendingLocalCommands.slice();
    this.pendingLocalCommands = [];
    const frame = {
      commands: cmds,
      stateHash: prevTurnHash,
    };
    this.localFrames.set(turn, frame);
    this.sentUpToTurn = turn;
    this.transport.send({
      type: 'LOCKSTEP_FRAME',
      matchId: this.activeMatchId,
      turn,
      faction: this.getLocalFaction(),
      commands: cmds,
      stateHash: prevTurnHash,
    });
  }

  private beginLocalMatch(
    matchId: number,
    seed: number,
    hostDeckUnitIds: readonly UnitId[],
    guestDeckUnitIds: readonly UnitId[],
    flushTurn0 = true,
  ): void {
    this.resetLockstepBuffers();
    this.activeMatchId = matchId;
    this.state = 'IN_MATCH';
    this.errorMessage = null;
    this.callbacks.onMatchStart?.({ seed, hostDeckUnitIds, guestDeckUnitIds });
    // 启动双端第 0 回合空帧，消除首帧死锁
    if (flushTurn0) {
      this.flushLocalFrameIfNeeded(0, null);
    }
    this.emit();
  }

  private handleWireMessage(msg: LockstepWireMessage): void {
    switch (msg.type) {
      case 'HELLO': {
        if (this.role !== 'HOST' || !this.transport) return;
        const incomingCode = normalizeInviteCode(msg.inviteCode);
        if (incomingCode !== this.inviteCode) {
          this.transport.send({
            type: 'REJECT',
            reason: 'INVALID_CODE',
            message: '邀请码不匹配，无法进入房间。',
          });
          return;
        }
        if (this.peerConnected) {
          this.transport.send({
            type: 'REJECT',
            reason: 'ROOM_FULL',
            message: '房间已满（仅限 1v1 两人受邀对战）。',
          });
          return;
        }
        if (msg.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) {
          this.transport.send({
            type: 'REJECT',
            reason: 'PROTOCOL_MISMATCH',
            message: `联机协议不一致（房主 v${MULTIPLAYER_PROTOCOL_VERSION} vs 对方 v${msg.protocolVersion}），请先检查更新！`,
          });
          return;
        }
        this.peerConnected = true;
        this.peerNickname = msg.nickname || '受邀访客';
        this.peerDeckUnitIds = msg.deckUnitIds.slice();
        this.peerReady = true;
        this.state = 'CONNECTED';
        this.errorMessage = null;
        this.versionWarning =
          msg.buildId !== APP_BUILD_ID
            ? `提示：对手版本为 v${msg.appVersion} (${msg.buildId})，建议双方检查更新至同一构建。`
            : null;
        this.transport.send({
          type: 'WELCOME',
          inviteCode: this.inviteCode,
          hostNickname: this.localNickname,
          hostDeckUnitIds: this.localDeckUnitIds.slice(),
          appVersion: APP_VERSION,
          buildId: APP_BUILD_ID,
          protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
        });
        this.emit();
        break;
      }

      case 'WELCOME': {
        if (this.role !== 'GUEST') return;
        if (msg.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) {
          this.state = 'ERROR';
          this.errorMessage = `联机协议不一致（房主 v${msg.protocolVersion} vs 本地 v${MULTIPLAYER_PROTOCOL_VERSION}）`;
          this.emit();
          return;
        }
        this.peerConnected = true;
        this.peerNickname = msg.hostNickname || '房主';
        this.peerDeckUnitIds = msg.hostDeckUnitIds.slice();
        this.peerReady = true;
        this.state = 'CONNECTED';
        this.errorMessage = null;
        this.versionWarning =
          msg.buildId !== APP_BUILD_ID
            ? `提示：房主版本为 v${msg.appVersion} (${msg.buildId})，建议双方检查更新至同一构建。`
            : null;
        this.emit();
        break;
      }

      case 'REJECT': {
        this.state = 'ERROR';
        this.errorMessage = msg.message;
        this.peerConnected = false;
        const old = this.transport;
        this.transport = null;
        old?.close();
        this.emit();
        break;
      }

      case 'READY_UPDATE': {
        if (!this.peerConnected || msg.role === this.role) return;
        this.peerReady = msg.ready;
        this.peerNickname = msg.nickname || this.peerNickname;
        this.peerDeckUnitIds = msg.deckUnitIds.slice();
        this.emit();
        break;
      }

      case 'START_MATCH': {
        if (this.role !== 'GUEST') return;
        this.beginLocalMatch(msg.matchId, msg.seed, msg.hostDeckUnitIds, msg.guestDeckUnitIds);
        break;
      }

      case 'LOCKSTEP_FRAME': {
        if (this.state !== 'IN_MATCH') return;
        if (msg.matchId !== this.activeMatchId) return;
        if (msg.faction === this.getLocalFaction()) return;
        if (msg.turn < this.currentTurn) return;
        this.remoteFrames.set(msg.turn, {
          commands: msg.commands,
          stateHash: msg.stateHash,
        });
        break;
      }

      case 'PING': {
        this.transport?.send({ type: 'PONG' });
        break;
      }

      case 'PONG': {
        break;
      }

      case 'DESYNC_ALERT': {
        this.desyncDetected = true;
        this.errorMessage = `检测到帧同步校验差异（第 ${msg.turn} 回合 / tick ${this.lastKnownEngineTick}）`;
        this.emit();
        break;
      }

      case 'REMATCH_REQ': {
        if (this.role === 'HOST') {
          this.startMatch(msg.seed);
        }
        break;
      }

      case 'LEAVE': {
        this.state = 'DISCONNECTED';
        this.peerConnected = false;
        this.errorMessage = msg.reason || '对方已离开房间';
        this.emit();
        break;
      }
    }
  }
}
