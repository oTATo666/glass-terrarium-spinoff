/** 逻辑模拟帧率（Hz） */
export const TICK_RATE = 20;
/** 单逻辑帧时长（毫秒） */
export const TICK_MS = 50;
/** 9:16 竖屏设计分辨率宽（px） */
export const STAGE_WIDTH = 900;
/** 9:16 竖屏设计分辨率高（px） */
export const STAGE_HEIGHT = 1600;
/** 逻辑坐标相对设计像素的整数放大倍率 */
export const COORD_SCALE = 10;
/** 逻辑战场宽度（全整数坐标系） */
export const LOGICAL_WIDTH = 9000;
/** 逻辑战场高度（全整数坐标系） */
export const LOGICAL_HEIGHT = 16000;
/** 万分比基数（100% = 10000） */
export const BPS_BASE = 10000;
/** 时间回溯窗口长度（3s * 20Hz = 60 ticks） */
export const REWIND_WINDOW_TICKS = 60;
/** 每局玩家初始心数 */
export const MAX_HEARTS = 4;
/** 残缺系统槽上限 */
export const MAX_SYSTEM_SLOTS = 3;
/** 顺境值上限 */
export const PROSPERITY_MAX = 100;
/** 单兵种触发视觉合体的存活上限 */
export const UNIT_MERGE_THRESHOLD = 20;
/** 全场活跃单位硬上限 */
export const MAX_ACTIVE_UNITS = 120;
/** 单局玩家出战卡组最少兵种数 */
export const MIN_DECK_SIZE = 4;
/** 单局玩家出战卡组最多兵种数 */
export const MAX_DECK_SIZE = 6;
/** Boss 即死红线触发前强制视觉预警时长（1.5s = 30 ticks） */
export const REDLINE_WARNING_TICKS = 30;
/** 基地标准血量（Phase 1.5 下调为 1000） */
export const BASE_MAX_HP = 1000;
/** 基地触发应急击退脉冲的血量阈值（万分比，50% = 500 HP） */
export const BASE_EMERGENCY_PULSE_HP_BPS = 5000;
/** 基地应急击退脉冲的击退逻辑距离 */
export const BASE_EMERGENCY_PULSE_KNOCKBACK = 2600;
/** 基地应急击退脉冲的反击伤害 */
export const BASE_EMERGENCY_PULSE_DAMAGE = 120;
/** 战斗中实时部署能量上限 */
export const DEPLOY_ENERGY_MAX = 100;
/** 开战初始部署能量 */
export const DEPLOY_ENERGY_INITIAL = 75;
/** 每逻辑帧回复的部署能量（兼容旧导出） */
export const DEPLOY_ENERGY_REGEN_PER_TICK = 1;
/** 确定性整数分频回能分子（每 20 ticks 累计 11 点 = +11/s，无浮点漂移） */
export const DEPLOY_ENERGY_REGEN_NUMERATOR = 11;
/** 确定性整数分频回能分母（等于 TICK_RATE） */
export const DEPLOY_ENERGY_REGEN_DENOMINATOR = TICK_RATE;
/** 连拍过热层数上限 */
export const DEPLOY_OVERHEAT_MAX_STACKS = 2;
/** 每层连拍过热税（部署费用附加） */
export const DEPLOY_OVERHEAT_TAX_PER_STACK = 8;
/** 每层过热持续时长（1.5s = 30 ticks） */
export const DEPLOY_OVERHEAT_DURATION_TICKS = 30;
/** 桌边道具·透支借贷立即获取能量 */
export const DESK_TOOL_OVERDRAFT_AMOUNT = 45;
/** 桌边道具·透支借贷锁定自然回能时长（4s = 80 ticks） */
export const DESK_TOOL_OVERDRAFT_LOCK_TICKS = 80;
/** 桌边道具·红笔划掉沉默压制时长（4s = 80 ticks） */
export const DESK_TOOL_REDACTION_DURATION_TICKS = 80;
/** 恶魔左轮（琉璃俄罗斯轮盘）确定性常量 */
export const ROULETTE_CHAMBER_COUNT = 6;
export const ROULETTE_COOLDOWN_TICKS = 16;
export const ROULETTE_RELOAD_TICKS = 50;
export const ROULETTE_ENEMY_LIVE_DMG = 260;
export const ROULETTE_ENEMY_BASE_LIVE_DMG = 140;
export const ROULETTE_SELF_LIVE_DMG = 150;
export const ROULETTE_SELF_LIVE_SAWED_DMG = 240;
export const ROULETTE_SELF_BLANK_ENERGY = 55;
export const ROULETTE_SELF_BLANK_SAWED_ENERGY = 70;
export const ROULETTE_SELF_BLANK_HASTE_TICKS = 80;
export const ROULETTE_MANUAL_RELOAD_ENERGY_COST = 10;
/** 合法精准空投逻辑区域边界 */
export const DEPLOY_ZONE_MIN_X = 700;
export const DEPLOY_ZONE_MAX_X = LOGICAL_WIDTH - 700;
export const DEPLOY_ZONE_MIN_Y = 6400;
export const DEPLOY_ZONE_MAX_Y = 10200;
/** 战斗中刷新卡池的能量消耗 */
export const REFRESH_DRAFT_ENERGY_COST = 15;

