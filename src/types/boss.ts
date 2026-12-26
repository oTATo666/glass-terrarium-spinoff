import type {
  BossId,
  BossPhaseId,
  EntityId,
  Faction,
  SystemId,
  UiAnchorSlot,
  UnitId,
  Vec2Int,
} from './common';
import type { DamageEvent, RuleContext } from './rule';
import type { PlayerCommand } from './scam';

export type BossTier = 'SURFACE' | 'CROSS_TIMELINE';

/** 灵魂锚点（扣押读档权/劫持复活坐标） */
export interface SoulAnchorState {
  readonly anchorId: number;
  readonly targetEntityId: EntityId | 'PLAYER_BASE' | 'ENEMY_BASE';
  readonly ownerFaction: Faction;
  readonly executionPos: Vec2Int;
  readonly appliedTick: number;
  readonly expiresTick: number;
}

/** 分散化身（含 UI 角落隐藏化身） */
export interface UiAvatarState {
  readonly avatarEntityId: EntityId;
  readonly slot: UiAnchorSlot | 'BATTLEFIELD_EDGE';
  readonly hp: number;
  readonly maxHp: number;
  readonly destroyed: boolean;
}

/** 叙事层读日志摘要（本地存储与云端共用字段） */
export interface NarrativeLogSummary {
  readonly totalMatches: number;
  readonly consecutiveLossesToBoss: number;
  readonly mostUsedUnit: UnitId | null;
  readonly lastDeathCard: UnitId | null;
  readonly winRateDeck: readonly UnitId[];
}

/** Boss 静态配置契约 */
export interface BossConfig {
  readonly id: BossId;
  readonly name: string;
  readonly subtitle: string;
  readonly tier: BossTier;
  readonly inPhase1: boolean;
  readonly maxHp: number;
  readonly attack: number;
  readonly attackRange: number;
  readonly attackIntervalTicks: number;
  readonly moveSpeed: number;
  readonly collisionRadius: number;
  /** 可选：Boss 单次攻击 1000 血基地的攻城伤害（整数） */
  readonly baseDamage?: number;
  /** 可选：对应像素点阵资源 ID（缺省同 id） */
  readonly spriteId?: string;
  readonly startsUncoordinated: boolean;
  /** 反情报自爆概率（万分比） */
  readonly cosmicPenaltyRateBps: number;
  readonly phases: readonly BossPhaseId[];
  readonly mechanismSummary: string;
  readonly counterSummary: string;
  readonly params: Readonly<Record<string, number>>;
}

/** Boss 运行时状态 */
export interface BossRuntimeState {
  readonly bossId: BossId;
  readonly entityId: EntityId;
  phase: BossPhaseId;
  hp: number;
  maxHp: number;
  isUncoordinated: boolean;
  coordinateProgressBps: number;
  reformDeadlineTick: number | null;
  fakeEmptyHpActive: boolean;
  bannedUnitIds: UnitId[];
  immuneSystemIds: SystemId[];
  soulAnchors: SoulAnchorState[];
  avatars: UiAvatarState[];
  chapterBannerText: string | null;
  pendingRedlineTick: number | null;
  pendingRedlineReason: string | null;
}

/** 高难 Boss 行为契约（由 src/core/ 独占实现） */
export interface BossContract {
  readonly config: BossConfig;
  onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void;
  onTick(state: BossRuntimeState, ctx: RuleContext): void;
  onDamageIntercept?(
    state: BossRuntimeState,
    event: DamageEvent,
    ctx: RuleContext,
  ): void;
  onBeforeDefeat?(state: BossRuntimeState, ctx: RuleContext): boolean;
  onPlayerCommand?(
    state: BossRuntimeState,
    cmd: PlayerCommand,
    ctx: RuleContext,
  ): boolean;
}
