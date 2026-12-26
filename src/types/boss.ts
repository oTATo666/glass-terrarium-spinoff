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

/** Boss 三阶段「交战 → 撤退 → 幕间休整 → 进化返场」状态机 */
export type BossStageState = 'ENGAGED' | 'RETREATING' | 'INTERMISSION' | 'RETURNING';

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

/** 嵌套悖论箱子房间矛盾规则 */
export type ParadoxRoomRule =
  | 'MOVE_INSTANT_KILL'
  | 'STILL_INSTANT_KILL'
  | 'HEAL_TO_TRUE_DMG';

/** 嵌套悖论箱子房间运行态 */
export interface ParadoxRoomState {
  readonly roomIndex: 0 | 1 | 2;
  readonly rule: ParadoxRoomRule;
  readonly yMin: number;
  readonly yMax: number;
  readonly dividerErased: boolean;
}

/** 绝对数值体底层供能桩运行态 */
export interface PowerPylonState {
  readonly pylonEntityId: EntityId;
  readonly slot: UiAnchorSlot | 'BATTLEFIELD_REAR';
  readonly revealed: boolean;
  readonly destroyed: boolean;
  readonly hp: number;
  readonly maxHp: number;
}

/** 叙事层读日志摘要（本地存储与云端共用字段） */
export interface NarrativeLogSummary {
  readonly totalMatches: number;
  readonly consecutiveLossesToBoss: number;
  readonly mostUsedUnit: UnitId | null;
  readonly lastDeathCard: UnitId | null;
  readonly winRateDeck: readonly UnitId[];
  readonly recentDeathCauses?: readonly string[];
  readonly favoriteOpeningUnit?: UnitId | null;
  readonly lastChapterBanner?: string | null;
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
  /** 三阶段撤退/幕间/返场状态机 */
  stageState: BossStageState;
  currentPhaseIndex: 1 | 2 | 3;
  maxPhases: number;
  phaseHp: number;
  phaseMaxHp: number;
  intermissionTicksRemaining: number;
  intermissionMaxTicks?: number;
  nextPhaseTitle: string;
  cutinText: string | null;
  cutinSubtitle?: string | null;
  cutinTicks: number;
  /** Lv.9999 伪神：必成加护（概率事件强制 100% 成功） */
  guaranteedProcActive?: boolean;
  /** Lv.9999 伪神：位阶压制伤害上限（常规攻击强制钳制为 1） */
  rankCrushCap?: number;
  /** 迷雾星海·嵌套悖论箱：3 个嵌套矛盾子房间 */
  paradoxRooms?: ParadoxRoomState[];
  /** 迷雾星海·嵌套悖论箱：下次打乱房间顺序的 tick */
  nextRoomShuffleTick?: number | null;
  /** 绝对数值体：常规机制压制是否激活 */
  numericCrushActive?: boolean;
  /** 绝对数值体：3 座底层供能桩/指令终端 */
  powerPylons?: PowerPylonState[];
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