export type EntityId = number;
export type UnitId = string;
export type BossId = string;
export type SystemId = string;

export type Faction = 'PLAYER' | 'ENEMY' | 'NEUTRAL' | 'BOSS';
export type PlayableFaction = 'PLAYER' | 'ENEMY';
export type EntityTier = 'MINION' | 'ELITE' | 'BOSS' | 'AVATAR' | 'STRUCTURE';
export type EntityLifecycle = 'ALIVE' | 'REVIVING' | 'DEAD' | 'ERASED';
export type EntityLayer = 'BATTLEFIELD' | 'UI_OVERLAY';

export type BattlePhase =
  | 'PREP'
  | 'DRAFT'
  | 'COMBAT'
  | 'BOSS_INTERVENTION'
  | 'ROUND_RESULT'
  | 'MATCH_END';

export type MatchMode = 'PVP_DUEL' | 'COOP_RAID';
export type BossPhaseId = 'P1' | 'P2' | 'P3';

export type UiAnchorSlot =
  | 'CARD_SLOT_0'
  | 'CARD_SLOT_1'
  | 'CARD_SLOT_2'
  | 'SPEED_BTN'
  | 'HP_BAR_CORNER'
  | 'PROSPERITY_BAR';

/** 全整数二维坐标（逻辑坐标系 9000×16000） */
export interface Vec2Int {
  x: number;
  y: number;
}

/** 全整数矩形区域 */
export interface RectInt {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 可序列化确定性随机源状态 */
export interface SeededRNGState {
  readonly algorithm: 'mulberry32' | 'xorshift32';
  readonly seed: number;
  readonly callCount: number;
}

/** 确定性伪随机源接口（严禁原生随机数） */
export interface SeededRNG {
  /** 返回 [0, 1) 之间的确定性浮点伪随机数 */
  next(): number;
  /** 返回 [min, max] 闭区间内的确定性整数 */
  nextInt(min: number, max: number): number;
  /** 万分比概率判定（bps ∈ [0, 10000]） */
  chanceBps(bps: number): boolean;
  /** 从非空数组中确定性随机选取 1 项 */
  pick<T>(items: readonly T[]): T;
  /** 按非负整数权重确定性随机选取 1 项 */
  pickWeighted<T>(items: readonly T[], getWeight: (item: T) => number): T;
  /** 返回确定性洗牌后的新数组（不修改原数组） */
  shuffle<T>(items: readonly T[]): T[];
  /** 导出当前状态供快照或联机校验 */
  getState(): SeededRNGState;
  /** 恢复到指定状态 */
  setState(state: SeededRNGState): void;
}

/** 兵种底层机制标签 */
export type CombatTag =
  | 'RULE_EXECUTION'
  | 'ANTI_MOVING'
  | 'REFLECT'
  | 'ANTI_SYSTEM'
  | 'SILENCE_FIELD'
  | 'ANTI_GIMMICK_FIELD'
  | 'ANTI_GATE_CAMP'
  | 'REVIVE'
  | 'SAVE_LOAD'
  | 'CAUSAL_DEBT'
  | 'TIME_REWIND'
  | 'DISGUISE'
  | 'PUDDLE_ZONE'
  | 'CLONE_SPLIT'
  | 'POSSESSION'
  | 'DAMAGE_TRANSFER'
  | 'HP_LOCK'
  | 'GATE_CAMP'
  | 'SNIPER'
  | 'CAUSAL_INVERT'
  | 'BUFF_STRIP'
  | 'IFF_BLACKOUT'
  | 'COORDINATE_SCAN'
  | 'READ_ONLY_FIELD'
  | 'SUMMONED'
  | 'MELEE'
  | 'RANGED'
  | 'ECHO_CLONE'
  | 'SAVE_POINT'
  | 'HEAL_CONVERT'
  | 'TRAP_BOX'
  | 'SOUND_RULE'
  | 'POLYMORPH'
  | 'PHYSICAL_WALL';
