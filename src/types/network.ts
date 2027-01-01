import type { PlayableFaction, UnitId } from './common';
import type { PlayerCommand } from './scam';

/** 应用版本与联机协议常量（与 public/version.json 保持同步） */
export const APP_VERSION = '0.2.0';
export const APP_BUILD_ID = '20270101-mp2';
export const MULTIPLAYER_PROTOCOL_VERSION = 2;
export const LOCKSTEP_TURN_TICKS = 2;
export const LOCKSTEP_HASH_INTERVAL_TICKS = 20;
/** 双方基地纵坐标之和：PLAYER_BASE_POS.y (10300) + ENEMY_BASE_POS.y (2900) */
export const MIRROR_SUM_Y = 13200;

export type MultiplayerTransportMode = 'LOCAL_TAB' | 'WEBRTC_P2P' | 'WS_RELAY';
export type InviteRoomRole = 'HOST' | 'GUEST';
export type RoomConnectionState =
  | 'IDLE'
  | 'WAITING_GUEST'
  | 'JOINING'
  | 'CONNECTED'
  | 'IN_MATCH'
  | 'DISCONNECTED'
  | 'ERROR';

export interface VersionManifest {
  readonly version: string;
  readonly buildId: string;
  readonly releasedAt: string;
  readonly minCompatibleProtocol: number;
  readonly forceReload: boolean;
  readonly changelog: readonly string[];
}

export type UpdateCheckStatus =
  | 'IDLE'
  | 'CHECKING'
  | 'UP_TO_DATE'
  | 'UPDATE_AVAILABLE'
  | 'PROTOCOL_OUTDATED'
  | 'ERROR';

export interface UpdateCheckResult {
  readonly status: UpdateCheckStatus;
  readonly currentVersion: string;
  readonly currentBuildId: string;
  readonly remoteVersion: string | null;
  readonly remoteBuildId: string | null;
  readonly changelog: readonly string[];
  readonly forceReload: boolean;
  readonly message: string;
}

export type LockstepRejectReason = 'ROOM_FULL' | 'INVALID_CODE' | 'PROTOCOL_MISMATCH';

/** 邀请制帧同步线协议（严格判别联合，零 any） */
export type LockstepWireMessage =
  | {
      readonly type: 'HELLO';
      readonly inviteCode: string;
      readonly nickname: string;
      readonly deckUnitIds: readonly UnitId[];
      readonly appVersion: string;
      readonly buildId: string;
      readonly protocolVersion: number;
    }
  | {
      readonly type: 'WELCOME';
      readonly inviteCode: string;
      readonly hostNickname: string;
      readonly hostDeckUnitIds: readonly UnitId[];
      readonly appVersion: string;
      readonly buildId: string;
      readonly protocolVersion: number;
    }
  | {
      readonly type: 'REJECT';
      readonly reason: LockstepRejectReason;
      readonly message: string;
    }
  | {
      readonly type: 'READY_UPDATE';
      readonly role: InviteRoomRole;
      readonly ready: boolean;
      readonly deckUnitIds: readonly UnitId[];
      readonly nickname: string;
    }
  | {
      readonly type: 'START_MATCH';
      readonly matchId: number;
      readonly seed: number;
      readonly hostDeckUnitIds: readonly UnitId[];
      readonly guestDeckUnitIds: readonly UnitId[];
    }
  | {
      readonly type: 'LOCKSTEP_FRAME';
      readonly matchId: number;
      readonly turn: number;
      readonly faction: PlayableFaction;
      readonly commands: readonly PlayerCommand[];
      readonly stateHash: number | null;
    }
  | { readonly type: 'PING' }
  | { readonly type: 'PONG' }
  | {
      readonly type: 'DESYNC_ALERT';
      readonly turn: number;
      readonly localHash: number;
      readonly remoteHash: number;
    }
  | {
      readonly type: 'REMATCH_REQ';
      readonly role: InviteRoomRole;
      readonly seed: number;
    }
  | {
      readonly type: 'LEAVE';
      readonly role: InviteRoomRole;
      readonly reason: string;
    };

/** 可插拔多人传输通道（同机双开 / WebRTC P2P / Cloudflare WS 中继共用） */
export interface IMultiplayerTransport {
  readonly mode: MultiplayerTransportMode;
  send(msg: LockstepWireMessage): void;
  onMessage(handler: (msg: LockstepWireMessage) => void): void;
  onOpen(handler: () => void): void;
  onClose(handler: (reason: string) => void): void;
  close(): void;
}

/** 邀请制联机大厅只读视图模型 */
export interface InviteRoomSnapshot {
  readonly state: RoomConnectionState;
  readonly mode: MultiplayerTransportMode;
  readonly role: InviteRoomRole | null;
  readonly inviteCode: string;
  readonly inviteUrl: string;
  readonly localNickname: string;
  readonly peerNickname: string;
  readonly localReady: boolean;
  readonly peerReady: boolean;
  readonly peerConnected: boolean;
  readonly versionWarning: string | null;
  readonly errorMessage: string | null;
  readonly turn: number;
  readonly desyncDetected: boolean;
  readonly p2pOfferToken: string;
  readonly p2pAnswerToken: string;
  readonly relayUrl: string;
}
