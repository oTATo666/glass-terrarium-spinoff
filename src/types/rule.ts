import type {
  EntityId,
  EntityLayer,
  EntityTier,
  Faction,
  MatchMode,
  PlayableFaction,
  SeededRNG,
  SystemId,
  UiAnchorSlot,
  UnitId,
  Vec2Int,
} from './common';
import type { UIScamEvent } from './scam';
import type { StatusEffectState, StatusEffectType, UnitConfig, UnitRuntimeState } from './unit';

/** 8 阶段规则拦截链优先级（数值越小越先执行） */
export const RulePriority = {
  ABSOLUTE_REDLINE: 0,
  UNCOORDINATED_GATE: 10,
  DOMAIN_SUPPRESSION: 20,
  CAUSAL_INVERSION: 30,
  PRE_DAMAGE_INTERCEPT: 40,
  MIRROR_REFLECT: 50,
  DAMAGE_AND_HP_CLAMP: 60,
  POST_DEATH_AND_TEMPORAL: 70,
} as const;

export type RulePriorityLevel = (typeof RulePriority)[keyof typeof RulePriority];

export type DamageFlag =
  | 'DIRECT'
  | 'REFLECTED'
  | 'TRANSFERRED'
  | 'TRUE_DAMAGE'
  | 'CRITICAL'
  | 'REDLINE'
  | 'CAUSAL_DEBT'
  | 'NON_DIRECT'
  | 'AOE'
  | 'SELF_DESTRUCT'
  | 'CONCEPT_SNIPE';

/** 经过规则管道流转的伤害/抹除事件 */
export interface DamageEvent {
  readonly eventId: number;
  readonly sourceEntityId: EntityId | null;
  readonly targetEntityId: EntityId;
  readonly originalAmount: number;
  amount: number;
  /** 传播深度：0=原始事件，1=反伤/转移派生子事件（严禁超过 1） */
  readonly propagationDepth: 0 | 1;
  readonly flags: Set<DamageFlag>;
  cancelled: boolean;
  cancelReason?: string;
  convertedToHeal: boolean;
  readonly tick: number;
}

export type ZoneType =
  | 'PUDDLE'
  | 'SILENCE'
  | 'ANTI_GIMMICK'
  | 'READ_ONLY'
  | 'INK_BLACKOUT'
  | 'REDLINE_LOCK'
  | 'PARADOX_ROOM'
  | 'SAVE_POINT'
  | 'GRAVITY_PULL';

/** 战场功能性地面区域 */
export interface ZoneState {
  readonly zoneId: number;
  readonly type: ZoneType;
  readonly ownerEntityId: EntityId | null;
  readonly faction: Faction;
  readonly center: Vec2Int;
  readonly radius: number;
  readonly createdTick: number;
  /** 到期 tick；-1 表示常驻 */
  readonly expiresTick: number;
  readonly value: number;
}

/** 单位生成请求 */
export interface SpawnRequest {
  readonly unitId: UnitId;
  readonly faction: Faction;
  readonly pos: Vec2Int;
  readonly count?: number;
  readonly tierOverride?: EntityTier;
  readonly layer?: EntityLayer;
  readonly uiAnchorSlot?: UiAnchorSlot;
  readonly initialStatuses?: readonly Omit<StatusEffectState, 'appliedTick'>[];
}

export type VisualCueType =
  | 'TEXT_POP'
  | 'HIT_FLASH'
  | 'REDLINE_WARNING'
  | 'REWIND_RIPPLE'
  | 'ANCHOR_CHAIN'
  | 'POSSESSION_SWAP'
  | 'COSMIC_PENALTY'
  | 'BOSS_CHAPTER_BANNER'
  | 'BASE_PULSE'
  | 'PLAYER_DROP'
  | 'ENEMY_RIFT'
  | 'COUNTER_BANNER'
  | 'REDACTION_SLASH'
  | 'GLASS_SHATTER'
  | 'SCAM_HIJACK_AD'
  | 'ENERGY_REFUND'
  | 'ROULETTE_LIVE'
  | 'ROULETTE_BLANK'
  | 'ROULETTE_SPIN'
  | 'ROULETTE_PEEK';

/** 供渲染层消费的轻量表现提示事件 */
export interface VisualCueEvent {
  readonly cueId: number;
  readonly type: VisualCueType;
  readonly tick: number;
  readonly pos?: Vec2Int;
  readonly entityId?: EntityId;
  readonly text?: string;
  readonly durationTicks: number;
}

export type CardActionType = 'SPAWN' | 'DOUBLE' | 'EVOLVE' | 'DRAW_SYSTEM';

