import type {
  CombatTag,
  EntityId,
  EntityLayer,
  EntityLifecycle,
  EntityTier,
  Faction,
  UiAnchorSlot,
  UnitId,
  Vec2Int,
} from './common';
import type { DamageEvent, RuleContext } from './rule';

export type UnitSeries = 'A' | 'B' | 'C' | 'D' | 'E';
export type UnitUnlockStage = 'EARLY' | 'MID' | 'LATE' | 'COLLAB';
export type UnitImplementationOwner = 'ANTIGRAVITY' | 'DEEPSEEK';

/** 兵种基础数值（全整数，百分比一律走 BPS_BASE=10000） */
export interface UnitStats {
  readonly maxHp: number;
  readonly attack: number;
  readonly attackRange: number;
  readonly attackIntervalTicks: number;
  readonly moveSpeed: number;
  readonly collisionRadius: number;
}

/** 冻结的兵种静态配置表契约 */
export interface UnitConfig {
  readonly id: UnitId;
  readonly name: string;
  readonly series: UnitSeries;
  readonly unlockStage: UnitUnlockStage;
  readonly role: string;
  readonly tier: EntityTier;
  readonly inPhase1: boolean;
  readonly implementationOwner: UnitImplementationOwner;
  /** 三选一抽牌权重（衍生物为 0） */
  readonly draftWeight: number;
  readonly baseSpawnCount: number;
  /** 战力评估分（用于顺境值与高维狙击手锁敌） */
  readonly powerScore: number;
  /** 是否允许同屏超限时 10 合 1 视觉合体 */
  readonly mergeable: boolean;
  /** 可选：实时派兵模式下的能量费用（整数） */
  readonly deployCost?: number;
  /** 可选：单次攻击敌方 1000 血基地的攻城伤害（整数） */
  readonly baseDamage?: number;
  /** 可选：对应像素点阵资源 ID（缺省同 id） */
  readonly spriteId?: string;
  readonly stats: UnitStats;
  readonly tags: readonly CombatTag[];
  readonly mechanismSummary: string;
  readonly counterSummary: string;
  /** 机制参数键值表（全整数，如万分比、tick 数、逻辑半径） */
  readonly params: Readonly<Record<string, number>>;
}

export type StatusEffectType =
  | 'POLLUTED'
  | 'SLOWED'
  | 'SILENCED'
  | 'INVINCIBLE'
  | 'HP_LOCKED'
  | 'CAUSAL_DEBT'
  | 'CAUSAL_INVERTED'
  | 'SOUL_ANCHORED'
  | 'UNCOORDINATED'
  | 'DISGUISED'
  | 'IMPRISONED'
  | 'ANTI_GIMMICK'
  | 'READ_ONLY'
  | 'IFF_DISABLED'
  | 'BUFF_HASTE'
  | 'AD_BLINDED'
  | 'STUNNED';

/** 挂载在单位上的运行时状态 */
export interface StatusEffectState {
  readonly type: StatusEffectType;
  readonly sourceEntityId: EntityId | null;
  readonly appliedTick: number;
  /** 到期 tick；-1 表示常驻直至手动移除 */
  readonly expiresTick: number;
  /** 强度数值（如减速/加速万分比、债务倍率万分比） */
  readonly value: number;
  readonly stacks: number;
}

/** 战场单位完整运行时状态（核心对象池元素） */
export interface UnitRuntimeState {
  entityId: EntityId;
  unitId: UnitId;
  faction: Faction;
  /** 初始归属阵营（时间回溯时用于还原被夺舍单位） */
  originalFaction: Faction;
  tier: EntityTier;
  layer: EntityLayer;
  lifecycle: EntityLifecycle;
  pos: Vec2Int;
  vel: Vec2Int;
  isMoving: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  attack: number;
  attackRange: number;
  attackIntervalTicks: number;
  moveSpeed: number;
  collisionRadius: number;
  powerScore: number;
  /** 视觉合体堆叠数（正常为 1，合体后为 10 等） */
  stackCount: number;
  /** 实体级时间倍率（万分比，10000=1x，20000=2x） */
  timeScaleBps: number;
  nextAttackTick: number;
  spawnTick: number;
  reviveCount: number;
  reviveCompleteTick: number | null;
  /** 回溯免疫截止 tick（不可回滚元数据，防无限回溯死循环） */
  rewindImmuneUntilTick: number;
  /** 已被夺舍次数（单生命最多 1 次） */
  possessedCount: number;
  targetEntityId: EntityId | null;
  statuses: StatusEffectState[];
  /** 兵种私有整型计数器（如是否已触发锁血、累计普攻次数） */
  customCounters: Record<string, number>;
  /** 当 layer === 'UI_OVERLAY' 时绑定的 UI 锚点槽位 */
  uiAnchorSlot: UiAnchorSlot | null;
}

/** 兵种行为逻辑接口（供 DeepSeek 简单兵种与核心高难兵种共用） */
export interface UnitBehavior {
  readonly unitId: UnitId;
  onSpawn?(self: UnitRuntimeState, ctx: RuleContext): void;
  onTick?(self: UnitRuntimeState, ctx: RuleContext): void;
  selectTarget?(
    self: UnitRuntimeState,
    candidates: readonly UnitRuntimeState[],
    ctx: RuleContext,
  ): UnitRuntimeState | null;
  onBeforeAttack?(self: UnitRuntimeState, target: UnitRuntimeState, ctx: RuleContext): boolean;
  onDamageIntercept?(
    self: UnitRuntimeState,
    event: DamageEvent,
    ctx: RuleContext,
  ): void;
  onBeforeDeath?(
    self: UnitRuntimeState,
    killer: UnitRuntimeState | null,
    ctx: RuleContext,
  ): boolean;
  onAfterDeath?(
    self: UnitRuntimeState,
    killer: UnitRuntimeState | null,
    ctx: RuleContext,
  ): void;
}