/** 三选一卡槽项 */
export interface CardOption {
  readonly cardId: string;
  readonly actionType: CardActionType;
  readonly unitId: UnitId | null;
  readonly systemId: SystemId | null;
  readonly title: string;
  readonly subtitle: string;
  readonly spawnCount: number;
  readonly powerScore: number;
  readonly isBlackedOut: boolean;
  readonly dodgeRemaining: number;
  /** 可选：实时派兵模式下的卡牌能量费用（整数） */
  readonly cost?: number;
  /** 可选：内嵌像素头像点阵 ID */
  readonly spriteId?: string | null;
}

/** 三选一抽取算法的纯输入上下文（无原生随机） */
export interface DraftContextInput {
  readonly round: number;
  readonly mode: MatchMode;
  readonly deckUnitIds: readonly UnitId[];
  readonly unitConfigs: ReadonlyMap<UnitId, UnitConfig>;
  readonly currentBoardCounts: Readonly<Record<UnitId, number>>;
  readonly heartsRemaining: number;
  readonly ownedSystemIds: readonly SystemId[];
  readonly bannedUnitIds: readonly UnitId[];
  readonly prosperityValue: number;
  /** 可选：实时部署能量快照 */
  readonly deployEnergy?: number;
  readonly rng: SeededRNG;
}

export type ProsperitySanctionType =
  | 'NONE'
  | 'DROP_GATE_BOSS'
  | 'SYSTEM_TAKEOVER_GEESE'
  | 'HANG_MVP_CORPSE';

/** 顺境值运行时状态 */
export interface ProsperityState {
  readonly value: number;
  readonly winStreak: number;
  readonly sanctionsTriggered: number;
  readonly lastSanction: ProsperitySanctionType;
  readonly lastSanctionRound: number;
}

/** 回合结束用于计算顺境值变化的战况摘要 */
export interface ProsperityRoundMetrics {
  readonly round: number;
  readonly didWin: boolean;
  readonly playerPower: number;
  readonly enemyPower: number;
  readonly survivingUnits: number;
  readonly enemySurvivingUnits: number;
  readonly triggeredUIScamCount: number;
}

export interface ProsperityUpdateResult {
  readonly nextState: ProsperityState;
  readonly delta: number;
  readonly sanctionTriggered: ProsperitySanctionType;
}

/** 规则上下文接口：核心与兵种/Boss 之间唯一的合法交互桥梁 */
export interface RuleContext {
  readonly tick: number;
  readonly round: number;
  readonly mode: MatchMode;
  readonly rng: SeededRNG;

  getEntity(entityId: EntityId): UnitRuntimeState | null;
  getAllEntities(): readonly UnitRuntimeState[];
  getAliveEntities(faction?: Faction): readonly UnitRuntimeState[];
  getUnitConfig(unitId: UnitId): UnitConfig | null;
  getZones(type?: ZoneType): readonly ZoneState[];
  getZonesAt(pos: Vec2Int, type?: ZoneType): readonly ZoneState[];
  getFactionSpawnPoint(faction: PlayableFaction): Vec2Int;
  /** 可选：查询指定阵营当前已激活的残缺系统数量（供 A03 系统猎犬等使用） */
  getActiveSystemCount?(faction: PlayableFaction): number;

  spawnUnit(req: SpawnRequest): readonly UnitRuntimeState[];
  spawnZone(
    zone: Omit<ZoneState, 'zoneId' | 'createdTick'>,
  ): ZoneState;

  applyStatus(
    targetEntityId: EntityId,
    status: Omit<StatusEffectState, 'appliedTick'>,
  ): boolean;
  removeStatus(targetEntityId: EntityId, type: StatusEffectType): void;
  hasStatus(entity: UnitRuntimeState, type: StatusEffectType): boolean;

  dispatchDamage(
    sourceEntityId: EntityId | null,
    targetEntityId: EntityId,
    amount: number,
    flags: readonly DamageFlag[],
    propagationDepth?: 0 | 1,
  ): DamageEvent;
  healEntity(targetEntityId: EntityId, amount: number, sourceEntityId: EntityId | null): number;
  eraseEntity(targetEntityId: EntityId, reason: string): boolean;

  emitScamEvent(event: UIScamEvent): void;
  emitVisualCue(cue: Omit<VisualCueEvent, 'cueId' | 'tick'>): void;
}

/** 规则管道拦截钩子 */
export interface RuleHook {
  readonly id: string;
  readonly priority: RulePriorityLevel;
  execute(event: DamageEvent, ctx: RuleContext): void;
}
