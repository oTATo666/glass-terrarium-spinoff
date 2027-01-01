import type {
  BattlePhase,
  BossContract,
  BossId,
  BossRuntimeState,
  CardOption,
  DamageEvent,
  DamageFlag,
  DeskToolId,
  DeskToolView,
  EntityId,
  EntityRenderItem,
  Faction,
  HudViewModel,
  MatchMode,
  NarrativeLogSummary,
  PlatformAdapter,
  PlayableFaction,
  PlayerCommand,
  ProsperitySanctionType,
  ProsperityState,
  RenderSnapshot,
  RouletteActionType,
  RoundSettlementView,
  RuleContext,
  SeededRNG,
  SoulAnchorState,
  SpawnRequest,
  StatusEffectState,
  StatusEffectType,
  SystemEffectContext,
  SystemId,
  SystemRuntimeState,
  SystemSlotEvaluation,
  UIScamEvent,
  UnitBehavior,
  UnitConfig,
  UnitId,
  UnitRuntimeState,
  Vec2Int,
  VisualCueEvent,
  WaveBriefingView,
  WavePreviewEntry,
  ZoneState,
  ZoneType,
} from '@/types';
import {
  BASE_EMERGENCY_PULSE_DAMAGE,
  BASE_EMERGENCY_PULSE_HP_BPS,
  BASE_EMERGENCY_PULSE_KNOCKBACK,
  BASE_MAX_HP,
  BPS_BASE,
  DEPLOY_ENERGY_INITIAL,
  DEPLOY_ENERGY_MAX,
  DEPLOY_ENERGY_REGEN_DENOMINATOR,
  DEPLOY_ENERGY_REGEN_NUMERATOR,
  DEPLOY_OVERHEAT_DURATION_TICKS,
  DEPLOY_OVERHEAT_MAX_STACKS,
  DEPLOY_OVERHEAT_TAX_PER_STACK,
  DEPLOY_ZONE_MAX_X,
  DEPLOY_ZONE_MAX_Y,
  DEPLOY_ZONE_MIN_X,
  DEPLOY_ZONE_MIN_Y,
  DESK_TOOL_OVERDRAFT_AMOUNT,
  DESK_TOOL_OVERDRAFT_LOCK_TICKS,
  DESK_TOOL_REDACTION_DURATION_TICKS,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_HEARTS,
  MAX_SYSTEM_SLOTS,
  MIRROR_SUM_Y,
  REFRESH_DRAFT_ENERGY_COST,
  REWIND_WINDOW_TICKS,
  ROULETTE_CHAMBER_COUNT,
  ROULETTE_ENEMY_BASE_LIVE_DMG,
  ROULETTE_ENEMY_LIVE_DMG,
  ROULETTE_MANUAL_RELOAD_ENERGY_COST,
  ROULETTE_SELF_BLANK_ENERGY,
  ROULETTE_SELF_BLANK_HASTE_TICKS,
  ROULETTE_SELF_BLANK_SAWED_ENERGY,
  ROULETTE_SELF_LIVE_DMG,
  ROULETTE_SELF_LIVE_SAWED_DMG,
  TICK_RATE,
} from '@/types';
import {
  COLLECTIBLE_UNITS,
  DEATH_EXHIBITS,
  PHASE1_UNITS,
  SYSTEM_BEHAVIOR_MAP,
  SYSTEM_CONFIGS,
  UNIT_CONFIG_MAP,
  createInitialProsperityState,
  generateDraftOptions,
  updateProsperity,
  validateDeck,
} from '@/data';
import {
  createBossAbsoluteNumController,
  createBossBranchContract,
  createBossHiveContract,
  createBossLandladyContract,
  createBossLoomContract,
  createBossParadoxBoxController,
  createBossPseudoGodContract,
  createBossTyrantContract,
  type AbsoluteNumController,
  type ParadoxBoxController,
} from './bosses';
import { EntityPool, mergeOverflowUnits, type EntityPoolStats } from './EntityPool';
import { RevolverRoulette } from './RevolverRoulette';
import { RulePipeline } from './RulePipeline';
import { createSeededRng } from './SeededRng';
import { evaluateSystemSlots, getActiveSystemCount } from './SystemSlotEvaluator';
import { CausalDebtLedger, TemporalBuffer } from './TemporalBuffer';
import { UIScamController } from './UIScamController';
import {
  createAllUnitBehaviorMap,
  notifyShatteredChimes,
  triggerTwistedNurseConversion,
} from './units';

export type PlayScenarioId =
  | 'SIEGE_NIGHTMARE'
  | 'PVP_STANDARD'
  | 'PVP_ONLINE'
  | 'BOSS_LANDLADY'
  | 'BOSS_HIVE'
  | 'BOSS_BRANCH'
  | 'BOSS_TYRANT'
  | 'BOSS_LOOM'
  | 'BOSS_PSEUDO_GOD'
  | 'BOSS_PARADOX_BOX'
  | 'BOSS_ABSOLUTE_NUM'
  | 'GOOSE_STRESS';

export interface ActionLogStats {
  readonly refreshCount: number;
  readonly speedToggleCount: number;
  readonly scamHijackCount: number;
  readonly redactionUseCount: number;
}

export interface BattleEngineOptions {
  readonly seed?: number;
  readonly mode?: MatchMode;
  readonly scenario?: PlayScenarioId;
  readonly platform?: PlatformAdapter;
  readonly deckUnitIds?: readonly UnitId[];
}

interface SiegeSubWave {
  readonly delayTicks: number;
  readonly spawns: readonly { readonly unitId: UnitId; readonly count: number }[];
  readonly bossId?: BossId;
  readonly announceText?: string;
}

interface SiegeScamTrigger {
  readonly delayTicks: number;
  readonly scam:
    | 'RUNAWAY_CARD'
    | 'HP_BAR_SWAP'
    | 'FAKE_AD_POPUP'
    | 'INK_BLACKOUT_CARD'
    | 'FAKE_SYSTEM_ANNOUNCEMENT'
    | 'UNILATERAL_SPEED_UP';
}

interface SiegeEmergencyWave {
  readonly minElapsedTicks: number;
  readonly minPlayerUnits?: number;
  readonly maxEnemyBaseHp?: number;
  readonly maxPlayerPushY?: number;
  readonly spawns: readonly { readonly unitId: UnitId; readonly count: number }[];
  readonly announceText: string;
}

interface SiegeWaveDef {
  readonly title: string;
  readonly subtitle: string;
  readonly counterHint: string;
  readonly previewEntries: readonly WavePreviewEntry[];
  readonly guaranteedCounters: readonly UnitId[];
  readonly subWaves: readonly SiegeSubWave[];
  readonly emergencyReinforcements: readonly SiegeEmergencyWave[];
  readonly scams: readonly SiegeScamTrigger[];
}

const PREP_DURATION_TICKS = 5 * TICK_RATE; // 5s 来袭警报备战期
const COUNTER_BANNER_MIN_TICKS = 44; // 2.2s
const BOSS_CHAPTER_BANNER_MAX_TICKS = 30; // 1.5s 自动收起防挡血条
const SCREEN_SHAKE_TICKS = 12; // 0.6s
const C04_TAUNT_RADIUS = 2600;
const C04_TAUNT_MIN_POWER = 400;

const SIEGE_WAVES: readonly SiegeWaveDef[] = [
  {
    title: '⚠️ 第 1 波 · 阴间围城压境',
    subtitle: '堵门怪×3 · 复活甲×4 · 鹅群×4 · 泥头车×1',
    counterHint: '推荐反制：维度保安(碎鹅) · 时间猫(断复活) · 夺舍史莱姆(反水泥头车)',
    previewEntries: [
      { unitId: 'D02', spriteId: 'D02', name: '堵门怪', count: 3 },
      { unitId: 'B01', spriteId: 'B01', name: '复活甲', count: 4 },
      { unitId: 'C03', spriteId: 'C03', name: '薛定谔鹅', count: 4 },
      { unitId: 'D01', spriteId: 'D01', name: '泥头车', count: 1 },
    ],
    guaranteedCounters: ['A05', 'B04', 'C04'],
    subWaves: [
      {
        delayTicks: 0,
        spawns: [
          { unitId: 'D02', count: 2 },
          { unitId: 'B01', count: 2 },
        ],
        announceText: '敌军先锋裂隙降临！',
      },
      {
        delayTicks: 110,
        spawns: [
          { unitId: 'C03', count: 4 },
          { unitId: 'B01', count: 2 },
        ],
        announceText: '⚠️ 鹅群与复活甲人海压上！',
      },
      {
        delayTicks: 240,
        spawns: [
          { unitId: 'D02', count: 1 },
          { unitId: 'D01', count: 1 },
        ],
        announceText: '⚠️ 老实泥头车进场冲锋！',
      },
    ],
    emergencyReinforcements: [
      {
        minElapsedTicks: 60,
        minPlayerUnits: 7,
        maxEnemyBaseHp: 820,
        maxPlayerPushY: 5400,
        spawns: [
          { unitId: 'D02', count: 1 },
          { unitId: 'C03', count: 3 },
          { unitId: 'D01', count: 1 },
        ],
        announceText: '⚠️ 敌军紧急增援！泥头车+鹅群反扑！',
      },
      {
        minElapsedTicks: 150,
        minPlayerUnits: 9,
        maxEnemyBaseHp: 620,
        spawns: [
          { unitId: 'B01', count: 3 },
          { unitId: 'D02', count: 1 },
          { unitId: 'C03', count: 2 },
        ],
        announceText: '⚠️ 第二波高压增援空降！',
      },
    ],
    scams: [
      { delayTicks: 60, scam: 'RUNAWAY_CARD' },
      { delayTicks: 160, scam: 'FAKE_AD_POPUP' },
      { delayTicks: 260, scam: 'HP_BAR_SWAP' },
    ],
  },
  {
    title: '⚠️ 第 2 波 · 镜面军团 + 记仇老板娘',
    subtitle: '镜面行者×6 · 泥头车×2 · 鹅群×11 · 老板娘×1',
    counterHint: '推荐反制：潮湿水鬼(破镜面) · 夺舍史莱姆(反水泥头车) · 维度保安(碎鹅)',
    previewEntries: [
      { unitId: 'A02', spriteId: 'A02', name: '镜面行者', count: 6 },
      { unitId: 'D01', spriteId: 'D01', name: '泥头车', count: 2 },
      { unitId: 'C03', spriteId: 'C03', name: '薛定谔鹅', count: 11 },
      { unitId: 'BOSS_LANDLADY', spriteId: 'BOSS_LANDLADY', name: '记仇老板娘', count: 1, isBoss: true },
    ],
    guaranteedCounters: ['C02', 'C04', 'A05'],
    subWaves: [
      {
        delayTicks: 0,
        spawns: [
          { unitId: 'A02', count: 3 },
          { unitId: 'C03', count: 5 },
        ],
        announceText: '镜面反伤排推进中！',
      },
      {
        delayTicks: 80,
        spawns: [
          { unitId: 'D01', count: 2 },
          { unitId: 'A02', count: 3 },
        ],
        announceText: '⚠️ 双泥头车 + 镜面排压境！',
      },
      {
        delayTicks: 180,
        spawns: [{ unitId: 'C03', count: 6 }],
        bossId: 'BOSS_LANDLADY',
        announceText: '⚠️ 记仇老板娘破框入场！',
      },
    ],
    emergencyReinforcements: [
      {
        minElapsedTicks: 70,
        minPlayerUnits: 8,
        maxEnemyBaseHp: 820,
        maxPlayerPushY: 5400,
        spawns: [
          { unitId: 'A02', count: 2 },
          { unitId: 'D01', count: 1 },
          { unitId: 'C03', count: 4 },
        ],
        announceText: '⚠️ 敌军紧急增援！镜面泥头车反扑！',
      },
      {
        minElapsedTicks: 160,
        minPlayerUnits: 10,
        maxEnemyBaseHp: 620,
        spawns: [
          { unitId: 'D02', count: 3 },
          { unitId: 'B01', count: 4 },
        ],
        announceText: '⚠️ 第二波堵门复活增援！',
      },
    ],
    scams: [
      { delayTicks: 80, scam: 'INK_BLACKOUT_CARD' },
      { delayTicks: 180, scam: 'HP_BAR_SWAP' },
      { delayTicks: 300, scam: 'FAKE_SYSTEM_ANNOUNCEMENT' },
    ],
  },
  {
    title: '⚠️ 第 3 波 · 终局母巢废案潮',
    subtitle: '复活甲×8 · 鹅群×8 · 堵门怪×6 · 泥头车×2 · 废案母巢×1',
    counterHint: '推荐反制：调频雷达(照出母巢) · 时间猫(抹除复活) · 维度保安(碎鹅)',
    previewEntries: [
      { unitId: 'B01', spriteId: 'B01', name: '复活甲', count: 8 },
      { unitId: 'C03', spriteId: 'C03', name: '薛定谔鹅', count: 8 },
      { unitId: 'D02', spriteId: 'D02', name: '堵门怪', count: 6 },
      { unitId: 'D01', spriteId: 'D01', name: '泥头车', count: 2 },
      { unitId: 'BOSS_HIVE', spriteId: 'BOSS_HIVE', name: '废案母巢', count: 1, isBoss: true },
    ],
    guaranteedCounters: ['E02', 'B04', 'A05'],
    subWaves: [
      {
        delayTicks: 0,
        spawns: [
          { unitId: 'D02', count: 3 },
          { unitId: 'B01', count: 4 },
        ],
        bossId: 'BOSS_HIVE',
        announceText: '⚠️ 废案母巢与先锋降临！',
      },
      {
        delayTicks: 100,
        spawns: [
          { unitId: 'C03', count: 8 },
          { unitId: 'B01', count: 4 },
        ],
        announceText: '⚠️ 终局鹅群 + 复活甲海啸！',
      },
      {
        delayTicks: 200,
        spawns: [
          { unitId: 'D02', count: 3 },
          { unitId: 'D01', count: 2 },
        ],
        announceText: '⚠️ 最后的堵门泥头车突袭！',
      },
    ],
    emergencyReinforcements: [
      {
        minElapsedTicks: 80,
        minPlayerUnits: 8,
        maxEnemyBaseHp: 820,
        maxPlayerPushY: 5400,
        spawns: [
          { unitId: 'C03', count: 6 },
          { unitId: 'B01', count: 3 },
        ],
        announceText: '⚠️ 母巢应急孵化！鹅群与复活甲增援！',
      },
      {
        minElapsedTicks: 170,
        minPlayerUnits: 10,
        maxEnemyBaseHp: 620,
        spawns: [
          { unitId: 'D02', count: 3 },
          { unitId: 'D01', count: 1 },
        ],
        announceText: '⚠️ 终局第二波堵门突袭增援！',
      },
    ],
    scams: [
      { delayTicks: 70, scam: 'RUNAWAY_CARD' },
      { delayTicks: 180, scam: 'FAKE_AD_POPUP' },
      { delayTicks: 280, scam: 'UNILATERAL_SPEED_UP' },
    ],
  },
];

const DEFAULT_DECK: readonly UnitId[] = COLLECTIBLE_UNITS.map((unit) => unit.id);

const DRAFT_DURATION_TICKS = 12 * TICK_RATE; // 12s
const MAX_COMBAT_TICKS = 90 * TICK_RATE; // 90s 超时判胜负防卡局
const NARRATIVE_LOG_STORAGE_KEY = 'glass_terrarium_narrative_log_v1';
const BASE_PULSE_RADIUS = 3800;
const DEFAULT_CARD_COST = 25;
const BASE_PULSE_FLASH_TICKS = 24;

export const ENEMY_BASE_POS: Vec2Int = { x: Math.floor(LOGICAL_WIDTH / 2), y: 2900 };
export const PLAYER_BASE_POS: Vec2Int = { x: Math.floor(LOGICAL_WIDTH / 2), y: 10300 };

const PLAYER_SPAWN: Vec2Int = { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 600 };
const ENEMY_SPAWN: Vec2Int = { x: ENEMY_BASE_POS.x, y: ENEMY_BASE_POS.y + 600 };

const SANCTION_LABELS: Readonly<Record<ProsperitySanctionType, string | null>> = {
  NONE: null,
  DROP_GATE_BOSS: '顺境制裁：空降堵门怪！',
  SYSTEM_TAKEOVER_GEESE: '系统接管：大哥已换成 3 只薛定谔的鹅',
  HANG_MVP_CORPSE: '记仇挂顶：上回合 MVP 被挂顶滴酸墨水',
};

function createEmptyNarrativeLog(): NarrativeLogSummary {
  return {
    totalMatches: 0,
    consecutiveLossesToBoss: 0,
    mostUsedUnit: null,
    lastDeathCard: null,
    winRateDeck: [],
  };
}

function intDistSq(a: Vec2Int, b: Vec2Int): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function intDistance(a: Vec2Int, b: Vec2Int): number {
  return Math.floor(Math.sqrt(intDistSq(a, b)));
}

function isZoneActive(zone: ZoneState, tick: number): boolean {
  return zone.expiresTick < 0 || zone.expiresTick > tick;
}

function isInsideZone(pos: Vec2Int, zone: ZoneState): boolean {
  return intDistSq(pos, zone.center) <= zone.radius * zone.radius;
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * 《琉璃箱庭：废案回收站》纯 TS 确定性核心引擎（20Hz 固定步长，零 DOM / 零原生随机 / 零原生时间）。
 */
export class BattleEngine {
  readonly rng: SeededRNG;
  readonly pool = new EntityPool();
  readonly pipeline = new RulePipeline();
  readonly temporalBuffer = new TemporalBuffer(REWIND_WINDOW_TICKS);
  readonly debtLedger = new CausalDebtLedger();
  readonly scamController = new UIScamController();

  private readonly platform: PlatformAdapter | null;
  private readonly unitConfigs: ReadonlyMap<UnitId, UnitConfig> = UNIT_CONFIG_MAP;
  private readonly behaviors: ReadonlyMap<UnitId, UnitBehavior>;
  private readonly bossContracts = new Map<BossId, BossContract>();
  private readonly paradoxBoxController: ParadoxBoxController;
  private readonly absoluteNumController: AbsoluteNumController;

  private readonly roulette: RevolverRoulette;
  private readonly enemyRoulette: RevolverRoulette;
  private initialSeed = 20261226;
  private vignetteFlashUntilTick = 0;
  private vignetteFlashColor: 'CRIMSON' | 'GOLD' | 'CYAN' | null = null;
  private currentTick = 0;
  private round = 1;
  private mode: MatchMode;
  private phase: BattlePhase = 'PREP';
  private activeScenario: PlayScenarioId = 'SIEGE_NIGHTMARE';
  private deckUnitIds: UnitId[];
  private enemyDeckUnitIds: UnitId[] = DEFAULT_DECK.slice();
  private enemyOverheatStacks = 0;
  private enemyOverheatExpiresTick = 0;
  private enemyEnergyLockTicks = 0;
  private enemyRedactionUsesRemaining = 1;
  private enemyOverdraftUsesRemaining = 1;
  private enemyRedactionActiveUntilTick = 0;

  private nextEntityId = 1;
  private nextZoneId = 1;
  private nextDamageEventId = 1;
  private nextCueId = 1;
  private nextAnchorId = 1;

  private entities: UnitRuntimeState[] = [];
  private zones: ZoneState[] = [];
  private visualCues: VisualCueEvent[] = [];
  private soulAnchors: SoulAnchorState[] = [];

  private playerBaseHp = BASE_MAX_HP;
  private enemyBaseHp = BASE_MAX_HP;
  private playerHearts = MAX_HEARTS;
  private enemyHearts = MAX_HEARTS;
  private playerDeployEnergy = DEPLOY_ENERGY_INITIAL;
  private enemyDeployEnergy = DEPLOY_ENERGY_INITIAL;
  private playerEnergyRegenAcc = 0;
  private enemyEnergyRegenAcc = 0;
  private playerEmergencyPulseReady = true;
  private enemyEmergencyPulseReady = true;
  private playerPulseFlashTicks = 0;
  private enemyPulseFlashTicks = 0;
  private enemyHandCards: CardOption[] = [];
  private enemyNextDeployTick = 0;
  private nextCardReplaceSeq = 1;
  private readonly entityHitFlashUntil = new Map<EntityId, number>();
  private readonly entitySkillFlashUntil = new Map<EntityId, number>();
  private readonly entityAttackAnimUntil = new Map<EntityId, number>();
  private readonly entityFacingDir = new Map<EntityId, -1 | 1>();

  private playerProsperity: ProsperityState = createInitialProsperityState();
  private enemyProsperity: ProsperityState = createInitialProsperityState();

  private ownedSystemIds: SystemId[] = [];
  private enemyOwnedSystemIds: SystemId[] = [];
  private readonly systemStates = new Map<SystemId, SystemRuntimeState>();
  private playerBoostedUnitIdThisRound: UnitId | null = null;
  private playerBoostedPowerMultiplierBps = 20000;
  private sleptUnitIdsThisRound = new Set<UnitId>();
  private pendingSleepUnitIdsNextRound = new Set<UnitId>();
  private enemyNextRoundDamageBonusBps = 0;
  private currentS06Alignment: 'GOOD_HEAL' | 'EVIL_EXPLODE' = 'GOOD_HEAL';
  private playerStolenBuffNextSpawn: StatusEffectType | null = null;
  private systemLockUntilRound = 0;
  private bannedUnitIds: UnitId[] = [];
  private hangedMvpUnitId: UnitId | null = null;
  private lastRoundMvpUnitId: UnitId | null = null;
  private draftCards: CardOption[] = [];
  private draftDeadlineTick = DRAFT_DURATION_TICKS;
  private prepDeadlineTick = PREP_DURATION_TICKS;
  private combatStartTick = 0;
  private speed2xRequested = false;
  private siegeNextWaveIndex = 0;
  private siegeNextScamIndex = 0;
  private readonly triggeredEmergencyIndices = new Set<number>();
  private counterBannerText: string | null = null;
  private counterBannerUntilTick = 0;
  private counterBannerPriorityUntilTick = 0;
  private lastNormalBannerTick = -999;
  private inChimeNotify = false;
  private actionRefreshCount = 0;
  private actionSpeedToggleCount = 0;
  private actionScamHijackCount = 0;
  private actionRedactionUseCount = 0;
  private openingUnitPickCounts = new Map<UnitId, number>();
  private recentDeathCauses: string[] = [];
  private bossChapterBannerUntilTick = 0;
  private screenShakeUntilTick = 0;
  private playerOverheatStacks = 0;
  private playerOverheatExpiresTick = 0;
  private energyLockTicks = 0;
  private lastCounterRefundTick = -999;
  private hitStopVisualUntilTick = 0;
  private redactionSlashUntilTick = 0;
  private redactionActiveUntilTick = 0;
  private redactionUsesRemaining = 1;
  private overdraftUsesRemaining = 1;
  private hpSwapNotarizedThisRound = false;
  private domeWeakpoints: {
    readonly weakpointId: string;
    readonly pos: Vec2Int;
    hp: number;
    readonly maxHp: number;
    cracked: boolean;
  }[] = [];
  private domeWeakpointsSpawnedForPhase: number | null = null;
  private pendingBossDomeStunTicks = 0;
  private prevBossStageState: BossRuntimeState['stageState'] | null = null;

  private activeBoss: { contract: BossContract; state: BossRuntimeState } | null = null;
  private settlement: RoundSettlementView | null = null;

  private playerArmyRoster: UnitId[] = ['A01', 'A02', 'B01'];
  private enemyArmyRoster: UnitId[] = ['B01', 'C02', 'D02'];
  private unitDamageStats = new Map<UnitId, number>();
  private unitPickStats = new Map<UnitId, number>();
  private sameTickReviveBlocked = new Set<EntityId>();
  private playerReviveBlockedThisRound = false;
  private lastPickedCardUnitId: UnitId | null = null;
  private narrativeLog: NarrativeLogSummary;
  private pendingSanctionForNextRound: ProsperitySanctionType = 'NONE';
  private readonly ruleContext: RuleContext;

  constructor(options: BattleEngineOptions = {}) {
    this.initialSeed = options.seed ?? 20261226;
    this.rng = createSeededRng(this.initialSeed);
    this.roulette = new RevolverRoulette(this.initialSeed);
    this.enemyRoulette = new RevolverRoulette((this.initialSeed ^ 0x3c6ef372) >>> 0);
    this.mode = options.mode ?? 'PVP_DUEL';
    this.activeScenario = options.scenario ?? 'SIEGE_NIGHTMARE';
    this.platform = options.platform ?? null;
    this.deckUnitIds = options.deckUnitIds ? options.deckUnitIds.slice() : DEFAULT_DECK.slice();
    this.narrativeLog = this.loadNarrativeLog();

    this.ruleContext = this.buildRuleContext();

    this.behaviors = createAllUnitBehaviorMap({
      timeCat: {
        onRewindPulse: (source, center, radius, rewindTicks, ctx) => {
          const targets = this.entities.filter(
            (entity) =>
              entity.layer === 'BATTLEFIELD' &&
              entity.lifecycle !== 'DEAD' &&
              entity.lifecycle !== 'ERASED' &&
              entity.faction !== source.faction &&
              intDistSq(entity.pos, center) <= radius * radius,
          );
          const allowed = targets.filter((target) => {
            const bossInfo = this.getBossInfo(target.entityId);
            return this.pipeline.checkControlOrIntelAllowed(target, 'TIME_REWIND', ctx, bossInfo);
          });
          if (allowed.length === 0) return;
          const report = this.temporalBuffer.rewindEntities({
            currentTick: this.currentTick,
            rewindTicks,
            targets: allowed,
            ctx,
            debtLedger: this.debtLedger,
            getSoulAnchor: (id) => this.findSoulAnchorForEntity(id),
            isReadOnlyBlocked: (entity) => this.isReadOnlyBlocked(entity),
            setSameTickReviveBlocked: (id) => this.sameTickReviveBlocked.add(id),
            settleDebtOnRewind: false,
          });
          if (report.erasedRevivingCount >= 1) {
            ctx.emitVisualCue({
              type: 'COUNTER_BANNER',
              pos: { x: center.x, y: center.y },
              entityId: source.entityId,
              text: `【时间回拨！抹除 ${report.erasedRevivingCount} 名复活中敌军！】`,
              durationTicks: COUNTER_BANNER_MIN_TICKS,
            });
          }
        },
      },
      possession: {
        isInEnemyAntiGimmickField: (entity) => this.isInEnemyAntiGimmickField(entity),
        onPossessed: (_victim, killer) => {
          this.entitySkillFlashUntil.set(killer.entityId, this.currentTick + 12);
          if (this.activeBoss?.state.entityId === killer.entityId) return;
          this.recordUnitDamage(killer.unitId, 50);
        },
      },
      radar: {
        scanUncoordinatedBosses: (_source, progressBps, ctx) => {
          if (!this.activeBoss) return;
          const bossState = this.activeBoss.state;
          const bossEntity = this.getEntity(bossState.entityId);
          if (!bossEntity || bossEntity.lifecycle !== 'ALIVE') return;
          if (bossState.isUncoordinated || bossState.numericCrushActive) {
            bossState.coordinateProgressBps = Math.min(
              BPS_BASE,
              bossState.coordinateProgressBps + progressBps,
            );
            if (bossState.bossId === 'BOSS_ABSOLUTE_NUM') {
              this.absoluteNumController.onRadarScanProgress(
                bossState,
                bossState.coordinateProgressBps,
                ctx,
              );
            }
            if (bossState.isUncoordinated && bossState.coordinateProgressBps >= BPS_BASE) {
              bossState.isUncoordinated = false;
              ctx.removeStatus(bossEntity.entityId, 'UNCOORDINATED');
              ctx.emitVisualCue({
                type: 'TEXT_POP',
                pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
                entityId: bossEntity.entityId,
                text: '坐标已锁定！',
                durationTicks: 40,
              });
            }
          }
        },
      },
      goose: {
        getGuaranteedProcBossEntityId: () => {
          if (
            this.activeBoss &&
            this.activeBoss.state.stageState === 'ENGAGED' &&
            this.activeBoss.state.guaranteedProcActive
          ) {
            return this.activeBoss.state.entityId;
          }
          return null;
        },
      },
      parallelEcho: {
        getHistoricalPos: (entityId, targetTick) =>
          this.temporalBuffer.getEntityPosNearTick(entityId, targetTick),
      },
      savePoint: {
        reviveDeadAllies: (faction, pos, maxCount, ctx) => {
          let revived = 0;
          for (const dead of this.entities) {
            if (revived >= maxCount) break;
            if (dead.faction !== faction) continue;
            if (dead.lifecycle !== 'DEAD') continue;
            if (dead.tier === 'BOSS' || dead.tier === 'STRUCTURE' || dead.tier === 'AVATAR') continue;
            if (dead.customCounters.isSavePoint === 1 || dead.customCounters.isEcho === 1) continue;
            dead.lifecycle = 'ALIVE';
            dead.hp = Math.max(1, Math.floor((dead.maxHp * 70) / 100));
            dead.pos.x = clampInt(pos.x + (revived - 1) * 180, 360, LOGICAL_WIDTH - 360);
            dead.pos.y = clampInt(pos.y, 2400, 10600);
            dead.reviveCompleteTick = null;
            revived += 1;
            ctx.emitVisualCue({
              type: 'REWIND_RIPPLE',
              pos: { x: dead.pos.x, y: dead.pos.y },
              entityId: dead.entityId,
              text: '存档点拉回！',
              durationTicks: 24,
            });
          }
          return revived;
        },
      },
      mimicHuman: {
        isInEnemyAntiGimmickField: (entity) => this.isInEnemyAntiGimmickField(entity),
      },
      inkBlob: {
        onInkPaintArea: (_source, center, radius, ctx) => {
          if (!this.activeBoss) return;
          if (this.activeBoss.state.bossId === 'BOSS_PARADOX_BOX') {
            this.paradoxBoxController.onInkPaintArea(
              this.activeBoss.state,
              center,
              radius,
              ctx,
            );
          } else if (this.activeBoss.state.bossId === 'BOSS_ABSOLUTE_NUM') {
            this.absoluteNumController.onInkPaintArea(
              this.activeBoss.state,
              center,
              radius,
              ctx,
            );
          }
        },
      },
    });

    const landlady = createBossLandladyContract({
      getLastRoundMvpUnitId: () => this.lastRoundMvpUnitId,
      devourTopDraftCard: () => {
        if (this.draftCards.length === 0) return null;
        let topIdx = 0;
        for (let i = 1; i < this.draftCards.length; i += 1) {
          if (this.draftCards[i].powerScore > this.draftCards[topIdx].powerScore) {
            topIdx = i;
          }
        }
        const [removed] = this.draftCards.splice(topIdx, 1);
        return removed ? removed.title : null;
      },
      banUnitForRound: (unitId) => {
        if (!this.bannedUnitIds.includes(unitId)) {
          this.bannedUnitIds.push(unitId);
        }
      },
      onFakeEmptyHpTriggered: (bossId, durationTicks) => {
        this.scamController.triggerFakeEmptyBossHp(this.currentTick, bossId, durationTicks);
      },
      onFakeEmptyHpCleared: () => {
        this.scamController.removeByType('FAKE_EMPTY_BOSS_HP');
      },
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
    });

    const hive = createBossHiveContract({
      registerSoulAnchor: (anchor) => {
        const created: SoulAnchorState = { ...anchor, anchorId: this.nextAnchorId };
        this.nextAnchorId += 1;
        this.soulAnchors.push(created);
        return created;
      },
      getOwnedSystemIds: () => this.ownedSystemIds,
      banUnitForRound: (unitId) => {
        if (!this.bannedUnitIds.includes(unitId)) {
          this.bannedUnitIds.push(unitId);
        }
      },
      upsertUiAvatarScam: (avatarEntityId, slot, hp, maxHp, durationTicks) => {
        this.scamController.upsertUiHiddenAvatar(
          this.currentTick,
          avatarEntityId,
          slot,
          hp,
          maxHp,
          durationTicks,
        );
      },
      removeUiAvatarScam: (avatarEntityId) => {
        this.scamController.removeUiAvatar(avatarEntityId);
      },
      onHiveFullyDefeated: () => {
        this.finishCombatRound(true);
      },
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
    });

    const pseudoGod = createBossPseudoGodContract({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
      getActionLogSummary: () =>
        `刷新${this.actionRefreshCount}/加速${this.actionSpeedToggleCount}/反杀${this.actionScamHijackCount}`,
    });

    this.paradoxBoxController = createBossParadoxBoxController({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
    });

    this.absoluteNumController = createBossAbsoluteNumController({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
      upsertUiPylonScam: (avatarEntityId, slot, hp, maxHp, durationTicks) => {
        this.scamController.upsertUiHiddenAvatar(
          this.currentTick,
          avatarEntityId,
          slot,
          hp,
          maxHp,
          durationTicks,
        );
      },
      removeUiPylonScam: (avatarEntityId) => {
        this.scamController.removeUiAvatar(avatarEntityId);
      },
    });

    const branch = createBossBranchContract({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
      registerSoulAnchor: (anchor) => {
        const created: SoulAnchorState = { ...anchor, anchorId: this.nextAnchorId };
        this.nextAnchorId += 1;
        this.soulAnchors.push(created);
        return created;
      },
      reviveDeadEnemy: (ctx) => {
        for (const dead of this.entities) {
          if (dead.faction !== 'ENEMY' || dead.lifecycle !== 'DEAD') continue;
          if (dead.tier === 'BOSS' || dead.tier === 'STRUCTURE' || dead.tier === 'AVATAR') continue;
          dead.lifecycle = 'ALIVE';
          dead.hp = Math.max(1, Math.floor((dead.maxHp * 50) / 100));
          dead.reviveCompleteTick = null;
          ctx.emitVisualCue({
            type: 'REWIND_RIPPLE',
            pos: { x: dead.pos.x, y: dead.pos.y },
            entityId: dead.entityId,
            text: '坏档捞尸！',
            durationTicks: 24,
          });
          return true;
        }
        return false;
      },
      forceRedraftPlayerCards: (count) => {
        const limit = Math.min(count, this.draftCards.length);
        for (let i = 0; i < limit; i += 1) {
          this.replaceSingleCardSlot('PLAYER', i);
        }
      },
    });

    const tyrant = createBossTyrantContract({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
      isInFriendlyAntiGimmickField: (entity) => this.isInFriendlyAntiGimmickField(entity),
    });

    const loom = createBossLoomContract({
      grantPlayerEnergy: (amount) => {
        this.grantPlayerEnergy(amount);
      },
      rewindPlayerUnits: (rewindTicks) => {
        const targets = this.entities.filter(
          (entity) =>
            entity.layer === 'BATTLEFIELD' &&
            entity.faction === 'PLAYER' &&
            entity.lifecycle !== 'DEAD' &&
            entity.lifecycle !== 'ERASED' &&
            entity.tier !== 'STRUCTURE',
        );
        if (targets.length === 0) return;
        this.temporalBuffer.rewindEntities({
          currentTick: this.currentTick,
          rewindTicks,
          targets,
          ctx: this.ruleContext,
          debtLedger: this.debtLedger,
          getSoulAnchor: (id) => this.findSoulAnchorForEntity(id),
          isReadOnlyBlocked: (entity) => this.isReadOnlyBlocked(entity),
          setSameTickReviveBlocked: (id) => this.sameTickReviveBlocked.add(id),
          settleDebtOnRewind: true,
        });
      },
      forceShufflePlayerHand: () => {
        if (this.draftCards.length > 1) {
          this.draftCards = this.rng.shuffle(this.draftCards);
        }
      },
    });

    this.bossContracts.set(landlady.config.id, landlady);
    this.bossContracts.set(hive.config.id, hive);
    this.bossContracts.set(branch.config.id, branch);
    this.bossContracts.set(tyrant.config.id, tyrant);
    this.bossContracts.set(loom.config.id, loom);
    this.bossContracts.set(pseudoGod.config.id, pseudoGod);
    this.bossContracts.set(this.paradoxBoxController.contract.config.id, this.paradoxBoxController.contract);
    this.bossContracts.set(this.absoluteNumController.contract.config.id, this.absoluteNumController.contract);

    if (this.activeScenario === 'SIEGE_NIGHTMARE') {
      this.enterPrepPhase();
    } else if (this.activeScenario === 'PVP_STANDARD') {
      this.enterDraftPhase();
    } else {
      this.startScenario(this.activeScenario);
    }
  }

  get tick(): number {
    return this.currentTick;
  }

  getPhase(): BattlePhase {
    return this.phase;
  }

  getScenario(): PlayScenarioId {
    return this.activeScenario;
  }

  getPoolStats(): EntityPoolStats {
    return this.pool.getStats();
  }

  getRuleContext(): RuleContext {
    return this.ruleContext;
  }

  getActiveBossState(): BossRuntimeState | null {
    return this.activeBoss ? this.activeBoss.state : null;
  }

  getNarrativeLog(): NarrativeLogSummary {
    return this.narrativeLog;
  }

  getActionLogStats(): ActionLogStats {
    return {
      refreshCount: this.actionRefreshCount,
      speedToggleCount: this.actionSpeedToggleCount,
      scamHijackCount: this.actionScamHijackCount,
      redactionUseCount: this.actionRedactionUseCount,
    };
  }

  getSystemSlotEvaluations(): SystemSlotEvaluation[] {
    return evaluateSystemSlots(
      this.ownedSystemIds,
      this.activeBoss?.state.immuneSystemIds ?? [],
    );
  }

  equipSystem(systemId: SystemId): boolean {
    if (this.ownedSystemIds.length >= MAX_SYSTEM_SLOTS) return false;
    if (this.ownedSystemIds.includes(systemId)) return false;
    this.ownedSystemIds.push(systemId);
    this.systemStates.set(systemId, {
      systemId,
      equippedRound: this.round,
      triggersUsed: 0,
      lockedUntilRound: 0,
      weakenedByConflict: false,
    });
    return true;
  }

  getDeckUnitIds(): readonly UnitId[] {
    return this.deckUnitIds.slice();
  }

  setDeckUnitIds(unitIds: readonly UnitId[]): boolean {
    const unlockedIds = COLLECTIBLE_UNITS.map((unit) => unit.id);
    const check = validateDeck(unitIds, unlockedIds, this.unitConfigs);
    if (!check.valid) return false;
    this.deckUnitIds = unitIds.slice();
    return true;
  }

  setEnemyDeckUnitIds(unitIds: readonly UnitId[]): boolean {
    const unlockedIds = COLLECTIBLE_UNITS.map((unit) => unit.id);
    const check = validateDeck(unitIds, unlockedIds, this.unitConfigs);
    if (!check.valid) return false;
    this.enemyDeckUnitIds = unitIds.slice();
    return true;
  }

  /** 启动 1v1 对称联机对局（双端必须传入完全相同的 seed 与双方卡组） */
  startOnlineMatch(config: {
    readonly seed: number;
    readonly hostDeckUnitIds: readonly UnitId[];
    readonly guestDeckUnitIds: readonly UnitId[];
  }): void {
    const unlockedIds = COLLECTIBLE_UNITS.map((unit) => unit.id);
    const hostCheck = validateDeck(config.hostDeckUnitIds, unlockedIds, this.unitConfigs);
    const guestCheck = validateDeck(config.guestDeckUnitIds, unlockedIds, this.unitConfigs);
    this.deckUnitIds = hostCheck.valid ? config.hostDeckUnitIds.slice() : DEFAULT_DECK.slice();
    this.enemyDeckUnitIds = guestCheck.valid
      ? config.guestDeckUnitIds.slice()
      : DEFAULT_DECK.slice();
    this.startScenario('PVP_ONLINE', config.seed);
  }

  /** 计算确定性 32 位 FNV-1a 状态校验哈希（供帧同步失步检测） */
  computeStateHash(): number {
    let hash = 0x811c9dc5;
    const mixInt = (n: number): void => {
      const v = n | 0;
      hash ^= v & 0xff;
      hash = Math.imul(hash, 0x01000193);
      hash ^= (v >>> 8) & 0xff;
      hash = Math.imul(hash, 0x01000193);
      hash ^= (v >>> 16) & 0xff;
      hash = Math.imul(hash, 0x01000193);
      hash ^= (v >>> 24) & 0xff;
      hash = Math.imul(hash, 0x01000193);
    };
    const phaseCode =
      this.phase === 'PREP'
        ? 1
        : this.phase === 'DRAFT'
          ? 2
          : this.phase === 'COMBAT'
            ? 3
            : this.phase === 'BOSS_INTERVENTION'
              ? 4
              : this.phase === 'ROUND_RESULT'
                ? 5
                : 6;
    mixInt(this.currentTick);
    mixInt(this.round);
    mixInt(phaseCode);
    mixInt(this.playerBaseHp);
    mixInt(this.enemyBaseHp);
    mixInt(this.playerHearts);
    mixInt(this.enemyHearts);
    mixInt(this.playerDeployEnergy);
    mixInt(this.enemyDeployEnergy);
    mixInt(this.playerOverheatStacks);
    mixInt(this.enemyOverheatStacks);
    mixInt(this.energyLockTicks);
    mixInt(this.enemyEnergyLockTicks);
    mixInt(this.draftCards.length);
    mixInt(this.enemyHandCards.length);
    mixInt(this.rng.getState().callCount);
    const pRoul = this.roulette.getViewModel(this.currentTick);
    const eRoul = this.enemyRoulette.getViewModel(this.currentTick);
    mixInt(pRoul.magazineIndex);
    mixInt(pRoul.currentIndex);
    mixInt(eRoul.magazineIndex);
    mixInt(eRoul.currentIndex);

    const active = this.entities
      .filter(
        (entity) =>
          entity.layer === 'BATTLEFIELD' &&
          (entity.lifecycle === 'ALIVE' || entity.lifecycle === 'REVIVING'),
      )
      .slice()
      .sort((a, b) => a.entityId - b.entityId);
    mixInt(active.length);
    for (const entity of active) {
      mixInt(entity.entityId);
      mixInt(entity.hp);
      mixInt(entity.shield);
      mixInt(entity.stackCount);
      mixInt(entity.pos.x);
      mixInt(entity.pos.y);
      mixInt(entity.faction === 'PLAYER' ? 1 : entity.faction === 'ENEMY' ? 2 : 3);
    }
    return hash >>> 0;
  }

  /** 按阵营分发指令（联机对称 1v1 专用；PLAYER 与既有单机入口完全一致） */
  dispatchFactionCommand(faction: PlayableFaction, cmd: PlayerCommand): void {
    // 联机 PVP_ONLINE 下屏蔽单机专用/破坏对称性的指令
    if (
      this.activeScenario === 'PVP_ONLINE' &&
      (cmd.type === 'SWITCH_SCENARIO' ||
        cmd.type === 'TOGGLE_SPEED' ||
        cmd.type === 'SELECT_SYSTEM' ||
        cmd.type === 'HIJACK_SCAM')
    ) {
      return;
    }

    if (faction === 'PLAYER') {
      this.dispatchCommand(cmd);
      return;
    }

    switch (cmd.type) {
      case 'DEPLOY_CARD': {
        if (this.phase === 'PREP') {
          this.startCombatPhase();
        }
        if (this.phase !== 'COMBAT') return;
        const idx = this.enemyHandCards.findIndex((card) => card.cardId === cmd.cardId);
        if (idx < 0) return;
        const card = this.enemyHandCards[idx];
        const baseCost = card.cost ?? DEFAULT_CARD_COST;
        const tax = this.enemyOverheatStacks * DEPLOY_OVERHEAT_TAX_PER_STACK;
        const actualCost = baseCost + tax;
        if (this.enemyDeployEnergy < actualCost) return;
        this.enemyDeployEnergy = Math.max(0, this.enemyDeployEnergy - actualCost);
        this.enemyOverheatStacks = Math.min(
          DEPLOY_OVERHEAT_MAX_STACKS,
          this.enemyOverheatStacks + 1,
        );
        this.enemyOverheatExpiresTick = this.currentTick + DEPLOY_OVERHEAT_DURATION_TICKS;
        this.deployCardImmediately('ENEMY', card, cmd.deployX, cmd.deployY);
        this.replaceSingleCardSlot('ENEMY', idx);
        break;
      }

      case 'REFRESH_DRAFT': {
        if (this.phase !== 'COMBAT' && this.phase !== 'PREP') return;
        if (this.phase === 'COMBAT') {
          if (this.enemyDeployEnergy < REFRESH_DRAFT_ENERGY_COST) return;
          this.enemyDeployEnergy = Math.max(0, this.enemyDeployEnergy - REFRESH_DRAFT_ENERGY_COST);
        }
        this.enemyHandCards = this.generateCardsForFaction('ENEMY');
        break;
      }

      case 'USE_DESK_TOOL': {
        if (this.phase !== 'COMBAT') return;
        if (cmd.toolId === 'REDACTION') {
          if (this.enemyRedactionUsesRemaining <= 0) return;
          this.enemyRedactionUsesRemaining -= 1;
          for (const unit of this.entities) {
            if (unit.lifecycle !== 'ALIVE' || unit.layer !== 'BATTLEFIELD') continue;
            if (unit.faction !== 'PLAYER') continue;
            this.ruleContext.removeStatus(unit.entityId, 'BUFF_HASTE');
            this.ruleContext.removeStatus(unit.entityId, 'HP_LOCKED');
            this.ruleContext.removeStatus(unit.entityId, 'DISGUISED');
            if (unit.tier !== 'BOSS') {
              this.ruleContext.removeStatus(unit.entityId, 'INVINCIBLE');
            }
            if (unit.tier === 'BOSS' || unit.tier === 'ELITE') {
              this.ruleContext.applyStatus(unit.entityId, {
                type: 'SILENCED',
                sourceEntityId: null,
                expiresTick: this.currentTick + DESK_TOOL_REDACTION_DURATION_TICKS,
                value: 1,
                stacks: 1,
              });
            }
          }
          this.enemyRedactionActiveUntilTick =
            this.currentTick + DESK_TOOL_REDACTION_DURATION_TICKS;
          this.redactionSlashUntilTick = this.currentTick + 24;
          this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
          this.ruleContext.emitVisualCue({
            type: 'REDACTION_SLASH',
            pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 6000 },
            durationTicks: 24,
          });
        } else if (cmd.toolId === 'OVERDRAFT') {
          if (this.enemyOverdraftUsesRemaining <= 0) return;
          this.enemyOverdraftUsesRemaining -= 1;
          this.enemyDeployEnergy = Math.min(
            DEPLOY_ENERGY_MAX,
            this.enemyDeployEnergy + DESK_TOOL_OVERDRAFT_AMOUNT,
          );
          this.enemyEnergyLockTicks = DESK_TOOL_OVERDRAFT_LOCK_TICKS;
          this.enemyEnergyRegenAcc = 0;
        }
        break;
      }

      case 'ROULETTE_ACTION': {
        this.handleRouletteAction(cmd.action, 'ENEMY');
        break;
      }

      case 'START_COMBAT_NOW':
      case 'START_NEXT_ROUND': {
        this.dispatchCommand(cmd);
        break;
      }

      default:
        break;
    }
  }

  setEnemyOwnedSystemsForTest(systemIds: readonly SystemId[]): void {
    this.enemyOwnedSystemIds = systemIds.slice();
  }

  /**
   * 切换可玩场景并重置对局（供 Web MVP 调试台与单测一键进入 Boss/压测场景）。
   */
  startScenario(scenario: PlayScenarioId, seed?: number): void {
    if (seed !== undefined) {
      this.initialSeed = seed >>> 0;
      this.rng.setState({ algorithm: 'mulberry32', seed: this.initialSeed, callCount: 0 });
    }
    this.activeScenario = scenario;
    this.currentTick = 0;
    this.round = 1;
    this.nextEntityId = 1;
    this.nextZoneId = 1;
    this.nextDamageEventId = 1;
    this.nextCueId = 1;
    this.nextAnchorId = 1;
    this.nextCardReplaceSeq = 1;
    this.sameTickReviveBlocked.clear();
    this.playerReviveBlockedThisRound = false;
    this.lastRoundMvpUnitId = null;
    this.lastPickedCardUnitId = null;
    this.actionRefreshCount = 0;
    this.actionSpeedToggleCount = 0;
    this.actionScamHijackCount = 0;
    this.actionRedactionUseCount = 0;
    this.openingUnitPickCounts.clear();
    this.unitPickStats.clear();
    this.unitDamageStats.clear();
    this.recentDeathCauses = [];
    this.playerBoostedPowerMultiplierBps = 20000;
    this.playerBaseHp = BASE_MAX_HP;
    this.enemyBaseHp = BASE_MAX_HP;
    this.playerHearts = MAX_HEARTS;
    this.enemyHearts = MAX_HEARTS;
    this.playerProsperity = createInitialProsperityState();
    this.enemyProsperity = createInitialProsperityState();
    this.ownedSystemIds = scenario === 'BOSS_HIVE' ? ['S02'] : [];
    this.enemyOwnedSystemIds = [];
    this.systemStates.clear();
    if (scenario === 'BOSS_HIVE') {
      this.systemStates.set('S02', {
        systemId: 'S02',
        equippedRound: 1,
        triggersUsed: 0,
        lockedUntilRound: 0,
        weakenedByConflict: false,
      });
    }
    this.playerBoostedUnitIdThisRound = null;
    this.sleptUnitIdsThisRound.clear();
    this.pendingSleepUnitIdsNextRound.clear();
    this.enemyNextRoundDamageBonusBps = 0;
    this.currentS06Alignment = 'GOOD_HEAL';
    this.playerStolenBuffNextSpawn = null;
    this.lastNormalBannerTick = -999;
    this.systemLockUntilRound = 0;
    this.bannedUnitIds = [];
    this.hangedMvpUnitId = null;
    this.pendingSanctionForNextRound = 'NONE';
    this.speed2xRequested = false;
    this.settlement = null;
    this.playerEnergyRegenAcc = 0;
    this.enemyEnergyRegenAcc = 0;
    this.siegeNextWaveIndex = 0;
    this.siegeNextScamIndex = 0;
    this.triggeredEmergencyIndices.clear();
    this.resetTacticalRoundState();
    this.counterBannerText = null;
    this.counterBannerUntilTick = 0;
    this.counterBannerPriorityUntilTick = 0;
    this.bossChapterBannerUntilTick = 0;
    this.screenShakeUntilTick = 0;
    this.resetTacticalRoundState();
    this.scamController.clearAll();
    this.scamController.resetSequence();
    this.clearBattlefield(false);

    if (scenario === 'SIEGE_NIGHTMARE') {
      this.mode = 'COOP_RAID';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.enterPrepPhase();
      return;
    }

    if (scenario === 'PVP_STANDARD') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = ['B01', 'C02', 'D02'];
      this.enterDraftPhase();
      return;
    }

    if (scenario === 'PVP_ONLINE') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = [];
      this.enemyHandCards = [];
      this.startCombatPhase();
      return;
    }

    if (scenario === 'BOSS_LANDLADY') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = ['A01', 'A02', 'B01', 'D01'];
      this.enemyArmyRoster = ['B01', 'C02'];
      this.enterDraftPhase();
      this.spawnBoss('BOSS_LANDLADY');
      return;
    }

    if (scenario === 'BOSS_HIVE') {
      this.mode = 'COOP_RAID';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['E02', 'A05', 'B04'], 'hive-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_HIVE');
      return;
    }

    if (scenario === 'BOSS_BRANCH') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['B04', 'E06', 'A05'], 'branch-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_BRANCH');
      return;
    }

    if (scenario === 'BOSS_TYRANT') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['A06', 'C04', 'A01'], 'tyrant-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_TYRANT');
      return;
    }

    if (scenario === 'BOSS_LOOM') {
      this.mode = 'PVP_DUEL';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['D06', 'E06', 'B03'], 'loom-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_LOOM');
      return;
    }

    if (scenario === 'BOSS_PSEUDO_GOD') {
      this.mode = 'COOP_RAID';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['C03', 'E02', 'B03'], 'pseudo-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_PSEUDO_GOD');
      return;
    }

    if (scenario === 'BOSS_PARADOX_BOX') {
      this.mode = 'COOP_RAID';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['E01', 'E02', 'D06'], 'paradox-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_PARADOX_BOX');
      return;
    }

    if (scenario === 'BOSS_ABSOLUTE_NUM') {
      this.mode = 'COOP_RAID';
      this.playerArmyRoster = [];
      this.enemyArmyRoster = [];
      this.draftCards = this.buildGuaranteedCards(['E02', 'E01', 'D04'], 'absnum-init');
      this.startCombatPhase();
      this.spawnBoss('BOSS_ABSOLUTE_NUM');
      return;
    }

    // GOOSE_STRESS：200 鹅合体压测（先放 25 只鹅触发 10 合 1）
    this.mode = 'PVP_DUEL';
    this.playerArmyRoster = ['C03', 'C03', 'A05'];
    this.enemyArmyRoster = ['C03', 'C03', 'A02', 'C02'];
    this.startCombatPhase();
    this.ruleContext.spawnUnit({
      unitId: 'C03',
      faction: 'PLAYER',
      pos: { x: 4500, y: 11000 },
      count: 25,
    });
    this.ruleContext.spawnUnit({
      unitId: 'C03',
      faction: 'ENEMY',
      pos: { x: 4500, y: 5000 },
      count: 25,
    });
    mergeOverflowUnits(this.entities, this.unitConfigs, this.pool, this.currentTick, (merged) => {
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: merged.pos.x, y: merged.pos.y },
        entityId: merged.entityId,
        text: `合体 ×${merged.stackCount}`,
        durationTicks: 30,
      });
    });
  }

  /** 手动触发指定 UI 诈骗（供 Web 试玩控制台直观演示） */
  debugTriggerScam(
    type:
      | 'RUNAWAY_CARD'
      | 'HP_BAR_SWAP'
      | 'FAKE_AD_POPUP'
      | 'INK_BLACKOUT_CARD'
      | 'FAKE_SYSTEM_ANNOUNCEMENT'
      | 'UNILATERAL_SPEED_UP',
  ): void {
    if (type === 'HP_BAR_SWAP') {
      this.scamController.triggerHpBarSwap(this.currentTick);
      return;
    }
    if (type === 'FAKE_AD_POPUP') {
      this.scamController.triggerFakeAd(this.currentTick, this.rng);
      return;
    }
    if (type === 'FAKE_SYSTEM_ANNOUNCEMENT') {
      this.scamController.triggerFakeAnnouncement(this.currentTick, this.rng);
      return;
    }
    if (type === 'UNILATERAL_SPEED_UP') {
      this.scamController.triggerUnilateralSpeedUp(this.currentTick, 'ENEMY');
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 4200 },
        text: '⚡ 2x加速已生效（仅敌方！）',
        durationTicks: 36,
      });
      return;
    }
    if (type === 'INK_BLACKOUT_CARD' && this.draftCards.length > 0) {
      const target = this.rng.pick(this.draftCards);
      this.scamController.triggerBlackoutCard(this.currentTick, target.cardId);
      return;
    }
    if (type === 'RUNAWAY_CARD' && this.draftCards.length > 0) {
      const idx = this.draftCards.reduce(
        (best, card, i, arr) => (card.powerScore > arr[best].powerScore ? i : best),
        0,
      );
      const { updatedCard } = this.scamController.triggerRunawayCard(
        this.currentTick,
        this.draftCards[idx],
        this.rng,
      );
      this.draftCards[idx] = updatedCard;
    }
  }

  /** 处理 UI / 网络进入核心的唯一指令口 */
  dispatchCommand(cmd: PlayerCommand): void {
    // 优先交由 Boss 处理 UI 化身点击等交互
    if (this.activeBoss?.contract.onPlayerCommand) {
      const handled = this.activeBoss.contract.onPlayerCommand(
        this.activeBoss.state,
        cmd,
        this.ruleContext,
      );
      if (handled) return;
    }

    switch (cmd.type) {
      case 'SELECT_CARD': {
        if (this.phase !== 'DRAFT') return;
        const idx = this.draftCards.findIndex((card) => card.cardId === cmd.cardId);
        if (idx < 0) return;
        const card = this.draftCards[idx];
        const intercepted = this.scamController.interceptCardSelection(
          this.currentTick,
          card,
          this.rng,
        );
        this.draftCards[idx] = intercepted.updatedCard;
        if (intercepted.intercepted) {
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            text: '这张牌长腿跑了！',
            durationTicks: 20,
          });
          return;
        }
        this.applyDraftCard(card);
        this.startCombatPhase();
        break;
      }

      case 'DEPLOY_CARD': {
        if (this.phase === 'PREP') {
          this.startCombatPhase();
        }
        if (this.phase !== 'COMBAT') return;
        const idx = this.draftCards.findIndex((card) => card.cardId === cmd.cardId);
        if (idx < 0) return;
        const card = this.draftCards[idx];
        const intercepted = this.scamController.interceptCardSelection(
          this.currentTick,
          card,
          this.rng,
        );
        this.draftCards[idx] = intercepted.updatedCard;
        if (intercepted.intercepted) {
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            text: '这张牌长腿跑了！',
            durationTicks: 20,
          });
          return;
        }
        const baseCost = card.cost ?? DEFAULT_CARD_COST;
        const tax = this.playerOverheatStacks * DEPLOY_OVERHEAT_TAX_PER_STACK;
        const actualCost = baseCost + tax;
        if (this.playerDeployEnergy < actualCost) {
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y },
            text: tax > 0 ? `能量不足（含过热税 +${tax}）` : '部署能量不足！',
            durationTicks: 16,
          });
          return;
        }
        if (card.unitId && this.sleptUnitIdsThisRound.has(card.unitId)) {
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y },
            text: `${card.title} 透支休眠中，本回合无法出战！`,
            durationTicks: 24,
          });
          return;
        }
        this.playerDeployEnergy = Math.max(0, this.playerDeployEnergy - actualCost);
        this.playerOverheatStacks = Math.min(
          DEPLOY_OVERHEAT_MAX_STACKS,
          this.playerOverheatStacks + 1,
        );
        this.playerOverheatExpiresTick = this.currentTick + DEPLOY_OVERHEAT_DURATION_TICKS;
        this.deployCardImmediately('PLAYER', card, cmd.deployX, cmd.deployY);
        this.replaceSingleCardSlot('PLAYER', idx);
        break;
      }

      case 'REFRESH_DRAFT': {
        if (this.phase !== 'DRAFT' && this.phase !== 'COMBAT' && this.phase !== 'PREP') return;
        if (this.phase === 'COMBAT') {
          if (this.playerDeployEnergy < REFRESH_DRAFT_ENERGY_COST) return;
          this.playerDeployEnergy = Math.max(0, this.playerDeployEnergy - REFRESH_DRAFT_ENERGY_COST);
        }
        this.actionRefreshCount += 1;
        this.triggerEnemyOverloadRadarResponse();
        this.refreshDraftCards();
        break;
      }

      case 'START_COMBAT_NOW': {
        if (this.phase !== 'PREP') return;
        this.startCombatPhase();
        break;
      }

      case 'SWITCH_SCENARIO': {
        const aliasNormalized =
          cmd.scenario === 'BOSS_ABSOLUTE_ONE' ? 'BOSS_ABSOLUTE_NUM' : cmd.scenario;
        const next = aliasNormalized as PlayScenarioId;
        if (
          next === 'SIEGE_NIGHTMARE' ||
          next === 'PVP_STANDARD' ||
          next === 'BOSS_LANDLADY' ||
          next === 'BOSS_HIVE' ||
          next === 'BOSS_BRANCH' ||
          next === 'BOSS_TYRANT' ||
          next === 'BOSS_LOOM' ||
          next === 'BOSS_PSEUDO_GOD' ||
          next === 'BOSS_PARADOX_BOX' ||
          next === 'BOSS_ABSOLUTE_NUM' ||
          next === 'GOOSE_STRESS'
        ) {
          this.startScenario(next);
        }
        break;
      }

      case 'TOGGLE_SPEED': {
        this.actionSpeedToggleCount += 1;
        this.triggerEnemyOverloadRadarResponse();
        if (cmd.requested2x && this.playerProsperity.value >= 50) {
          // 顺境值高时触发单方面 2 倍速阴间诈骗（只给对面加速）
          this.scamController.triggerUnilateralSpeedUp(this.currentTick, 'ENEMY');
          this.speed2xRequested = false;
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 4200 },
            text: '⚡ 2x加速已生效（仅敌方！）',
            durationTicks: 36,
          });
        } else {
          this.speed2xRequested = cmd.requested2x;
        }
        break;
      }

      case 'DISMISS_FAKE_AD': {
        this.scamController.dismissFakeAd(cmd.scamId);
        break;
      }

      case 'HIJACK_SCAM': {
        this.handleHijackScam(cmd.scamId);
        break;
      }

      case 'USE_DESK_TOOL': {
        this.handleUseDeskTool(cmd.toolId);
        break;
      }

      case 'ROULETTE_ACTION': {
        this.handleRouletteAction(cmd.action);
        break;
      }

      case 'CRACK_DOME_WEAKPOINT': {
        this.handleCrackDomeWeakpoint(cmd.weakpointId);
        break;
      }

      case 'SELECT_SYSTEM': {
        if (this.phase !== 'ROUND_RESULT') return;
        if (this.equipSystem(cmd.systemId)) {
          this.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            text: `已装载残缺系统 ${cmd.systemId}`,
            durationTicks: 30,
          });
        }
        if (this.settlement) {
          this.settlement = { ...this.settlement, offeredSystemIds: [] };
        }
        break;
      }

      case 'START_NEXT_ROUND': {
        if (this.phase === 'MATCH_END') {
          this.startScenario(this.activeScenario);
          return;
        }
        if (this.phase !== 'ROUND_RESULT') return;
        this.round += 1;
        this.settlement = null;
        this.counterBannerText = null;
        this.counterBannerUntilTick = 0;
        this.counterBannerPriorityUntilTick = 0;
        this.bossChapterBannerUntilTick = 0;
        this.screenShakeUntilTick = 0;
        this.resetTacticalRoundState();
        this.resetRoundBaseState();
        this.scamController.clearAll();
        this.scamController.resetRoundCounter();
        this.clearBattlefield(false);
        if (this.activeScenario === 'SIEGE_NIGHTMARE') {
          this.enterPrepPhase();
        } else if (this.activeScenario === 'PVP_ONLINE') {
          this.draftCards = [];
          this.enemyHandCards = [];
          this.startCombatPhase();
        } else {
          this.enterDraftPhase();
          if (
            this.activeScenario === 'BOSS_LANDLADY' ||
            this.activeScenario === 'BOSS_BRANCH' ||
            this.activeScenario === 'BOSS_TYRANT' ||
            this.activeScenario === 'BOSS_LOOM' ||
            this.activeScenario === 'BOSS_HIVE' ||
            this.activeScenario === 'BOSS_PSEUDO_GOD' ||
            this.activeScenario === 'BOSS_PARADOX_BOX' ||
            this.activeScenario === 'BOSS_ABSOLUTE_NUM'
          ) {
            this.spawnBoss(this.activeScenario);
          }
        }
        break;
      }

      case 'CLICK_UI_AVATAR':
      case 'SEND_QUICK_PHRASE':
      case 'TOSS_SOUL_ANCHOR':
        break;
    }
  }

  /** 推进单一固定逻辑帧（20Hz，tick 单调递增绝不回退） */
  stepTick(): void {
    this.currentTick += 1;
    this.sameTickReviveBlocked.clear();

    // 1) 清理过期视觉提示、区域与诈骗事件
    this.pruneVisualCues();
    this.pruneZones();
    this.pruneSoulAnchors();
    this.scamController.pruneExpired(this.currentTick);
    this.roulette.tickUpdate(this.currentTick);

    if (this.currentTick >= this.counterBannerUntilTick) {
      this.counterBannerText = null;
    }

    if (this.activeBoss && this.activeBoss.state.cutinTicks > 0) {
      this.activeBoss.state.cutinTicks -= 1;
      if (this.activeBoss.state.cutinTicks <= 0) {
        this.activeBoss.state.cutinText = null;
        this.activeBoss.state.cutinSubtitle = null;
      }
    }

    if (this.phase === 'PREP') {
      if (this.currentTick >= this.prepDeadlineTick) {
        this.startCombatPhase();
      }
      return;
    }

    if (this.phase === 'DRAFT') {
      // 若记仇老板娘已提前破框入场，也在选牌期走其 tick
      if (this.activeBoss) {
        this.activeBoss.contract.onTick(this.activeBoss.state, this.ruleContext);
      }
      if (this.currentTick >= this.draftDeadlineTick) {
        if (this.draftCards.length > 0) {
          this.applyDraftCard(this.draftCards[0]);
        }
        this.startCombatPhase();
      }
      return;
    }

    if (this.phase !== 'COMBAT') {
      return;
    }

    // 2) 全整数确定性分频回能（+9/s，无浮点漂移）& 过热税衰减 & 借贷锁能倒计时
    if (this.ownedSystemIds.includes('S06') && this.currentTick % 100 === 0) {
      this.runSystemTrigger('S06', 'ON_TICK');
    }
    if (this.playerOverheatStacks > 0 && this.currentTick >= this.playerOverheatExpiresTick) {
      this.playerOverheatStacks -= 1;
      this.playerOverheatExpiresTick =
        this.playerOverheatStacks > 0 ? this.currentTick + DEPLOY_OVERHEAT_DURATION_TICKS : 0;
    }
    if (this.energyLockTicks > 0) {
      this.energyLockTicks -= 1;
    } else {
      const playerRegen = this.stepEnergyRegen(this.playerDeployEnergy, this.playerEnergyRegenAcc);
      this.playerDeployEnergy = playerRegen.energy;
      this.playerEnergyRegenAcc = playerRegen.acc;
    }
    if (this.enemyOverheatStacks > 0 && this.currentTick >= this.enemyOverheatExpiresTick) {
      this.enemyOverheatStacks -= 1;
      this.enemyOverheatExpiresTick =
        this.enemyOverheatStacks > 0 ? this.currentTick + DEPLOY_OVERHEAT_DURATION_TICKS : 0;
    }
    if (this.enemyEnergyLockTicks > 0) {
      this.enemyEnergyLockTicks -= 1;
    } else {
      const enemyRegen = this.stepEnergyRegen(this.enemyDeployEnergy, this.enemyEnergyRegenAcc);
      this.enemyDeployEnergy = enemyRegen.energy;
      this.enemyEnergyRegenAcc = enemyRegen.acc;
    }
    if (this.playerPulseFlashTicks > 0) this.playerPulseFlashTicks -= 1;
    if (this.enemyPulseFlashTicks > 0) this.enemyPulseFlashTicks -= 1;

    // 2b) 阴间围城按波次释放敌潮与主动 UI 诈骗；标准对推走敌方实时 AI 派兵；联机模式双方纯手动
    if (this.activeScenario === 'SIEGE_NIGHTMARE') {
      this.stepSiegeNightmareWaves();
    } else if (this.activeScenario !== 'PVP_ONLINE') {
      this.stepEnemyRealtimeDeploy();
    }

    // 2c) 应用实体级单方面 2 倍速标记（绝不修改全局 TICK_RATE）
    const activeSpeedScam = this.scamController
      .getActiveScams()
      .find(
        (scam): scam is Extract<UIScamEvent, { type: 'UNILATERAL_SPEED_UP' }> =>
          scam.type === 'UNILATERAL_SPEED_UP',
      );
    for (const entity of this.entities) {
      if (activeSpeedScam && entity.faction === activeSpeedScam.targetFaction) {
        entity.timeScaleBps = activeSpeedScam.speedMultiplierBps;
      } else {
        entity.timeScaleBps = BPS_BASE;
      }
    }

    // 3) 记仇挂顶 MVP 尸体酸墨水（每 3 秒滴一次扣基地血）
    if (this.hangedMvpUnitId !== null && (this.currentTick - this.combatStartTick) % (3 * TICK_RATE) === 0) {
      this.applyBaseDamage('PLAYER', 45);
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 2000 },
        text: '晴天娃娃滴酸墨水 -45',
        durationTicks: 24,
      });
    }

    // 4) 推进 Boss tick & 同步幕间穹顶弱点与破窗眩晕
    if (this.activeBoss) {
      this.activeBoss.contract.onTick(this.activeBoss.state, this.ruleContext);
      if (this.phase !== 'COMBAT') return;
      this.syncDomeWeakpointsAndStun();
    } else if (this.domeWeakpoints.length > 0) {
      this.domeWeakpoints = [];
      this.domeWeakpointsSpawnedForPhase = null;
    }

    // 5) 推进全部实体状态（清理过期状态、执行 behavior.onTick、检测 REVIVING→ALIVE 转移劫持）
    const snapshotList = this.entities.slice();
    for (const entity of snapshotList) {
      if (entity.lifecycle === 'DEAD' || entity.lifecycle === 'ERASED') continue;
      if (entity.layer !== 'BATTLEFIELD') continue;

      this.pruneEntityStatuses(entity);

      const wasReviving = entity.lifecycle === 'REVIVING';
      const behavior = this.behaviors.get(entity.unitId);
      behavior?.onTick?.(entity, this.ruleContext);

      // 兼容 B01 等在 onTick 自行将 lifecycle 由 REVIVING 切回 ALIVE 的行为
      if (wasReviving && entity.lifecycle === 'ALIVE') {
        this.handleReviveCompleted(entity);
      }

      if (entity.lifecycle !== 'ALIVE') continue;
      if (entity.tier === 'AVATAR') continue; // 边缘化身静止站桩

      this.stepEntityCombatAi(entity);
    }

    // 6) 轻量确定性分离推力（防单位叠成一团）& 超限视觉合体（10 合 1）
    this.applyUnitSeparation();
    mergeOverflowUnits(
      this.entities,
      this.unitConfigs,
      this.pool,
      this.currentTick,
      (merged) => {
        this.ruleContext.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: merged.pos.x, y: merged.pos.y },
          entityId: merged.entityId,
          text: `合体 ×${merged.stackCount}`,
          durationTicks: 24,
        });
      },
    );

    // 7) 捕获 3 秒环形快照
    this.temporalBuffer.capture(this.currentTick, this.entities);

    // 8) 判定胜负
    this.checkCombatEnd();
  }

  /** 导出单帧完整渲染快照（支持联机双方对称视角投影，默认 PLAYER 与既有行为完全一致） */
  getRenderSnapshot(viewerFaction: PlayableFaction = 'PLAYER'): RenderSnapshot {
    const entities: EntityRenderItem[] = this.entities
      .filter((entity) => entity.lifecycle === 'ALIVE' || entity.lifecycle === 'REVIVING')
      .map((entity) => {
        const hitUntil = this.entityHitFlashUntil.get(entity.entityId) ?? 0;
        const skillUntil = this.entitySkillFlashUntil.get(entity.entityId) ?? 0;
        const atkUntil = this.entityAttackAnimUntil.get(entity.entityId) ?? 0;
        const cfg = this.unitConfigs.get(entity.unitId);
        const bossInfo = this.activeBoss?.state.entityId === entity.entityId ? this.activeBoss : null;
        const bossCfg = bossInfo?.contract.config ?? null;
        return {
          entityId: entity.entityId,
          unitId: entity.unitId,
          spriteId: bossCfg?.spriteId ?? cfg?.spriteId ?? entity.unitId,
          faction: entity.faction,
          layer: entity.layer,
          lifecycle: entity.lifecycle,
          pos: { x: entity.pos.x, y: entity.pos.y },
          hp: entity.hp,
          maxHp: entity.maxHp,
          stackCount: entity.stackCount,
          isUncoordinated: this.ruleContext.hasStatus(entity, 'UNCOORDINATED'),
          isSoulAnchored: this.ruleContext.hasStatus(entity, 'SOUL_ANCHORED'),
          uiAnchorSlot: entity.uiAnchorSlot,
          isMoving: entity.isMoving,
          hitFlashTicks: Math.max(0, hitUntil - this.currentTick),
          skillFlashTicks: Math.max(0, skillUntil - this.currentTick),
          attackAnimTicks: Math.max(0, atkUntil - this.currentTick),
          facingDir: this.entityFacingDir.get(entity.entityId) ?? (entity.faction === 'PLAYER' ? 1 : -1),
          bossPhaseIndex: bossInfo?.state.currentPhaseIndex,
          bossStageState: bossInfo?.state.stageState,
          isAdBlinded: this.ruleContext.hasStatus(entity, 'AD_BLINDED'),
          isStunned: this.ruleContext.hasStatus(entity, 'STUNNED'),
        };
      });

    const playerAliveCount = entities.filter(
      (e) => e.faction === 'PLAYER' && e.layer === 'BATTLEFIELD',
    ).reduce((sum, e) => sum + e.stackCount, 0);
    const enemyAliveCount = entities.filter(
      (e) => (e.faction === 'ENEMY' || e.faction === 'BOSS') && e.layer === 'BATTLEFIELD',
    ).reduce((sum, e) => sum + e.stackCount, 0);

    const bossState = this.activeBoss?.state ?? null;
    const bossConfig = this.activeBoss?.contract.config ?? null;
    const warningRemain =
      bossState?.pendingRedlineTick !== null && bossState?.pendingRedlineTick !== undefined
        ? Math.max(0, bossState.pendingRedlineTick - this.currentTick)
        : 0;

    const displayedCountdown =
      this.phase === 'PREP'
        ? Math.max(0, Math.ceil((this.prepDeadlineTick - this.currentTick) / TICK_RATE))
        : this.phase === 'DRAFT'
          ? Math.max(0, Math.ceil((this.draftDeadlineTick - this.currentTick) / TICK_RATE))
          : 0;

    const waveBriefing: WaveBriefingView | null =
      this.phase === 'PREP' && this.activeScenario === 'SIEGE_NIGHTMARE'
        ? this.buildWaveBriefing(displayedCountdown)
        : null;

    const baseHud: HudViewModel = {
      phase: this.phase,
      round: this.round,
      tick: this.currentTick,
      player: {
        label: '我方温室',
        hp: this.playerBaseHp,
        maxHp: BASE_MAX_HP,
        unitCount: playerAliveCount,
        hearts: this.playerHearts,
        prosperity: this.playerProsperity,
        deployEnergy: this.playerDeployEnergy,
        deployEnergyMax: DEPLOY_ENERGY_MAX,
        emergencyPulseReady: this.playerEmergencyPulseReady,
        emergencyPulseFlashTicks: this.playerPulseFlashTicks,
      },
      enemy: {
        label: this.activeBoss ? this.activeBoss.contract.config.name : '敌方废案',
        hp: this.enemyBaseHp,
        maxHp: BASE_MAX_HP,
        unitCount: enemyAliveCount,
        hearts: this.enemyHearts,
        prosperity: this.enemyProsperity,
        deployEnergy: this.enemyDeployEnergy,
        deployEnergyMax: DEPLOY_ENERGY_MAX,
        emergencyPulseReady: this.enemyEmergencyPulseReady,
        emergencyPulseFlashTicks: this.enemyPulseFlashTicks,
      },
      isHpSwapped: false,
      speed2xActive: this.speed2xRequested,
      countdownDisplayedSec: displayedCountdown,
      draftCards:
        this.phase === 'PREP' || this.phase === 'DRAFT' || this.phase === 'COMBAT'
          ? this.draftCards
          : [],
      activeScams: [],
      ownedSystemIds: this.ownedSystemIds.slice(),
      bossName: bossConfig ? `${bossConfig.name} · ${bossConfig.subtitle}` : null,
      bossDisplayedHp: bossState ? bossState.phaseHp : 0,
      bossMaxHp: bossState ? bossState.phaseMaxHp : 0,
      bossId: bossState ? bossState.bossId : null,
      bossStageState: bossState ? bossState.stageState : null,
      bossPhaseIndex: bossState ? bossState.currentPhaseIndex : undefined,
      bossMaxPhases: bossState ? bossState.maxPhases : undefined,
      bossPhaseHp: bossState ? bossState.phaseHp : undefined,
      bossPhaseMaxHp: bossState ? bossState.phaseMaxHp : undefined,
      bossIntermissionTicksRemaining: bossState ? bossState.intermissionTicksRemaining : undefined,
      bossIntermissionMaxTicks: bossState ? bossState.intermissionMaxTicks : undefined,
      bossNextPhaseTitle: bossState ? bossState.nextPhaseTitle : null,
      bossCutinText: bossState && bossState.cutinTicks > 0 ? bossState.cutinText : null,
      bossCutinSubtitle: bossState && bossState.cutinTicks > 0 ? bossState.cutinSubtitle ?? null : null,
      bossCutinTicks: bossState ? bossState.cutinTicks : 0,
      deployOverheatStacks: this.playerOverheatStacks,
      deployOverheatTicks:
        this.playerOverheatStacks > 0
          ? Math.max(0, this.playerOverheatExpiresTick - this.currentTick)
          : 0,
      energyLockTicks: this.energyLockTicks,
      deskTools: this.buildDeskToolViews(),
      domeWeakpoints: this.domeWeakpoints.map((wp) => ({
        weakpointId: wp.weakpointId,
        pos: { x: wp.pos.x, y: wp.pos.y },
        hp: wp.hp,
        maxHp: wp.maxHp,
        cracked: wp.cracked,
      })),
      hitStopVisualTicks: Math.max(0, this.hitStopVisualUntilTick - this.currentTick),
      hpSwapNotarizeAvailable:
        !this.hpSwapNotarizedThisRound && this.scamController.hasActive('HP_BAR_SWAP'),
      hpSwapScamId:
        this.scamController
          .getActiveScams()
          .find((scam) => scam.type === 'HP_BAR_SWAP')?.scamId ?? null,
      redactionSlashTicks: Math.max(0, this.redactionSlashUntilTick - this.currentTick),
      roulette: this.roulette.getViewModel(this.currentTick),
      vignetteFlashTicks: Math.max(0, this.vignetteFlashUntilTick - this.currentTick),
      vignetteFlashColor:
        this.currentTick < this.vignetteFlashUntilTick ? this.vignetteFlashColor : null,
      bossChapterBanner:
        this.currentTick < this.bossChapterBannerUntilTick
          ? bossState?.chapterBannerText ?? null
          : null,
      redlineWarningText: warningRemain > 0 ? bossState?.pendingRedlineReason ?? null : null,
      redlineWarningRemainingTicks: warningRemain,
      realTimeDeployEnabled: true,
      refreshEnergyCost: REFRESH_DRAFT_ENERGY_COST,
      systemSlotEvaluations: this.getSystemSlotEvaluations(),
      bossMechanicHint: bossConfig ? bossConfig.counterSummary : null,
      activeScenarioId: this.activeScenario,
      waveBriefing,
      counterBannerText: this.counterBannerText,
      screenShakeTicks: Math.max(0, this.screenShakeUntilTick - this.currentTick),
    };

    const baseSnapshot: RenderSnapshot = {
      tick: this.currentTick,
      entities,
      zones: this.zones.filter((zone) => isZoneActive(zone, this.currentTick)),
      visualCues: this.visualCues.slice(),
      hud: this.scamController.applyToHudViewModel(baseHud),
      settlement: this.settlement,
      paradoxRooms: bossState?.paradoxRooms ? bossState.paradoxRooms.slice() : undefined,
      powerPylons: bossState?.powerPylons ? bossState.powerPylons.slice() : undefined,
    };

    if (viewerFaction === 'PLAYER') {
      return baseSnapshot;
    }

    const flipFaction = (f: Faction): Faction =>
      f === 'PLAYER' ? 'ENEMY' : f === 'ENEMY' ? 'PLAYER' : f;
    const mirrorY = (y: number): number => MIRROR_SUM_Y - y;

    const mirroredEntities: EntityRenderItem[] = baseSnapshot.entities.map((entity) => ({
      ...entity,
      faction: flipFaction(entity.faction),
      pos: { x: entity.pos.x, y: mirrorY(entity.pos.y) },
    }));
    const mirroredZones: ZoneState[] = baseSnapshot.zones.map((zone) => ({
      ...zone,
      faction: flipFaction(zone.faction),
      center: { x: zone.center.x, y: mirrorY(zone.center.y) },
    }));
    const mirroredCues: VisualCueEvent[] = baseSnapshot.visualCues.map((cue) => ({
      ...cue,
      type:
        cue.type === 'PLAYER_DROP'
          ? 'ENEMY_RIFT'
          : cue.type === 'ENEMY_RIFT'
            ? 'PLAYER_DROP'
            : cue.type,
      pos: cue.pos ? { x: cue.pos.x, y: mirrorY(cue.pos.y) } : undefined,
    }));

    const enemyDeskTools: DeskToolView[] = [
      {
        toolId: 'REDACTION',
        label: '红笔划掉',
        usesRemaining: this.enemyRedactionUsesRemaining,
        cooldownTicks: 0,
        activeTicks: Math.max(0, this.enemyRedactionActiveUntilTick - this.currentTick),
      },
      {
        toolId: 'OVERDRAFT',
        label: '透支+45',
        usesRemaining: this.enemyOverdraftUsesRemaining,
        cooldownTicks: 0,
        activeTicks: this.enemyEnergyLockTicks,
      },
    ];

    const mirroredSettlement: RoundSettlementView | null = baseSnapshot.settlement
      ? {
          ...baseSnapshot.settlement,
          didWin: !baseSnapshot.settlement.didWin,
          playerHearts: baseSnapshot.settlement.enemyHearts,
          enemyHearts: baseSnapshot.settlement.playerHearts,
        }
      : null;

    return {
      ...baseSnapshot,
      entities: mirroredEntities,
      zones: mirroredZones,
      visualCues: mirroredCues,
      hud: {
        ...baseSnapshot.hud,
        player: { ...baseSnapshot.hud.enemy, label: '我方温室' },
        enemy: { ...baseSnapshot.hud.player, label: '对手温室' },
        draftCards: this.enemyHandCards.slice(),
        deployOverheatStacks: this.enemyOverheatStacks,
        deployOverheatTicks:
          this.enemyOverheatStacks > 0
            ? Math.max(0, this.enemyOverheatExpiresTick - this.currentTick)
            : 0,
        energyLockTicks: this.enemyEnergyLockTicks,
        deskTools: enemyDeskTools,
        roulette: this.enemyRoulette.getViewModel(this.currentTick),
        activeScams: this.activeScenario === 'PVP_ONLINE' ? [] : baseSnapshot.hud.activeScams,
        hpSwapNotarizeAvailable: false,
        hpSwapScamId: null,
      },
      settlement: mirroredSettlement,
    };
  }

  private getCurrentSiegeWave(): SiegeWaveDef {
    const idx = Math.max(0, Math.min(SIEGE_WAVES.length - 1, this.round - 1));
    return SIEGE_WAVES[idx];
  }

  private buildWaveBriefing(countdownSec: number): WaveBriefingView {
    const wave = this.getCurrentSiegeWave();
    return {
      title: wave.title,
      subtitle: wave.subtitle,
      counterHint: wave.counterHint,
      entries: wave.previewEntries,
      countdownSec,
    };
  }

  private resetRoundBaseState(): void {
    this.playerBaseHp = BASE_MAX_HP;
    this.enemyBaseHp = BASE_MAX_HP;
    this.playerEmergencyPulseReady = true;
    this.enemyEmergencyPulseReady = true;
    this.playerPulseFlashTicks = 0;
    this.enemyPulseFlashTicks = 0;
  }

  private enterPrepPhase(): void {
    this.phase = 'PREP';
    this.scamController.resetRoundCounter();
    this.scamController.removeByType('UI_HIDDEN_AVATAR');
    this.scamController.removeByType('FAKE_EMPTY_BOSS_HP');
    this.resetRoundBaseState();
    this.playerDeployEnergy = DEPLOY_ENERGY_INITIAL;
    this.enemyDeployEnergy = DEPLOY_ENERGY_INITIAL;
    this.playerEnergyRegenAcc = 0;
    this.enemyEnergyRegenAcc = 0;
    this.siegeNextWaveIndex = 0;
    this.siegeNextScamIndex = 0;
    this.triggeredEmergencyIndices.clear();
    this.resetTacticalRoundState();
    this.prepDeadlineTick = this.currentTick + PREP_DURATION_TICKS;
    this.prepareGuaranteedCounterHand();
  }

  private stepEnergyRegen(
    currentEnergy: number,
    accumulator: number,
  ): { energy: number; acc: number } {
    if (currentEnergy >= DEPLOY_ENERGY_MAX) {
      return { energy: DEPLOY_ENERGY_MAX, acc: 0 };
    }
    let nextAcc = accumulator + DEPLOY_ENERGY_REGEN_NUMERATOR;
    let nextEnergy = currentEnergy;
    while (nextAcc >= DEPLOY_ENERGY_REGEN_DENOMINATOR) {
      nextAcc -= DEPLOY_ENERGY_REGEN_DENOMINATOR;
      nextEnergy = Math.min(DEPLOY_ENERGY_MAX, nextEnergy + 1);
      if (nextEnergy >= DEPLOY_ENERGY_MAX) {
        nextAcc = 0;
        break;
      }
    }
    return { energy: nextEnergy, acc: nextAcc };
  }

  private prepareGuaranteedCounterHand(): void {
    const wave = this.getCurrentSiegeWave();
    const counters = wave.guaranteedCounters;
    const cards: CardOption[] = [];
    for (let i = 0; i < 3; i += 1) {
      const unitId = counters[i % counters.length];
      const cfg = this.unitConfigs.get(unitId);
      if (!cfg) continue;
      const seq = this.nextCardReplaceSeq;
      this.nextCardReplaceSeq += 1;
      cards.push({
        cardId: `siege-r${this.round}-n${seq}-${unitId}`,
        actionType: 'SPAWN',
        unitId: cfg.id,
        systemId: null,
        title: cfg.name,
        subtitle: cfg.role,
        spawnCount: Math.max(1, cfg.baseSpawnCount),
        powerScore: cfg.powerScore,
        isBlackedOut: false,
        dodgeRemaining: 0,
        cost: cfg.deployCost ?? DEFAULT_CARD_COST,
        spriteId: cfg.spriteId ?? cfg.id,
      });
    }
    this.draftCards = cards;
  }

  private stepSiegeNightmareWaves(): void {
    const wave = this.getCurrentSiegeWave();
    const elapsed = this.currentTick - this.combatStartTick;

    while (
      this.siegeNextWaveIndex < wave.subWaves.length &&
      elapsed >= wave.subWaves[this.siegeNextWaveIndex].delayTicks
    ) {
      const sub = wave.subWaves[this.siegeNextWaveIndex];
      this.siegeNextWaveIndex += 1;

      if (sub.announceText) {
        this.ruleContext.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: ENEMY_SPAWN.x, y: ENEMY_SPAWN.y + 400 },
          text: sub.announceText,
          durationTicks: 34,
        });
      }

      for (const group of sub.spawns) {
        this.spawnSiegeEnemyGroup(group.unitId, group.count);
      }

      if (sub.bossId && !this.activeBoss) {
        this.spawnBoss(sub.bossId);
        const bossState = this.getActiveBossState();
        const bossEntity = bossState ? this.getEntity(bossState.entityId) : null;
        if (bossEntity) {
          this.ruleContext.emitVisualCue({
            type: 'ENEMY_RIFT',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
            entityId: bossEntity.entityId,
            durationTicks: 28,
          });
        }
      }
    }

    // 动态高压应急增援：当玩家单位堆叠过快 / 压线过深 / 敌基地掉血过快时触发确定性反扑
    const alivePlayerUnits = this.entities.filter(
      (e) =>
        e.layer === 'BATTLEFIELD' &&
        e.faction === 'PLAYER' &&
        (e.lifecycle === 'ALIVE' || e.lifecycle === 'REVIVING'),
    );
    const playerCount = alivePlayerUnits.reduce((sum, u) => sum + u.stackCount, 0);
    const playerPushY = alivePlayerUnits.reduce(
      (minY, u) => (u.pos.y < minY ? u.pos.y : minY),
      LOGICAL_HEIGHT,
    );

    for (let i = 0; i < wave.emergencyReinforcements.length; i += 1) {
      if (this.triggeredEmergencyIndices.has(i)) continue;
      const reinf = wave.emergencyReinforcements[i];
      if (elapsed < reinf.minElapsedTicks) continue;
      const triggeredByUnits =
        reinf.minPlayerUnits !== undefined && playerCount >= reinf.minPlayerUnits;
      const triggeredByBase =
        reinf.maxEnemyBaseHp !== undefined && this.enemyBaseHp <= reinf.maxEnemyBaseHp;
      const triggeredByPush =
        reinf.maxPlayerPushY !== undefined && playerPushY <= reinf.maxPlayerPushY;
      if (!triggeredByUnits && !triggeredByBase && !triggeredByPush) continue;

      this.triggeredEmergencyIndices.add(i);
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: ENEMY_SPAWN.x, y: ENEMY_SPAWN.y + 420 },
        text: reinf.announceText,
        durationTicks: 38,
      });
      for (const group of reinf.spawns) {
        this.spawnSiegeEnemyGroup(group.unitId, group.count);
      }
    }

    while (
      this.siegeNextScamIndex < wave.scams.length &&
      elapsed >= wave.scams[this.siegeNextScamIndex].delayTicks
    ) {
      const scamDef = wave.scams[this.siegeNextScamIndex];
      this.siegeNextScamIndex += 1;
      this.debugTriggerScam(scamDef.scam);
    }
  }

  private spawnSiegeEnemyGroup(unitId: UnitId, rawCount: number): void {
    const spawnCount = Math.max(1, rawCount);
    for (let i = 0; i < spawnCount; i += 1) {
      const jitterX = this.rng.nextInt(-2200, 2200);
      const jitterY = this.rng.nextInt(-200, 380);
      const spawnPos: Vec2Int = {
        x: clampInt(ENEMY_SPAWN.x + jitterX, 600, LOGICAL_WIDTH - 600),
        y: clampInt(ENEMY_SPAWN.y + 380 + jitterY, 2700, 6200),
      };
      const created = this.ruleContext.spawnUnit({
        unitId,
        faction: 'ENEMY',
        pos: spawnPos,
        count: 1,
      });
      for (const unit of created) {
        const isGateCamper = unit.unitId === 'D02';
        this.ruleContext.emitVisualCue({
          type: 'ENEMY_RIFT',
          pos: { x: unit.pos.x, y: unit.pos.y },
          entityId: unit.entityId,
          text: isGateCamper ? '⚠ 敌军空降堵门' : undefined,
          durationTicks: isGateCamper ? 34 : 20,
        });
      }
    }
  }

  private enterDraftPhase(): void {
    this.phase = 'DRAFT';
    this.scamController.resetRoundCounter();
    this.scamController.removeByType('UI_HIDDEN_AVATAR');
    this.scamController.removeByType('FAKE_EMPTY_BOSS_HP');
    this.resetRoundBaseState();
    this.draftDeadlineTick = this.currentTick + DRAFT_DURATION_TICKS;
    this.runSystemsForPhase('PRE_DRAFT');
    this.refreshDraftCards();

    // 顺境值较高时自动概率触发长腿逃跑牌或墨水涂黑（纯粹基于 rng）
    if (this.playerProsperity.value >= 40 && this.draftCards.length > 0 && this.rng.chanceBps(6500)) {
      const idx = this.draftCards.reduce(
        (best, card, i, arr) => (card.powerScore > arr[best].powerScore ? i : best),
        0,
      );
      const { updatedCard } = this.scamController.triggerRunawayCard(
        this.currentTick,
        this.draftCards[idx],
        this.rng,
      );
      this.draftCards[idx] = updatedCard;
    }
    if (this.round >= 2 && this.draftCards.length > 1 && this.rng.chanceBps(4500)) {
      const target = this.rng.pick(this.draftCards);
      this.scamController.triggerBlackoutCard(this.currentTick, target.cardId);
    }
  }

  private refreshDraftCards(): void {
    const boardCounts: Record<UnitId, number> = {};
    for (const id of this.playerArmyRoster) {
      boardCounts[id] = (boardCounts[id] ?? 0) + 1;
    }
    this.draftCards = generateDraftOptions({
      round: this.round,
      mode: this.mode,
      deckUnitIds: this.deckUnitIds,
      unitConfigs: this.unitConfigs,
      currentBoardCounts: boardCounts,
      heartsRemaining: this.playerHearts,
      ownedSystemIds: this.ownedSystemIds,
      bannedUnitIds: this.bannedUnitIds,
      prosperityValue: this.playerProsperity.value,
      rng: this.rng,
    }).slice();
  }

  private applyDraftCard(card: CardOption): void {
    if (card.actionType === 'DRAW_SYSTEM' && card.systemId) {
      if (this.ownedSystemIds.length < MAX_SYSTEM_SLOTS && !this.ownedSystemIds.includes(card.systemId)) {
        this.ownedSystemIds.push(card.systemId);
      }
      return;
    }
    if (!card.unitId) return;
    this.lastPickedCardUnitId = card.unitId;
    this.unitPickStats.set(card.unitId, (this.unitPickStats.get(card.unitId) ?? 0) + 1);
    const copies = Math.max(1, card.spawnCount);
    for (let i = 0; i < copies; i += 1) {
      this.playerArmyRoster.push(card.unitId);
    }
  }

  private startCombatPhase(): void {
    const preserveBoss = this.activeBoss;
    this.clearBattlefield(preserveBoss !== null);
    this.phase = 'COMBAT';
    this.combatStartTick = this.currentTick;
    this.unitDamageStats.clear();
    this.resetRoundBaseState();
    this.playerDeployEnergy = DEPLOY_ENERGY_INITIAL;
    this.enemyDeployEnergy = DEPLOY_ENERGY_INITIAL;
    this.playerEnergyRegenAcc = 0;
    this.enemyEnergyRegenAcc = 0;
    this.playerReviveBlockedThisRound = false;
    this.playerBoostedUnitIdThisRound = null;
    this.sleptUnitIdsThisRound = new Set(this.pendingSleepUnitIdsNextRound);
    this.pendingSleepUnitIdsNextRound.clear();
    this.playerStolenBuffNextSpawn = null;
    this.siegeNextWaveIndex = 0;
    this.siegeNextScamIndex = 0;
    this.triggeredEmergencyIndices.clear();
    this.resetTacticalRoundState();
    // BOSS_HIVE 第 1 回合开局保持 0 预刷我方单位（S02 仅作 P2 免疫校验与后续回合生效）
    if (!(this.activeScenario === 'BOSS_HIVE' && this.currentTick === 0)) {
      this.runSystemsForPhase('PRE_COMBAT');
    }
    if (this.draftCards.length === 0) {
      if (this.activeScenario === 'SIEGE_NIGHTMARE') {
        this.prepareGuaranteedCounterHand();
      } else {
        this.refreshDraftCards();
      }
    }
    this.enemyHandCards = this.generateCardsForFaction('ENEMY');
    this.enemyNextDeployTick = this.currentTick + 20;

    // 应用顺境制裁
    const pending = this.pendingSanctionForNextRound;
    this.pendingSanctionForNextRound = 'NONE';
    if (pending === 'SYSTEM_TAKEOVER_GEESE' && this.playerArmyRoster.length > 0) {
      // 将最贵的大哥替换为 3 只薛定谔的鹅
      let maxIdx = 0;
      let maxScore = -1;
      for (let i = 0; i < this.playerArmyRoster.length; i += 1) {
        const score = this.unitConfigs.get(this.playerArmyRoster[i])?.powerScore ?? 0;
        if (score > maxScore) {
          maxScore = score;
          maxIdx = i;
        }
      }
      this.playerArmyRoster.splice(maxIdx, 1, 'C03', 'C03', 'C03');
      this.scamController.triggerFakeAnnouncement(
        this.currentTick,
        this.rng,
        '【系统接管】看你太顺，帮你把大哥换成了 3 只薛定谔的鹅。',
      );
    } else if (pending === 'DROP_GATE_BOSS') {
      this.enemyArmyRoster.push('D02');
      this.scamController.triggerFakeAnnouncement(
        this.currentTick,
        this.rng,
        '【顺境制裁】中立堵门怪已空降你的出生点！',
      );
    } else if (pending === 'HANG_MVP_CORPSE') {
      this.hangedMvpUnitId = this.lastRoundMvpUnitId ?? this.playerArmyRoster[0] ?? null;
    }

    // 开局移除静默预刷我方小兵：我方场上 0 兵，100% 由玩家手持 60/100 初始能量亲手空投！
    if (this.activeScenario === 'SIEGE_NIGHTMARE') {
      // 阴间围城：开战瞬间立刻放出第 1 小波，压迫感拉满
      this.stepSiegeNightmareWaves();
    } else if (
      this.activeScenario !== 'PVP_ONLINE' &&
      (this.mode === 'PVP_DUEL' || this.activeScenario === 'BOSS_LANDLADY')
    ) {
      const eList = this.enemyArmyRoster.slice(0, 4);
      eList.forEach((unitId, index) => {
        const col = index % 4;
        const created = this.ruleContext.spawnUnit({
          unitId,
          faction: 'ENEMY',
          pos: {
            x: 2100 + col * 1600 + this.rng.nextInt(-180, 180),
            y: ENEMY_SPAWN.y + 500 + (index % 2) * 350,
          },
          count: 1,
        });
        for (const unit of created) {
          const isGateCamper = unit.unitId === 'D02';
          this.ruleContext.emitVisualCue({
            type: 'ENEMY_RIFT',
            pos: { x: unit.pos.x, y: unit.pos.y },
            entityId: unit.entityId,
            text: isGateCamper ? '⚠ 敌军空降堵门' : undefined,
            durationTicks: isGateCamper ? 34 : 20,
          });
        }
      });
    }

    // 第 3 回合自动降临【记仇老板娘】增加阴间节奏
    if (this.activeScenario === 'PVP_STANDARD' && this.round === 3 && !this.activeBoss) {
      this.spawnBoss('BOSS_LANDLADY');
    }

    // 初始捕获 1 帧快照
    this.temporalBuffer.capture(this.currentTick, this.entities);
  }

  private spawnBoss(bossId: BossId): void {
    const contract = this.bossContracts.get(bossId);
    if (!contract) return;
    const cfg = contract.config;
    const bossEntity = this.pool.acquire({
      entityId: this.nextEntityId,
      unitId: bossId,
      faction: 'BOSS',
      originalFaction: 'BOSS',
      tier: 'BOSS',
      layer: 'BATTLEFIELD',
      lifecycle: 'ALIVE',
      pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 4200 },
      vel: { x: 0, y: 0 },
      isMoving: false,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      shield: 0,
      attack: cfg.attack,
      attackRange: cfg.attackRange,
      attackIntervalTicks: cfg.attackIntervalTicks,
      moveSpeed: cfg.moveSpeed,
      collisionRadius: cfg.collisionRadius,
      powerScore: 2500,
      stackCount: 1,
      timeScaleBps: BPS_BASE,
      nextAttackTick: this.currentTick + cfg.attackIntervalTicks,
      spawnTick: this.currentTick,
      reviveCount: 0,
      reviveCompleteTick: null,
      rewindImmuneUntilTick: 0,
      possessedCount: 0,
      targetEntityId: null,
      statuses: [],
      customCounters: {},
      uiAnchorSlot: null,
    });
    this.nextEntityId += 1;
    this.entities.push(bossEntity);

    const state: BossRuntimeState = {
      bossId,
      entityId: bossEntity.entityId,
      phase: 'P1',
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      isUncoordinated: cfg.startsUncoordinated,
      coordinateProgressBps: 0,
      reformDeadlineTick: null,
      fakeEmptyHpActive: false,
      bannedUnitIds: [],
      immuneSystemIds: [],
      soulAnchors: [],
      avatars: [],
      chapterBannerText: null,
      pendingRedlineTick: null,
      pendingRedlineReason: null,
      stageState: 'ENGAGED',
      currentPhaseIndex: 1,
      maxPhases: Math.max(1, cfg.phases.length),
      phaseHp: cfg.maxHp,
      phaseMaxHp: cfg.maxHp,
      intermissionTicksRemaining: 0,
      intermissionMaxTicks: 160,
      nextPhaseTitle: '',
      cutinText: null,
      cutinSubtitle: null,
      cutinTicks: 0,
    };

    this.activeBoss = { contract, state };
    contract.onEnter(state, this.narrativeLog, this.ruleContext);
    // 同步阶段初始独立血量到实体本身（防止三阶段总血量误赋给 P1）
    if (state.phaseMaxHp > 0) {
      bossEntity.maxHp = state.phaseMaxHp;
      bossEntity.hp = state.phaseHp;
    }
  }

  private grantPlayerEnergy(amount: number): void {
    const clean = Math.max(0, Math.floor(amount));
    if (clean <= 0) return;
    this.playerDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.playerDeployEnergy + clean);
    this.ruleContext.emitVisualCue({
      type: 'TEXT_POP',
      pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y - 300 },
      text: `⚡ 返还 +${clean} 部署能量！`,
      durationTicks: 34,
    });
  }

  private stepEntityCombatAi(self: UnitRuntimeState): void {
    // Boss 撤退 / 幕间 / 返场期间离场，不移动也不攻击
    if (
      self.tier === 'BOSS' &&
      this.activeBoss?.state.entityId === self.entityId &&
      this.activeBoss.state.stageState !== 'ENGAGED'
    ) {
      self.isMoving = false;
      self.vel.x = 0;
      self.vel.y = 0;
      return;
    }

    // 广告致盲 / 破窗眩晕：原地停滞不移动不攻击
    if (
      this.ruleContext.hasStatus(self, 'AD_BLINDED') ||
      this.ruleContext.hasStatus(self, 'STUNNED')
    ) {
      self.isMoving = false;
      self.vel.x = 0;
      self.vel.y = 0;
      return;
    }

    const behavior = this.behaviors.get(self.unitId);
    const enemies = this.entities.filter(
      (other) =>
        other.entityId !== self.entityId &&
        other.layer === 'BATTLEFIELD' &&
        other.lifecycle === 'ALIVE' &&
        other.tier !== 'AVATAR' &&
        !this.areAllies(self, other) &&
        !(self.unitId !== 'D04' && this.ruleContext.hasStatus(other, 'DISGUISED')) &&
        !(
          other.tier === 'BOSS' &&
          this.activeBoss?.state.entityId === other.entityId &&
          this.activeBoss.state.stageState !== 'ENGAGED'
        ),
    );

    // 无可攻击单位：推进至敌方基地或直接攻城
    let target: UnitRuntimeState | null = null;
    if (behavior?.selectTarget) {
      target = behavior.selectTarget(self, enemies, this.ruleContext);
    } else {
      target = this.pickNearestTarget(self, enemies);
    }

    // 针对 E02 / 普通远程在打 Boss 时也允许锁定边缘化身
    if (!target && self.faction === 'PLAYER') {
      const avatars = this.entities.filter(
        (other) =>
          other.layer === 'BATTLEFIELD' &&
          other.lifecycle === 'ALIVE' &&
          other.tier === 'AVATAR',
      );
      if (avatars.length > 0) {
        target = this.pickNearestTarget(self, avatars);
      }
    }

    if (!target) {
      // 无目标时向敌方基地推进并按独立 baseDamage 攻城
      if (self.tier !== 'BOSS' && self.attack > 0 && self.moveSpeed > 0) {
        const goal = self.faction === 'PLAYER' ? ENEMY_BASE_POS : PLAYER_BASE_POS;
        const dist = intDistance(self.pos, goal);
        if (dist <= Math.max(self.attackRange, 720)) {
          self.isMoving = false;
          self.vel.x = 0;
          self.vel.y = 0;
          if (this.currentTick >= self.nextAttackTick) {
            const cfg = this.unitConfigs.get(self.unitId);
            const perUnitBaseDmg =
              cfg?.baseDamage ?? Math.min(120, Math.max(25, Math.floor(self.attack / 2)));
            const baseDmg = Math.min(180, Math.max(1, perUnitBaseDmg * Math.min(3, self.stackCount)));
            const targetFaction: PlayableFaction = self.faction === 'PLAYER' ? 'ENEMY' : 'PLAYER';
            this.applyBaseDamage(targetFaction, baseDmg);
            this.recordUnitDamage(self.unitId, baseDmg);
            this.entityAttackAnimUntil.set(self.entityId, this.currentTick + 8);
            this.nextAttackSchedule(self);
          }
        } else {
          this.moveTowards(self, goal);
        }
      } else {
        self.isMoving = false;
        self.vel.x = 0;
        self.vel.y = 0;
      }
      return;
    }

    self.targetEntityId = target.entityId;
    const dist = intDistance(self.pos, target.pos);
    const effectiveRange = self.attackRange + target.collisionRadius;

    if (dist <= effectiveRange) {
      self.isMoving = false;
      self.vel.x = 0;
      self.vel.y = 0;
      if (this.currentTick >= self.nextAttackTick && self.attack > 0) {
        const shouldDefaultAttack = behavior?.onBeforeAttack
          ? behavior.onBeforeAttack(self, target, this.ruleContext)
          : true;
        if (shouldDefaultAttack) {
          this.ruleContext.dispatchDamage(self.entityId, target.entityId, self.attack, ['DIRECT'], 0);
        }
        this.entityAttackAnimUntil.set(self.entityId, this.currentTick + 8);
        this.nextAttackSchedule(self);
      }
    } else if (self.moveSpeed > 0) {
      this.moveTowards(self, target.pos);
    } else {
      self.isMoving = false;
    }
  }

  private moveTowards(self: UnitRuntimeState, targetPos: Vec2Int): void {
    const dx = targetPos.x - self.pos.x;
    const dy = targetPos.y - self.pos.y;
    const dist = Math.floor(Math.sqrt(dx * dx + dy * dy));
    if (dist <= 0) {
      self.isMoving = false;
      self.vel.x = 0;
      self.vel.y = 0;
      return;
    }

    let speedBps = self.timeScaleBps;
    if (this.ruleContext.hasStatus(self, 'SLOWED')) {
      speedBps = Math.floor((speedBps * 7000) / BPS_BASE);
    }
    if (this.ruleContext.hasStatus(self, 'BUFF_HASTE')) {
      speedBps = Math.floor((speedBps * 13000) / BPS_BASE);
    }
    const step = Math.max(10, Math.floor((self.moveSpeed * speedBps) / BPS_BASE));
    const moveLen = Math.min(dist, step);
    const vx = Math.floor((dx * moveLen) / dist);
    const vy = Math.floor((dy * moveLen) / dist);

    self.pos.x = clampInt(self.pos.x + vx, 360, LOGICAL_WIDTH - 360);
    self.pos.y = clampInt(self.pos.y + vy, 2300, 10800);
    self.vel.x = vx;
    self.vel.y = vy;
    self.isMoving = vx !== 0 || vy !== 0;
    if (vx < 0) this.entityFacingDir.set(self.entityId, -1);
    else if (vx > 0) this.entityFacingDir.set(self.entityId, 1);
  }

  private nextAttackSchedule(self: UnitRuntimeState): void {
    let rateBps = self.timeScaleBps;
    if (this.ruleContext.hasStatus(self, 'BUFF_HASTE')) {
      rateBps = Math.floor((rateBps * 13000) / BPS_BASE);
    }
    const interval = Math.max(4, Math.floor((self.attackIntervalTicks * BPS_BASE) / Math.max(2500, rateBps)));
    self.nextAttackTick = this.currentTick + interval;
  }

  private areAllies(a: UnitRuntimeState, b: UnitRuntimeState): boolean {
    // 失控墨水区预留：IFF_DISABLED 状态导致无差别互殴
    if (this.ruleContext.hasStatus(a, 'IFF_DISABLED') || this.ruleContext.hasStatus(b, 'IFF_DISABLED')) {
      return false;
    }
    if (a.faction === 'BOSS' || b.faction === 'BOSS') {
      return a.faction === b.faction || (a.faction === 'BOSS' && b.faction === 'ENEMY') || (a.faction === 'ENEMY' && b.faction === 'BOSS');
    }
    return a.faction === b.faction;
  }

  private pickNearestTarget(
    self: UnitRuntimeState,
    candidates: readonly UnitRuntimeState[],
  ): UnitRuntimeState | null {
    // 夺舍史莱姆高战力嘲讽：非 Boss 高战力敌军优先攻击 2600 范围内的敌对 C04
    if (self.tier !== 'BOSS' && self.powerScore >= C04_TAUNT_MIN_POWER) {
      const tauntRadiusSq = C04_TAUNT_RADIUS * C04_TAUNT_RADIUS;
      let bestSlime: UnitRuntimeState | null = null;
      let bestSlimeDist = Number.MAX_SAFE_INTEGER;
      for (const candidate of candidates) {
        if (candidate.unitId !== 'C04' || candidate.lifecycle !== 'ALIVE') continue;
        const dist = intDistSq(self.pos, candidate.pos);
        if (dist > tauntRadiusSq) continue;
        if (
          dist < bestSlimeDist ||
          (dist === bestSlimeDist && bestSlime !== null && candidate.entityId < bestSlime.entityId)
        ) {
          bestSlime = candidate;
          bestSlimeDist = dist;
        }
      }
      if (bestSlime) return bestSlime;
    }

    let best: UnitRuntimeState | null = null;
    let bestDist = Number.MAX_SAFE_INTEGER;
    for (const candidate of candidates) {
      const dist = intDistSq(self.pos, candidate.pos);
      if (dist < bestDist || (dist === bestDist && best !== null && candidate.entityId < best.entityId)) {
        best = candidate;
        bestDist = dist;
      }
    }
    return best;
  }

  private handleReviveCompleted(entity: UnitRuntimeState): void {
    const anchor = this.findSoulAnchorForEntity(entity.entityId);
    if (anchor) {
      entity.pos.x = anchor.executionPos.x;
      entity.pos.y = anchor.executionPos.y;
      this.ruleContext.emitVisualCue({
        type: 'ANCHOR_CHAIN',
        pos: { x: anchor.executionPos.x, y: anchor.executionPos.y },
        entityId: entity.entityId,
        text: '灵魂锚点劫持复活！',
        durationTicks: 30,
      });
    }
    if (this.ruleContext.hasStatus(entity, 'CAUSAL_DEBT')) {
      const recent = this.debtLedger.getRecentDamage(entity.entityId, this.currentTick, REWIND_WINDOW_TICKS);
      if (recent > 0) {
        const debtDamage = Math.max(1, Math.floor((recent * 15000) / BPS_BASE));
        this.sameTickReviveBlocked.add(entity.entityId);
        this.ruleContext.dispatchDamage(null, entity.entityId, debtDamage, ['TRUE_DAMAGE', 'CAUSAL_DEBT'], 1);
      }
    }
  }

  private checkCombatEnd(): void {
    if (this.activeBoss) {
      const bossEntity = this.getEntity(this.activeBoss.state.entityId);
      if (!bossEntity || bossEntity.lifecycle === 'DEAD' || bossEntity.lifecycle === 'ERASED') {
        this.finishCombatRound(true);
        return;
      }
    }

    if (this.playerBaseHp <= 0) {
      this.finishCombatRound(false);
      return;
    }
    if (this.enemyBaseHp <= 0) {
      this.finishCombatRound(true);
      return;
    }

    // 阴间围城通关判定：所有波次已出完且场上无 Boss（含幕间休整中）与存活/复活敌军
    if (this.activeScenario === 'SIEGE_NIGHTMARE') {
      const wave = this.getCurrentSiegeWave();
      if (this.siegeNextWaveIndex >= wave.subWaves.length && this.activeBoss === null) {
        const hasRemainingEnemies = this.entities.some(
          (e) =>
            e.layer === 'BATTLEFIELD' &&
            (e.faction === 'ENEMY' || e.faction === 'BOSS') &&
            (e.lifecycle === 'ALIVE' || e.lifecycle === 'REVIVING'),
        );
        if (!hasRemainingEnemies) {
          this.finishCombatRound(true);
          return;
        }
      }
    }

    if (this.currentTick - this.combatStartTick >= MAX_COMBAT_TICKS) {
      this.finishCombatRound(this.playerBaseHp >= this.enemyBaseHp);
    }
  }

  private finishCombatRound(didWin: boolean): void {
    if (this.phase === 'ROUND_RESULT' || this.phase === 'MATCH_END') return;

    if (didWin) {
      this.enemyHearts = Math.max(0, this.enemyHearts - 1);
    } else {
      this.playerHearts = Math.max(0, this.playerHearts - 1);
    }

    // 统计本回合 MVP 兵种 & 结算 S07 前辈遗言（触发 2 次自毁扣士气）
    if (this.ownedSystemIds.includes('S07')) {
      this.runSystemTrigger('S07', 'ROUND_END');
    }
    this.enemyNextRoundDamageBonusBps = 0;

    let mvpUnitId: UnitId | null = null;
    let mvpDmg = 0;
    for (const [unitId, dmg] of this.unitDamageStats) {
      if (dmg > mvpDmg) {
        mvpDmg = dmg;
        mvpUnitId = unitId;
      }
    }
    this.lastRoundMvpUnitId = mvpUnitId;

    const playerUnits = this.entities.filter(
      (e) => e.faction === 'PLAYER' && e.lifecycle === 'ALIVE' && e.layer === 'BATTLEFIELD',
    );
    const enemyUnits = this.entities.filter(
      (e) => (e.faction === 'ENEMY' || e.faction === 'BOSS') && e.lifecycle === 'ALIVE' && e.layer === 'BATTLEFIELD',
    );

    const playerPower = playerUnits.reduce((sum, u) => sum + u.powerScore, 0);
    const enemyPower = enemyUnits.reduce((sum, u) => sum + u.powerScore, 0);

    const triggeredScamCount = this.scamController.getTriggeredCount();
    const prosperityResult = updateProsperity(this.playerProsperity, {
      round: this.round,
      didWin,
      playerPower,
      enemyPower,
      survivingUnits: playerUnits.reduce((s, u) => s + u.stackCount, 0),
      enemySurvivingUnits: enemyUnits.reduce((s, u) => s + u.stackCount, 0),
      triggeredUIScamCount: triggeredScamCount,
    });
    this.playerProsperity = prosperityResult.nextState;
    if (prosperityResult.sanctionTriggered !== 'NONE') {
      this.pendingSanctionForNextRound = prosperityResult.sanctionTriggered;
    }

    // 败者抽 3 选 1 残缺系统（若基地挂着灵魂锚点，则封锁 1 回合）
    const baseAnchored = this.soulAnchors.some(
      (anchor) => anchor.targetEntityId === 'PLAYER_BASE' && anchor.expiresTick > this.currentTick,
    );
    if (!didWin && baseAnchored) {
      this.systemLockUntilRound = this.round + 1;
    }

    const canOfferSystem =
      !didWin &&
      this.round >= this.systemLockUntilRound &&
      this.ownedSystemIds.length < MAX_SYSTEM_SLOTS;
    const unowned = SYSTEM_CONFIGS.filter((sys) => !this.ownedSystemIds.includes(sys.id));
    const offeredSystemIds = canOfferSystem
      ? this.rng.shuffle(unowned).slice(0, 3).map((sys) => sys.id)
      : [];

    // 更新并持久化叙事层日志
    this.updateAndSaveNarrativeLog(didWin);

    const matchEnded = this.playerHearts <= 0 || this.enemyHearts <= 0;
    this.phase = matchEnded ? 'MATCH_END' : 'ROUND_RESULT';

    const exhibit =
      !didWin && DEATH_EXHIBITS.length > 0 ? this.rng.pick(DEATH_EXHIBITS) : null;

    this.settlement = {
      round: this.round,
      matchEnded,
      didWin,
      playerHearts: this.playerHearts,
      enemyHearts: this.enemyHearts,
      mvpUnitId,
      mvpUnitName: mvpUnitId ? this.unitConfigs.get(mvpUnitId)?.name ?? mvpUnitId : null,
      prosperityDelta: prosperityResult.delta,
      sanctionLabel: SANCTION_LABELS[prosperityResult.sanctionTriggered],
      traitorLabel:
        triggeredScamCount >= 2 ? '本局整活内鬼' : null,
      offeredSystemIds,
      exhibitTitle: exhibit ? exhibit.title : null,
    };

    // 结算瞬间清理视觉混淆型诈骗，确保背景 HUD 真实血量与结算弹窗完全一致
    this.scamController.removeByType('HP_BAR_SWAP');
    this.scamController.removeByType('FAKE_EMPTY_BOSS_HP');
    this.scamController.removeByType('UI_HIDDEN_AVATAR');
    this.scamController.removeByType('FAKE_AD_POPUP');
    this.scamController.removeByType('UNILATERAL_SPEED_UP');

    // 无论胜负，回合结算时强制清空残留 Boss 引用，防止跨回合阻碍下一波 Boss 刷新
    if (this.activeBoss) {
      this.activeBoss = null;
    }
  }

  private triggerEnemyOverloadRadarResponse(): void {
    const radars = this.entities.filter(
      (e) => e.unitId === 'E02' && e.lifecycle === 'ALIVE' && e.faction === 'ENEMY',
    );
    if (radars.length === 0) return;
    const healPer = this.unitConfigs.get('E02')?.params.healPerTrigger ?? 80;
    for (const ally of this.entities) {
      if (ally.lifecycle === 'ALIVE' && ally.faction === 'ENEMY') {
        this.ruleContext.healEntity(ally.entityId, healPer, radars[0].entityId);
        this.ruleContext.applyStatus(ally.entityId, {
          type: 'BUFF_HASTE',
          sourceEntityId: radars[0].entityId,
          expiresTick: this.currentTick + 40,
          value: 500,
          stacks: 1,
        });
      }
    }
  }

  /** 供单测与内部统一结算基地扣血及半血应急击退脉冲 */
  applyBaseDamage(faction: PlayableFaction, amount: number): void {
    const clean = Math.max(0, Math.floor(amount));
    if (clean <= 0) return;

    const threshold = Math.floor((BASE_MAX_HP * BASE_EMERGENCY_PULSE_HP_BPS) / BPS_BASE);

    if (faction === 'PLAYER') {
      this.playerBaseHp = Math.max(0, this.playerBaseHp - clean);
      if (this.playerBaseHp > 0 && this.playerBaseHp <= threshold && this.playerEmergencyPulseReady) {
        this.playerEmergencyPulseReady = false;
        this.playerPulseFlashTicks = BASE_PULSE_FLASH_TICKS;
        this.triggerBaseEmergencyPulse('PLAYER', PLAYER_BASE_POS);
      }
    } else {
      this.enemyBaseHp = Math.max(0, this.enemyBaseHp - clean);
      if (this.enemyBaseHp > 0 && this.enemyBaseHp <= threshold && this.enemyEmergencyPulseReady) {
        this.enemyEmergencyPulseReady = false;
        this.enemyPulseFlashTicks = BASE_PULSE_FLASH_TICKS;
        this.triggerBaseEmergencyPulse('ENEMY', ENEMY_BASE_POS);
      }
    }
  }

  private triggerBaseEmergencyPulse(faction: PlayableFaction, center: Vec2Int): void {
    const pushDir = faction === 'PLAYER' ? -1 : 1; // 我方向上击退敌军，敌方向下击退我军
    const radiusSq = BASE_PULSE_RADIUS * BASE_PULSE_RADIUS;

    for (const entity of this.entities.slice()) {
      if (entity.lifecycle !== 'ALIVE' || entity.layer !== 'BATTLEFIELD') continue;
      if (faction === 'PLAYER' && entity.faction === 'PLAYER') continue;
      if (faction === 'ENEMY' && (entity.faction === 'ENEMY' || entity.faction === 'BOSS')) continue;
      if (intDistSq(entity.pos, center) > radiusSq) continue;

      if (entity.tier !== 'BOSS') {
        entity.pos.y = clampInt(
          entity.pos.y + pushDir * BASE_EMERGENCY_PULSE_KNOCKBACK,
          2300,
          10800,
        );
      }
      this.ruleContext.dispatchDamage(
        null,
        entity.entityId,
        BASE_EMERGENCY_PULSE_DAMAGE,
        ['AOE', 'NON_DIRECT'],
        0,
      );
      this.entitySkillFlashUntil.set(entity.entityId, this.currentTick + 10);
    }

    this.ruleContext.emitVisualCue({
      type: 'BASE_PULSE',
      pos: { x: center.x, y: center.y },
      text: '应急击退脉冲！',
      durationTicks: BASE_PULSE_FLASH_TICKS,
    });
  }

  private generateCardsForFaction(faction: PlayableFaction): CardOption[] {
    const roster = faction === 'PLAYER' ? this.playerArmyRoster : this.enemyArmyRoster;
    const boardCounts: Record<UnitId, number> = {};
    for (const id of roster) {
      boardCounts[id] = (boardCounts[id] ?? 0) + 1;
    }
    const deck =
      faction === 'PLAYER'
        ? this.deckUnitIds
        : this.activeScenario === 'PVP_ONLINE'
          ? this.enemyDeckUnitIds
          : ['A01', 'A02', 'B01', 'C02', 'C03', 'D01', 'D02'];
    return generateDraftOptions({
      round: this.round,
      mode: this.mode,
      deckUnitIds: deck,
      unitConfigs: this.unitConfigs,
      currentBoardCounts: boardCounts,
      heartsRemaining: faction === 'PLAYER' ? this.playerHearts : this.enemyHearts,
      ownedSystemIds: faction === 'PLAYER' ? this.ownedSystemIds : [],
      bannedUnitIds: faction === 'PLAYER' ? this.bannedUnitIds : [],
      prosperityValue: faction === 'PLAYER' ? this.playerProsperity.value : this.enemyProsperity.value,
      deployEnergy: faction === 'PLAYER' ? this.playerDeployEnergy : this.enemyDeployEnergy,
      rng: this.rng,
    }).slice();
  }

  private deployCardImmediately(
    faction: PlayableFaction,
    card: CardOption,
    deployX?: number,
    deployY?: number,
  ): void {
    if (card.actionType === 'DRAW_SYSTEM' && card.systemId) {
      if (
        faction === 'PLAYER' &&
        this.ownedSystemIds.length < MAX_SYSTEM_SLOTS &&
        !this.ownedSystemIds.includes(card.systemId)
      ) {
        this.ownedSystemIds.push(card.systemId);
        this.ruleContext.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y - 400 },
          text: `装配系统 ${card.systemId}`,
          durationTicks: 24,
        });
      }
      return;
    }
    if (!card.unitId) return;
    const spawnBase = faction === 'PLAYER' ? PLAYER_SPAWN : ENEMY_SPAWN;
    const spawnCount = Math.max(1, Math.min(4, card.spawnCount));
    let spawnX: number;
    let spawnY: number;
    if (
      faction === 'PLAYER' &&
      deployX !== undefined &&
      deployY !== undefined &&
      Number.isFinite(deployX) &&
      Number.isFinite(deployY)
    ) {
      spawnX = clampInt(Math.round(deployX), DEPLOY_ZONE_MIN_X, DEPLOY_ZONE_MAX_X);
      spawnY = clampInt(Math.round(deployY), DEPLOY_ZONE_MIN_Y, DEPLOY_ZONE_MAX_Y);
    } else if (faction === 'PLAYER') {
      spawnX = clampInt(this.rng.nextInt(1500, 7500), DEPLOY_ZONE_MIN_X, DEPLOY_ZONE_MAX_X);
      spawnY = clampInt(this.rng.nextInt(8600, 9600), DEPLOY_ZONE_MIN_Y, DEPLOY_ZONE_MAX_Y);
    } else if (
      this.activeScenario === 'PVP_ONLINE' &&
      deployX !== undefined &&
      deployY !== undefined &&
      Number.isFinite(deployX) &&
      Number.isFinite(deployY)
    ) {
      spawnX = clampInt(Math.round(deployX), DEPLOY_ZONE_MIN_X, DEPLOY_ZONE_MAX_X);
      spawnY = clampInt(
        Math.round(deployY),
        MIRROR_SUM_Y - DEPLOY_ZONE_MAX_Y,
        MIRROR_SUM_Y - DEPLOY_ZONE_MIN_Y,
      );
    } else {
      const jitterX = this.rng.nextInt(-2200, 2200);
      spawnX = clampInt(spawnBase.x + jitterX, 600, LOGICAL_WIDTH - 600);
      spawnY = spawnBase.y;
    }
    if (faction === 'PLAYER' && this.sleptUnitIdsThisRound.has(card.unitId)) {
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y },
        text: `${card.title} 透支休眠中，本回合无法出战！`,
        durationTicks: 24,
      });
      return;
    }
    const created = this.ruleContext.spawnUnit({
      unitId: card.unitId,
      faction,
      pos: {
        x: spawnX,
        y: spawnY,
      },
      count: spawnCount,
    });
    for (const unit of created) {
      if (faction === 'PLAYER' && this.playerBoostedUnitIdThisRound === unit.unitId) {
        const atkMult = this.playerBoostedPowerMultiplierBps;
        const hpMult = BPS_BASE + Math.floor((atkMult - BPS_BASE) / 2);
        unit.attack = Math.floor((unit.attack * atkMult) / BPS_BASE);
        unit.maxHp = Math.floor((unit.maxHp * hpMult) / BPS_BASE);
        unit.hp = unit.maxHp;
      }
      if (faction === 'PLAYER' && this.playerStolenBuffNextSpawn !== null) {
        this.ruleContext.applyStatus(unit.entityId, {
          type: this.playerStolenBuffNextSpawn,
          sourceEntityId: null,
          expiresTick: this.currentTick + 80,
          value: 1,
          stacks: 1,
        });
        this.playerStolenBuffNextSpawn = null;
      }
      if (faction === 'ENEMY' && this.enemyNextRoundDamageBonusBps > 0) {
        unit.attack = Math.floor(
          (unit.attack * (BPS_BASE + this.enemyNextRoundDamageBonusBps)) / BPS_BASE,
        );
      }
      this.entitySkillFlashUntil.set(unit.entityId, this.currentTick + 8);
      const isEnemyGateCamper = faction === 'ENEMY' && unit.unitId === 'D02';
      this.ruleContext.emitVisualCue({
        type: faction === 'PLAYER' ? 'PLAYER_DROP' : 'ENEMY_RIFT',
        pos: { x: unit.pos.x, y: unit.pos.y },
        entityId: unit.entityId,
        text: isEnemyGateCamper ? '⚠ 敌军空降堵门' : undefined,
        durationTicks: isEnemyGateCamper ? 34 : 20,
      });
    }
    if (faction === 'PLAYER') {
      this.lastPickedCardUnitId = card.unitId;
      this.unitPickStats.set(card.unitId, (this.unitPickStats.get(card.unitId) ?? 0) + 1);
      if (this.currentTick - this.combatStartTick <= 160) {
        this.openingUnitPickCounts.set(
          card.unitId,
          (this.openingUnitPickCounts.get(card.unitId) ?? 0) + 1,
        );
      }
      this.playerArmyRoster.push(card.unitId);
    } else {
      this.enemyArmyRoster.push(card.unitId);
    }
  }

  private replaceSingleCardSlot(faction: PlayableFaction, slotIndex: number): void {
    const cards = this.generateCardsForFaction(faction);
    if (cards.length === 0) return;
    const picked = this.rng.pick(cards);
    const seq = this.nextCardReplaceSeq;
    this.nextCardReplaceSeq += 1;
    const freshCard: CardOption = {
      ...picked,
      cardId: `rt-${faction.toLowerCase()}-t${this.currentTick}-n${seq}-${picked.unitId ?? picked.systemId ?? 'x'}`,
      isBlackedOut: false,
      dodgeRemaining: 0,
    };
    if (faction === 'PLAYER') {
      this.draftCards[slotIndex] = freshCard;
    } else {
      this.enemyHandCards[slotIndex] = freshCard;
    }
  }

  private stepEnemyRealtimeDeploy(): void {
    if (this.mode !== 'PVP_DUEL' && this.activeScenario !== 'BOSS_LANDLADY') return;
    if (this.currentTick < this.enemyNextDeployTick) return;
    const affordable = this.enemyHandCards
      .map((card, index) => ({ card, index }))
      .filter((entry) => entry.card.unitId !== null && (entry.card.cost ?? DEFAULT_CARD_COST) <= this.enemyDeployEnergy);
    if (affordable.length === 0) return;
    const chosen = this.rng.pick(affordable);
    const cost = chosen.card.cost ?? DEFAULT_CARD_COST;
    this.enemyDeployEnergy = Math.max(0, this.enemyDeployEnergy - cost);
    this.deployCardImmediately('ENEMY', chosen.card);
    this.replaceSingleCardSlot('ENEMY', chosen.index);
    this.enemyNextDeployTick = this.currentTick + this.rng.nextInt(18, 34);
  }

  private resetTacticalRoundState(): void {
    this.roulette.resetForRound(this.initialSeed, this.round);
    this.enemyRoulette.resetForRound((this.initialSeed ^ 0x3c6ef372) >>> 0, this.round);
    this.vignetteFlashUntilTick = 0;
    this.vignetteFlashColor = null;
    this.playerOverheatStacks = 0;
    this.playerOverheatExpiresTick = 0;
    this.energyLockTicks = 0;
    this.enemyOverheatStacks = 0;
    this.enemyOverheatExpiresTick = 0;
    this.enemyEnergyLockTicks = 0;
    this.enemyRedactionUsesRemaining = 1;
    this.enemyOverdraftUsesRemaining = 1;
    this.enemyRedactionActiveUntilTick = 0;
    this.lastCounterRefundTick = -999;
    this.hitStopVisualUntilTick = 0;
    this.redactionSlashUntilTick = 0;
    this.redactionActiveUntilTick = 0;
    this.redactionUsesRemaining = 1;
    this.overdraftUsesRemaining = 1;
    this.hpSwapNotarizedThisRound = false;
    this.counterBannerPriorityUntilTick = 0;
    this.domeWeakpoints = [];
    this.domeWeakpointsSpawnedForPhase = null;
    this.pendingBossDomeStunTicks = 0;
    this.prevBossStageState = null;
  }

  private buildDeskToolViews(): DeskToolView[] {
    return [
      {
        toolId: 'REDACTION',
        label: '红笔划掉',
        usesRemaining: this.redactionUsesRemaining,
        cooldownTicks: 0,
        activeTicks: Math.max(0, this.redactionActiveUntilTick - this.currentTick),
      },
      {
        toolId: 'OVERDRAFT',
        label: '透支+45',
        usesRemaining: this.overdraftUsesRemaining,
        cooldownTicks: 0,
        activeTicks: this.energyLockTicks,
      },
    ];
  }

  private handleHijackScam(scamId: string): void {
    const scam = this.scamController.getActiveScams().find((item) => item.scamId === scamId);
    if (!scam) return;

    if (scam.type === 'FAKE_AD_POPUP') {
      this.scamController.dismissFakeAd(scamId);
      const target = this.pickHighestThreatEnemy();
      if (target) {
        this.ruleContext.applyStatus(target.entityId, {
          type: 'AD_BLINDED',
          sourceEntityId: null,
          expiresTick: this.currentTick + 45,
          value: 1,
          stacks: 1,
        });
        this.ruleContext.emitVisualCue({
          type: 'SCAM_HIJACK_AD',
          pos: { x: target.pos.x, y: target.pos.y },
          entityId: target.entityId,
          text: '广告糊脸致盲!',
          durationTicks: 45,
        });
      }
      this.playerDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.playerDeployEnergy + 10);
      this.actionScamHijackCount += 1;
      this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
      this.ruleContext.emitVisualCue({
        type: 'ENERGY_REFUND',
        pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y - 260 },
        text: '⚡ 返还 +10！',
        durationTicks: 28,
      });
      this.ruleContext.emitVisualCue({
        type: 'COUNTER_BANNER',
        text: '【反客为主！已将假广告糊在敌方脸上！】',
        durationTicks: 44,
      });
      return;
    }

    if (scam.type === 'HP_BAR_SWAP' && !this.hpSwapNotarizedThisRound) {
      this.hpSwapNotarizedThisRound = true;
      this.scamController.removeByType('HP_BAR_SWAP');
      const stealAmount = Math.max(50, Math.floor((this.enemyBaseHp * 1000) / BPS_BASE));
      this.enemyBaseHp = Math.max(0, this.enemyBaseHp - stealAmount);
      this.playerBaseHp = Math.min(BASE_MAX_HP, this.playerBaseHp + stealAmount);

      if (this.activeBoss && this.activeBoss.state.stageState === 'ENGAGED') {
        const bossEntity = this.getEntity(this.activeBoss.state.entityId);
        if (bossEntity && bossEntity.lifecycle === 'ALIVE') {
          const bossDmg = Math.max(50, Math.floor((bossEntity.hp * 1000) / BPS_BASE));
          this.ruleContext.dispatchDamage(null, bossEntity.entityId, bossDmg, ['TRUE_DAMAGE'], 0);
        }
      }
      this.actionScamHijackCount += 1;
      this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
      this.ruleContext.emitVisualCue({
        type: 'COUNTER_BANNER',
        text: '【公证生效！虚假血条已强行坐实！】',
        durationTicks: 46,
      });
    }
  }

  private handleUseDeskTool(toolId: DeskToolId): void {
    if (this.phase !== 'COMBAT') return;
    if (toolId === 'REDACTION') {
      if (this.redactionUsesRemaining <= 0) return;
      this.redactionUsesRemaining -= 1;
      this.actionRedactionUseCount += 1;
      const activeTypes = new Set(
        this.scamController
          .getActiveScams()
          .filter((scam) => scam.type !== 'UI_HIDDEN_AVATAR')
          .map((scam) => scam.type),
      );
      for (const scamType of activeTypes) {
        this.scamController.removeByType(scamType);
      }
      this.draftCards = this.draftCards.map((card) =>
        card.dodgeRemaining > 0 ? { ...card, dodgeRemaining: 0 } : card,
      );
      for (const enemy of this.entities) {
        if (enemy.lifecycle !== 'ALIVE' || enemy.layer !== 'BATTLEFIELD') continue;
        if (enemy.faction === 'PLAYER') continue;
        this.ruleContext.removeStatus(enemy.entityId, 'BUFF_HASTE');
        this.ruleContext.removeStatus(enemy.entityId, 'HP_LOCKED');
        this.ruleContext.removeStatus(enemy.entityId, 'DISGUISED');
        if (enemy.tier !== 'BOSS') {
          this.ruleContext.removeStatus(enemy.entityId, 'INVINCIBLE');
        }
        if (enemy.tier === 'BOSS' || enemy.tier === 'ELITE') {
          this.ruleContext.applyStatus(enemy.entityId, {
            type: 'SILENCED',
            sourceEntityId: null,
            expiresTick: this.currentTick + DESK_TOOL_REDACTION_DURATION_TICKS,
            value: 1,
            stacks: 1,
          });
        }
      }
      this.redactionSlashUntilTick = this.currentTick + 24;
      this.redactionActiveUntilTick = this.currentTick + DESK_TOOL_REDACTION_DURATION_TICKS;
      this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
      this.ruleContext.emitVisualCue({
        type: 'REDACTION_SLASH',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 6000 },
        durationTicks: 24,
      });
      this.ruleContext.emitVisualCue({
        type: 'COUNTER_BANNER',
        text: '【红笔划掉！已删改敌方增益与 UI 诈骗！】',
        durationTicks: 42,
      });
      return;
    }

    if (toolId === 'OVERDRAFT') {
      if (this.overdraftUsesRemaining <= 0) return;
      this.overdraftUsesRemaining -= 1;
      this.playerDeployEnergy = Math.min(
        DEPLOY_ENERGY_MAX,
        this.playerDeployEnergy + DESK_TOOL_OVERDRAFT_AMOUNT,
      );
      this.energyLockTicks = DESK_TOOL_OVERDRAFT_LOCK_TICKS;
      this.playerEnergyRegenAcc = 0;
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y - 320 },
        text: `⛓ 透支借贷 +${DESK_TOOL_OVERDRAFT_AMOUNT} 能量！（回能锁定 4s）`,
        durationTicks: 34,
      });
    }
  }

  private handleRouletteAction(
    action: RouletteActionType,
    faction: PlayableFaction = 'PLAYER',
  ): void {
    if (this.phase !== 'COMBAT') return;
    const isPlayer = faction === 'PLAYER';
    const drum = isPlayer ? this.roulette : this.enemyRoulette;
    const oppFaction: PlayableFaction = isPlayer ? 'ENEMY' : 'PLAYER';
    const oppBasePos = isPlayer ? ENEMY_BASE_POS : PLAYER_BASE_POS;
    const selfBasePos = isPlayer ? PLAYER_BASE_POS : ENEMY_BASE_POS;
    const selfSpawn = isPlayer ? PLAYER_SPAWN : ENEMY_SPAWN;

    if (action === 'PEEK') {
      const res = drum.peek(this.currentTick);
      if (!res.ok || !res.shell) return;
      this.ruleContext.emitVisualCue({
        type: 'ROULETTE_PEEK',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: Math.floor(LOGICAL_HEIGHT / 2) },
        text: res.shell,
        durationTicks: 18,
      });
      return;
    }

    if (action === 'SAW') {
      if (!drum.saw(this.currentTick)) return;
      this.ruleContext.emitVisualCue({
        type: 'ROULETTE_SPIN',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: Math.floor(LOGICAL_HEIGHT / 2) },
        durationTicks: 14,
      });
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: selfSpawn.x, y: selfSpawn.y - 360 },
        text: '🪚 锯短枪管：下一发实弹×2!',
        durationTicks: 30,
      });
      return;
    }

    if (action === 'SPIN') {
      if (!drum.spin(this.currentTick)) return;
      this.ruleContext.emitVisualCue({
        type: 'ROULETTE_SPIN',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: Math.floor(LOGICAL_HEIGHT / 2) },
        durationTicks: 16,
      });
      return;
    }

    if (action === 'RELOAD') {
      const vm = drum.getViewModel(this.currentTick);
      const curEnergy = isPlayer ? this.playerDeployEnergy : this.enemyDeployEnergy;
      if (vm.currentIndex < ROULETTE_CHAMBER_COUNT) {
        if (curEnergy < ROULETTE_MANUAL_RELOAD_ENERGY_COST) return;
        if (!drum.manualReload(this.currentTick)) return;
        if (isPlayer) {
          this.playerDeployEnergy -= ROULETTE_MANUAL_RELOAD_ENERGY_COST;
        } else {
          this.enemyDeployEnergy -= ROULETTE_MANUAL_RELOAD_ENERGY_COST;
        }
      } else if (!drum.manualReload(this.currentTick)) {
        return;
      }
      this.ruleContext.emitVisualCue({
        type: 'ROULETTE_SPIN',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: Math.floor(LOGICAL_HEIGHT / 2) },
        durationTicks: 16,
      });
      return;
    }

    if (action === 'SHOOT_ENEMY') {
      const res = drum.pullTrigger(this.currentTick);
      if (!res.ok || !res.shell) return;
      const isSawed = res.sawedOff === true;
      if (res.shell === 'LIVE') {
        const rawDmg = isSawed ? ROULETTE_ENEMY_LIVE_DMG * 2 : ROULETTE_ENEMY_LIVE_DMG;
        let target: UnitRuntimeState | null = null;
        if (isPlayer) {
          target = this.pickHighestThreatEnemy();
        } else {
          let bestScore = -1;
          for (const unit of this.entities) {
            if (unit.layer !== 'BATTLEFIELD' || unit.lifecycle !== 'ALIVE') continue;
            if (unit.faction !== 'PLAYER') continue;
            const score = unit.powerScore + unit.hp;
            if (score > bestScore || (score === bestScore && target && unit.entityId < target.entityId)) {
              bestScore = score;
              target = unit;
            }
          }
        }
        const cuePos = target
          ? { x: target.pos.x, y: target.pos.y }
          : { x: oppBasePos.x, y: oppBasePos.y };
        let actualDmg = rawDmg;
        if (target) {
          const hpBefore = target.hp;
          if (target.tier !== 'BOSS') {
            this.ruleContext.removeStatus(target.entityId, 'INVINCIBLE');
            this.ruleContext.removeStatus(target.entityId, 'HP_LOCKED');
          }
          this.ruleContext.applyStatus(target.entityId, {
            type: 'STUNNED',
            sourceEntityId: null,
            expiresTick: this.currentTick + (isSawed ? 40 : 20),
            value: 1,
            stacks: 1,
          });
          const dmgEvent = this.ruleContext.dispatchDamage(
            null,
            target.entityId,
            rawDmg,
            ['TRUE_DAMAGE', 'CRITICAL'],
            0,
          );
          actualDmg = dmgEvent.cancelled ? 0 : Math.max(0, Math.min(hpBefore, dmgEvent.amount));
        } else {
          actualDmg = isSawed
            ? ROULETTE_ENEMY_BASE_LIVE_DMG + 80
            : ROULETTE_ENEMY_BASE_LIVE_DMG;
          this.applyBaseDamage(oppFaction, actualDmg);
        }
        if (isPlayer) {
          this.grantPlayerEnergy(12);
        } else {
          this.enemyDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.enemyDeployEnergy + 12);
        }
        this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
        this.screenShakeUntilTick = Math.max(
          this.screenShakeUntilTick,
          this.currentTick + (isSawed ? 14 : 9),
        );
        this.vignetteFlashColor = 'GOLD';
        this.vignetteFlashUntilTick = this.currentTick + 12;
        this.ruleContext.emitVisualCue({
          type: 'ROULETTE_LIVE',
          pos: cuePos,
          text: isSawed ? 'SAWED' : 'LIVE',
          durationTicks: 24,
        });
        this.ruleContext.emitVisualCue({
          type: 'COUNTER_BANNER',
          text: isSawed
            ? `【双倍锯管处刑！轰碎敌军 -${actualDmg}！】`
            : `【恶魔左轮实弹命中！穿甲 -${actualDmg}！】`,
          durationTicks: 44,
        });
        this.counterBannerPriorityUntilTick = Math.max(
          this.counterBannerPriorityUntilTick,
          this.currentTick + 20,
        );
        drum.recordOutcome(
          isSawed
            ? `🔥 双倍锯管实弹命中！造成 ${actualDmg} 真实伤害并返还 +12 能量！`
            : `🔴 实弹命中高威胁目标！造成 ${actualDmg} 真实伤害并返还 +12 能量！`,
          'JACKPOT',
          this.currentTick,
          'INC',
        );
        this.checkCombatEnd();
      } else {
        if (isPlayer) {
          this.enemyDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.enemyDeployEnergy + 15);
        } else {
          this.playerDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.playerDeployEnergy + 15);
        }
        this.ruleContext.emitVisualCue({
          type: 'ROULETTE_BLANK',
          pos: { x: oppBasePos.x, y: oppBasePos.y },
          text: '咔嗒！空包哑火...',
          durationTicks: 22,
        });
        drum.recordOutcome(
          '⚪ 咔嗒！打出空包弹，对手趁机 +15 能量！',
          'BLANK',
          this.currentTick,
          'KEEP',
        );
      }
      return;
    }

    if (action === 'SHOOT_SELF') {
      const res = drum.pullTrigger(this.currentTick);
      if (!res.ok || !res.shell) return;
      const isSawed = res.sawedOff === true;
      if (res.shell === 'BLANK') {
        const gain = isSawed ? ROULETTE_SELF_BLANK_SAWED_ENERGY : ROULETTE_SELF_BLANK_ENERGY;
        if (isPlayer) {
          this.playerDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.playerDeployEnergy + gain);
          this.playerOverheatStacks = 0;
          this.playerOverheatExpiresTick = 0;
          this.energyLockTicks = 0;
        } else {
          this.enemyDeployEnergy = Math.min(DEPLOY_ENERGY_MAX, this.enemyDeployEnergy + gain);
          this.enemyOverheatStacks = 0;
          this.enemyOverheatExpiresTick = 0;
          this.enemyEnergyLockTicks = 0;
        }
        for (const ally of this.entities) {
          if (
            ally.layer !== 'BATTLEFIELD' ||
            ally.lifecycle !== 'ALIVE' ||
            ally.faction !== faction
          ) {
            continue;
          }
          this.ruleContext.applyStatus(ally.entityId, {
            type: 'BUFF_HASTE',
            sourceEntityId: null,
            expiresTick: this.currentTick + ROULETTE_SELF_BLANK_HASTE_TICKS,
            value: 15000,
            stacks: 1,
          });
        }
        this.vignetteFlashColor = 'CYAN';
        this.vignetteFlashUntilTick = this.currentTick + 14;
        this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
        this.ruleContext.emitVisualCue({
          type: 'ROULETTE_BLANK',
          pos: { x: selfBasePos.x, y: selfBasePos.y },
          durationTicks: 22,
        });
        this.ruleContext.emitVisualCue({
          type: 'ENERGY_REFUND',
          pos: { x: selfSpawn.x, y: selfSpawn.y - 260 },
          text: `⚡ 赌命成功 +${gain}！`,
          durationTicks: 30,
        });
        this.ruleContext.emitVisualCue({
          type: 'COUNTER_BANNER',
          text: `【空包赌命成功！+${gain} 能量 · 全军狂暴 · 零过热！】`,
          durationTicks: 46,
        });
        this.counterBannerPriorityUntilTick = Math.max(
          this.counterBannerPriorityUntilTick,
          this.currentTick + 20,
        );
        drum.recordOutcome(
          `✨ 空包赌命大成功！获 +${gain} 能量 · 清零过热/锁能 · 全军狂暴 4s！`,
          'JACKPOT',
          this.currentTick,
          'INC',
        );
      } else {
        const selfDmg = isSawed ? ROULETTE_SELF_LIVE_SAWED_DMG : ROULETTE_SELF_LIVE_DMG;
        this.applyBaseDamage(faction, selfDmg);
        const selfHpAfter = isPlayer ? this.playerBaseHp : this.enemyBaseHp;
        if (isPlayer && selfHpAfter <= 0) {
          this.recentDeathCauses = ['俄罗斯轮盘走火自裁', ...this.recentDeathCauses].slice(0, 6);
        }
        const firstScam = isPlayer
          ? this.scamController
              .getActiveScams()
              .find((scam) => scam.type !== 'UI_HIDDEN_AVATAR')
          : undefined;
        if (firstScam) {
          this.scamController.removeByType(firstScam.type);
        }
        this.screenShakeUntilTick = Math.max(this.screenShakeUntilTick, this.currentTick + 14);
        this.vignetteFlashColor = 'CRIMSON';
        this.vignetteFlashUntilTick = this.currentTick + 16;
        this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
        this.ruleContext.emitVisualCue({
          type: 'ROULETTE_LIVE',
          pos: { x: selfBasePos.x, y: selfBasePos.y },
          text: isSawed ? 'SAWED' : 'LIVE',
          durationTicks: 24,
        });
        this.ruleContext.emitVisualCue({
          type: 'COUNTER_BANNER',
          text: `【俄罗斯轮盘走火！基地自损 -${selfDmg} HP！】`,
          durationTicks: 46,
        });
        this.counterBannerPriorityUntilTick = Math.max(
          this.counterBannerPriorityUntilTick,
          this.currentTick + 20,
        );
        drum.recordOutcome(
          firstScam
            ? `💀 走火自损 -${selfDmg} HP！（顺手轰碎了 1 条 UI 诈骗…）`
            : `💀 走火自损 -${selfDmg} HP！连胜已归零！`,
          'DANGER',
          this.currentTick,
          'RESET',
        );
        if (selfHpAfter <= 0) {
          this.checkCombatEnd();
        }
      }
    }
  }

  private handleCrackDomeWeakpoint(weakpointId: string): void {
    const wp = this.domeWeakpoints.find((item) => item.weakpointId === weakpointId);
    if (!wp || wp.cracked) return;
    wp.hp = 0;
    wp.cracked = true;
    this.ruleContext.emitVisualCue({
      type: 'GLASS_SHATTER',
      pos: { x: wp.pos.x, y: wp.pos.y },
      text: '碎裂!',
      durationTicks: 28,
    });
    const allCracked = this.domeWeakpoints.every((item) => item.cracked);
    if (allCracked && this.activeBoss && this.activeBoss.state.stageState === 'INTERMISSION') {
      this.activeBoss.state.intermissionTicksRemaining = 0;
      this.pendingBossDomeStunTicks = 40;
      this.domeWeakpoints = [];
      this.hitStopVisualUntilTick = Math.max(this.hitStopVisualUntilTick, this.currentTick + 3);
      this.ruleContext.emitVisualCue({
        type: 'COUNTER_BANNER',
        text: '【破窗追击！穹顶击碎 · Boss 震落破防眩晕！】',
        durationTicks: 46,
      });
    }
  }

  private syncDomeWeakpointsAndStun(): void {
    if (!this.activeBoss) return;
    const state = this.activeBoss.state;
    const prev = this.prevBossStageState;
    this.prevBossStageState = state.stageState;

    if (state.stageState === 'INTERMISSION') {
      if (this.domeWeakpointsSpawnedForPhase !== state.currentPhaseIndex) {
        this.domeWeakpointsSpawnedForPhase = state.currentPhaseIndex;
        this.domeWeakpoints = [
          { weakpointId: 'dome-wp-left', pos: { x: 2100, y: 6900 }, hp: 1, maxHp: 1, cracked: false },
          { weakpointId: 'dome-wp-right', pos: { x: 6900, y: 6900 }, hp: 1, maxHp: 1, cracked: false },
        ];
      }
    } else if (this.domeWeakpoints.length > 0) {
      this.domeWeakpoints = [];
    }

    if (prev === 'RETURNING' && state.stageState === 'ENGAGED' && this.pendingBossDomeStunTicks > 0) {
      this.ruleContext.applyStatus(state.entityId, {
        type: 'STUNNED',
        sourceEntityId: null,
        expiresTick: this.currentTick + this.pendingBossDomeStunTicks,
        value: 1,
        stacks: 1,
      });
      this.pendingBossDomeStunTicks = 0;
    }
  }

  private pickHighestThreatEnemy(): UnitRuntimeState | null {
    if (this.activeBoss && this.activeBoss.state.stageState === 'ENGAGED') {
      const bossEntity = this.getEntity(this.activeBoss.state.entityId);
      if (bossEntity && bossEntity.lifecycle === 'ALIVE') return bossEntity;
    }
    let best: UnitRuntimeState | null = null;
    for (const enemy of this.entities) {
      if (enemy.layer !== 'BATTLEFIELD' || enemy.lifecycle !== 'ALIVE') continue;
      if (enemy.faction === 'PLAYER' || enemy.tier === 'AVATAR') continue;
      if (
        !best ||
        enemy.powerScore > best.powerScore ||
        (enemy.powerScore === best.powerScore && enemy.entityId < best.entityId)
      ) {
        best = enemy;
      }
    }
    return best;
  }

  private applyUnitSeparation(): void {
    const alive = this.entities.filter(
      (e) =>
        e.layer === 'BATTLEFIELD' &&
        e.lifecycle === 'ALIVE' &&
        e.tier !== 'BOSS' &&
        e.tier !== 'AVATAR',
    );
    for (let i = 0; i < alive.length; i += 1) {
      const a = alive[i];
      for (let j = i + 1; j < alive.length; j += 1) {
        const b = alive[j];
        const minDist = Math.max(260, a.collisionRadius + b.collisionRadius);
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;
        const dirX = dx === 0 ? (a.entityId < b.entityId ? 1 : -1) : dx > 0 ? 1 : -1;
        const dirY = dy === 0 ? 0 : dy > 0 ? 1 : -1;
        a.pos.x = clampInt(a.pos.x - dirX * 28, 360, LOGICAL_WIDTH - 360);
        b.pos.x = clampInt(b.pos.x + dirX * 28, 360, LOGICAL_WIDTH - 360);
        if (dirY !== 0) {
          a.pos.y = clampInt(a.pos.y - dirY * 18, 2300, 10800);
          b.pos.y = clampInt(b.pos.y + dirY * 18, 2300, 10800);
        }
      }
    }
  }

  private computeCounterRefund(text: string): number {
    if (
      text.includes('击退') ||
      text.includes('觉醒') ||
      text.includes('反客为主') ||
      text.includes('公证生效') ||
      text.includes('红笔划掉') ||
      text.includes('破窗追击') ||
      text.includes('化身全破') ||
      text.includes('必成反噬') ||
      text.includes('规则对冲自爆') ||
      text.includes('供能桩全部切断') ||
      text.includes('调频雷达显形')
    ) {
      return 0;
    }
    if (text.includes('夺舍')) return 22;
    if (text.includes('维度封禁')) return 18;
    if (text.includes('时间回拨')) return 18;
    if (text.includes('积水污镜')) return 16;
    if (text.includes('红灯违章') || text.includes('镜面处刑')) return 14;
    return 12;
  }

  private recordUnitDamage(unitId: UnitId, amount: number): void {
    this.unitDamageStats.set(unitId, (this.unitDamageStats.get(unitId) ?? 0) + amount);
  }

  private clearBattlefield(keepBoss = false): void {
    const keptBossEntityId = keepBoss ? this.activeBoss?.state.entityId ?? null : null;
    const nextEntities: UnitRuntimeState[] = [];
    for (const entity of this.entities) {
      if (keptBossEntityId !== null && entity.entityId === keptBossEntityId) {
        nextEntities.push(entity);
      } else {
        this.pool.release(entity);
      }
    }
    this.entities = nextEntities;
    this.zones.length = 0;
    this.visualCues.length = 0;
    this.soulAnchors.length = 0;
    this.entityHitFlashUntil.clear();
    this.entitySkillFlashUntil.clear();
    this.entityAttackAnimUntil.clear();
    this.entityFacingDir.clear();
    this.temporalBuffer.clear();
    this.debtLedger.clear();
    if (!keepBoss) {
      this.activeBoss = null;
    }
  }

  private pruneVisualCues(): void {
    let writeIdx = 0;
    for (let i = 0; i < this.visualCues.length; i += 1) {
      const cue = this.visualCues[i];
      if (this.currentTick < cue.tick + cue.durationTicks) {
        this.visualCues[writeIdx] = cue;
        writeIdx += 1;
      }
    }
    this.visualCues.length = writeIdx;
  }

  private pruneZones(): void {
    let writeIdx = 0;
    for (let i = 0; i < this.zones.length; i += 1) {
      const zone = this.zones[i];
      if (isZoneActive(zone, this.currentTick)) {
        this.zones[writeIdx] = zone;
        writeIdx += 1;
      }
    }
    this.zones.length = writeIdx;
  }

  private pruneSoulAnchors(): void {
    let writeIdx = 0;
    for (let i = 0; i < this.soulAnchors.length; i += 1) {
      const anchor = this.soulAnchors[i];
      if (anchor.expiresTick < 0 || anchor.expiresTick > this.currentTick) {
        this.soulAnchors[writeIdx] = anchor;
        writeIdx += 1;
      }
    }
    this.soulAnchors.length = writeIdx;
  }

  private pruneEntityStatuses(entity: UnitRuntimeState): void {
    let writeIdx = 0;
    for (let i = 0; i < entity.statuses.length; i += 1) {
      const status = entity.statuses[i];
      if (status.expiresTick < 0 || status.expiresTick > this.currentTick) {
        entity.statuses[writeIdx] = status;
        writeIdx += 1;
      }
    }
    entity.statuses.length = writeIdx;
  }

  private getEntity(entityId: EntityId): UnitRuntimeState | null {
    for (const entity of this.entities) {
      if (entity.entityId === entityId) return entity;
    }
    return null;
  }

  private getBossInfo(entityId: EntityId): { contract: BossContract; state: BossRuntimeState } | null {
    if (this.activeBoss && this.activeBoss.state.entityId === entityId) {
      return this.activeBoss;
    }
    return null;
  }

  private findSoulAnchorForEntity(entityId: EntityId): SoulAnchorState | null {
    for (const anchor of this.soulAnchors) {
      if (
        anchor.targetEntityId === entityId &&
        (anchor.expiresTick < 0 || anchor.expiresTick > this.currentTick)
      ) {
        return anchor;
      }
    }
    return null;
  }

  private isInEnemyAntiGimmickField(entity: UnitRuntimeState): boolean {
    for (const zone of this.zones) {
      if (zone.type !== 'ANTI_GIMMICK') continue;
      if (!isZoneActive(zone, this.currentTick)) continue;
      const sameSide =
        zone.faction === entity.faction ||
        (zone.faction === 'ENEMY' && entity.faction === 'BOSS') ||
        (zone.faction === 'BOSS' && entity.faction === 'ENEMY');
      if (sameSide) continue;
      if (isInsideZone(entity.pos, zone)) return true;
    }
    return false;
  }

  private isInFriendlyAntiGimmickField(entity: UnitRuntimeState): boolean {
    for (const zone of this.zones) {
      if (zone.type !== 'ANTI_GIMMICK') continue;
      if (!isZoneActive(zone, this.currentTick)) continue;
      const sameSide =
        zone.faction === entity.faction ||
        (zone.faction === 'ENEMY' && entity.faction === 'BOSS') ||
        (zone.faction === 'BOSS' && entity.faction === 'ENEMY');
      if (!sameSide) continue;
      if (isInsideZone(entity.pos, zone)) return true;
    }
    return false;
  }

  private isReadOnlyBlocked(entity: UnitRuntimeState): boolean {
    if (this.ruleContext.hasStatus(entity, 'READ_ONLY')) return true;
    return this.ruleContext.getZonesAt(entity.pos, 'READ_ONLY').length > 0;
  }

  private loadNarrativeLog(): NarrativeLogSummary {
    if (!this.platform) return createEmptyNarrativeLog();
    return this.platform.getStorage<NarrativeLogSummary>(NARRATIVE_LOG_STORAGE_KEY) ?? createEmptyNarrativeLog();
  }

  private buildGuaranteedCards(unitIds: readonly UnitId[], prefix: string): CardOption[] {
    return unitIds
      .map((unitId) => {
        const cfg = this.unitConfigs.get(unitId);
        if (!cfg) return null;
        const seq = this.nextCardReplaceSeq;
        this.nextCardReplaceSeq += 1;
        return {
          cardId: `${prefix}-n${seq}-${unitId}`,
          actionType: 'SPAWN' as const,
          unitId: cfg.id,
          systemId: null,
          title: cfg.name,
          subtitle: cfg.role,
          spawnCount: Math.max(1, cfg.baseSpawnCount),
          powerScore: cfg.powerScore,
          isBlackedOut: false,
          dodgeRemaining: 0,
          cost: cfg.deployCost ?? DEFAULT_CARD_COST,
          spriteId: cfg.spriteId ?? cfg.id,
        };
      })
      .filter((card): card is NonNullable<typeof card> => card !== null);
  }

  private runSystemsForPhase(phase: 'PRE_DRAFT' | 'PRE_COMBAT'): void {
    for (const systemId of this.ownedSystemIds.slice()) {
      const behavior = SYSTEM_BEHAVIOR_MAP.get(systemId);
      if (!behavior || !behavior.triggerPhases.includes(phase)) continue;
      this.runSystemTrigger(systemId, phase);
    }
  }

  private runSystemTrigger(
    systemId: SystemId,
    _phase: 'PRE_DRAFT' | 'PRE_COMBAT' | 'ON_ALLY_DEATH' | 'ON_TICK' | 'ROUND_END',
  ): void {
    const behavior = SYSTEM_BEHAVIOR_MAP.get(systemId);
    if (!behavior) return;
    const evals = this.getSystemSlotEvaluations();
    const evaluation = evals.find((item) => item.systemId === systemId);
    const effectivenessBps = evaluation?.effectivenessBps ?? BPS_BASE;
    if (evaluation?.disabledByBoss) return;

    const currentState: SystemRuntimeState = this.systemStates.get(systemId) ?? {
      systemId,
      equippedRound: this.round,
      triggersUsed: 0,
      lockedUntilRound: 0,
      weakenedByConflict: effectivenessBps < BPS_BASE,
    };

    const playerPowerEstimate = this.deckUnitIds.reduce(
      (sum, id) => sum + (this.unitConfigs.get(id)?.powerScore ?? 0),
      0,
    );
    const enemyPowerEstimate = this.enemyArmyRoster.reduce(
      (sum, id) => sum + (this.unitConfigs.get(id)?.powerScore ?? 0),
      0,
    );

    const ctx: SystemEffectContext = {
      round: this.round,
      tick: this.currentTick,
      ownerFaction: 'PLAYER',
      rng: this.rng,
      effectivenessBps,
      state: { ...currentState, weakenedByConflict: effectivenessBps < BPS_BASE },
      playerDeckUnitIds: this.deckUnitIds,
      enemyDeckUnitIds: this.enemyArmyRoster,
      playerPowerEstimate,
      enemyPowerEstimate,
      inheritedPassiveLabel: this.narrativeLog.lastDeathCard
        ? `${this.narrativeLog.lastDeathCard}·残响`
        : null,
    };

    const result = behavior.trigger(ctx);
    if (!result.triggered) return;

    this.systemStates.set(systemId, {
      ...currentState,
      triggersUsed: currentState.triggersUsed + 1,
      weakenedByConflict: effectivenessBps < BPS_BASE,
    });

    if (result.bonusSpawnUnitIds && result.bonusSpawnUnitIds.length > 0 && this.phase === 'COMBAT') {
      for (const unitId of result.bonusSpawnUnitIds) {
        this.ruleContext.spawnUnit({
          unitId,
          faction: 'PLAYER',
          pos: { x: PLAYER_SPAWN.x + this.rng.nextInt(-900, 900), y: PLAYER_SPAWN.y - 300 },
          count: 1,
        });
      }
    }
    if (result.enemyNextRoundDamageBonusBps && result.enemyNextRoundDamageBonusBps > 0) {
      this.enemyNextRoundDamageBonusBps += result.enemyNextRoundDamageBonusBps;
    }
    if (result.stolenBuffType) {
      this.playerStolenBuffNextSpawn = result.stolenBuffType;
    }
    if (result.boostedUnitId) {
      this.playerBoostedUnitIdThisRound = result.boostedUnitId;
      this.playerBoostedPowerMultiplierBps = result.boostedPowerMultiplierBps ?? 20000;
    }
    if (result.sleepNextRoundUnitId) {
      this.pendingSleepUnitIdsNextRound.add(result.sleepNextRoundUnitId);
    }
    if (result.alignmentMode) {
      this.currentS06Alignment = result.alignmentMode;
    }
    if (result.blockOwnReviveThisRound) {
      this.playerReviveBlockedThisRound = true;
    }
    if (result.selfDestructed) {
      this.ownedSystemIds = this.ownedSystemIds.filter((id) => id !== systemId);
      this.systemStates.delete(systemId);
      if (result.moraleDelta && result.moraleDelta < 0) {
        this.playerHearts = Math.max(0, this.playerHearts + result.moraleDelta);
      }
    }
    if (result.summaryText) {
      this.ruleContext.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 9200 },
        text: result.summaryText,
        durationTicks: 34,
      });
    }
  }

  private handleS06AllyDeath(victim: UnitRuntimeState): void {
    if (victim.faction !== 'PLAYER' || !this.ownedSystemIds.includes('S06')) return;
    const evalItem = this.getSystemSlotEvaluations().find((e) => e.systemId === 'S06');
    if (evalItem?.disabledByBoss) return;
    const eff = evalItem?.effectivenessBps ?? BPS_BASE;
    this.runSystemTrigger('S06', 'ON_ALLY_DEATH');

    if (this.currentS06Alignment === 'GOOD_HEAL') {
      const healAmount = Math.max(10, Math.floor((victim.maxHp * 2000 * eff) / (BPS_BASE * BPS_BASE)));
      for (const ally of this.ruleContext.getAliveEntities('PLAYER')) {
        this.ruleContext.healEntity(ally.entityId, healAmount, null);
      }
    } else {
      const dmgAmount = Math.max(10, Math.floor((victim.maxHp * 3000 * eff) / (BPS_BASE * BPS_BASE)));
      for (const enemy of this.ruleContext.getAliveEntities('ENEMY')) {
        const dx = enemy.pos.x - victim.pos.x;
        const dy = enemy.pos.y - victim.pos.y;
        if (dx * dx + dy * dy <= 1600 * 1600) {
          this.ruleContext.dispatchDamage(null, enemy.entityId, dmgAmount, ['AOE', 'NON_DIRECT'], 1);
        }
      }
    }
  }

  private updateAndSaveNarrativeLog(didWin: boolean): void {
    let mostUsed = this.narrativeLog.mostUsedUnit;
    let bestCount = 0;
    for (const [id, count] of this.unitPickStats) {
      if (count > bestCount) {
        bestCount = count;
        mostUsed = id;
      }
    }
    let favoriteOpening = this.narrativeLog.favoriteOpeningUnit ?? null;
    let bestOpeningCount = 0;
    for (const [id, count] of this.openingUnitPickCounts) {
      if (count > bestOpeningCount) {
        bestOpeningCount = count;
        favoriteOpening = id;
      }
    }
    if (!didWin) {
      const cause = this.activeBoss
        ? `败于 ${this.activeBoss.contract.config.name}`
        : `第 ${this.round} 波失守`;
      this.recentDeathCauses = [cause, ...this.recentDeathCauses].slice(0, 6);
    }
    const lastChapterBanner =
      this.activeBoss?.state.chapterBannerText ??
      `《零号切面 · 回合 ${this.round} 复盘：刷新${this.actionRefreshCount}/反杀${this.actionScamHijackCount}/红笔${this.actionRedactionUseCount}》`;

    this.narrativeLog = {
      totalMatches: this.narrativeLog.totalMatches + 1,
      consecutiveLossesToBoss:
        !didWin && this.activeBoss
          ? this.narrativeLog.consecutiveLossesToBoss + 1
          : didWin
            ? 0
            : this.narrativeLog.consecutiveLossesToBoss,
      mostUsedUnit: mostUsed,
      lastDeathCard: !didWin
        ? this.lastPickedCardUnitId ?? this.narrativeLog.lastDeathCard
        : this.narrativeLog.lastDeathCard,
      winRateDeck: didWin ? this.playerArmyRoster.slice(0, 6) : this.narrativeLog.winRateDeck,
      recentDeathCauses: this.recentDeathCauses.slice(),
      favoriteOpeningUnit: favoriteOpening,
      lastChapterBanner,
    };
    this.platform?.setStorage(NARRATIVE_LOG_STORAGE_KEY, this.narrativeLog);
  }

  private buildRuleContext(): RuleContext {
    const engine = this;
    return {
      get tick(): number {
        return engine.currentTick;
      },
      get round(): number {
        return engine.round;
      },
      get mode(): MatchMode {
        return engine.mode;
      },
      get rng(): SeededRNG {
        return engine.rng;
      },
      getEntity(entityId: EntityId): UnitRuntimeState | null {
        return engine.getEntity(entityId);
      },
      getAllEntities(): readonly UnitRuntimeState[] {
        return engine.entities;
      },
      getAliveEntities(faction?: Faction): readonly UnitRuntimeState[] {
        return engine.entities.filter(
          (entity) =>
            entity.lifecycle === 'ALIVE' && (faction === undefined || entity.faction === faction),
        );
      },
      getUnitConfig(unitId: UnitId): UnitConfig | null {
        return engine.unitConfigs.get(unitId) ?? null;
      },
      getZones(type?: ZoneType): readonly ZoneState[] {
        return engine.zones.filter(
          (zone) => (type === undefined || zone.type === type) && isZoneActive(zone, engine.currentTick),
        );
      },
      getZonesAt(pos: Vec2Int, type?: ZoneType): readonly ZoneState[] {
        return engine.zones.filter(
          (zone) =>
            (type === undefined || zone.type === type) &&
            isZoneActive(zone, engine.currentTick) &&
            isInsideZone(pos, zone),
        );
      },
      getFactionSpawnPoint(faction: PlayableFaction): Vec2Int {
        const pt = faction === 'PLAYER' ? PLAYER_SPAWN : ENEMY_SPAWN;
        return { x: pt.x, y: pt.y };
      },
      getActiveSystemCount(faction: PlayableFaction): number {
        if (faction === 'PLAYER') {
          return getActiveSystemCount(
            engine.ownedSystemIds,
            engine.activeBoss?.state.immuneSystemIds ?? [],
          );
        }
        return getActiveSystemCount(engine.enemyOwnedSystemIds, []);
      },
      spawnUnit(req: SpawnRequest): readonly UnitRuntimeState[] {
        const config = engine.unitConfigs.get(req.unitId) ?? PHASE1_UNITS[0];
        const count = Math.max(0, req.count ?? 1);
        const created: UnitRuntimeState[] = [];
        for (let i = 0; i < count; i += 1) {
          const offsetX = count > 1 ? (i % 4) * 320 - 480 : 0;
          const offsetY = count > 1 ? Math.floor(i / 4) * 220 : 0;
          const entity = engine.pool.acquire({
            entityId: engine.nextEntityId,
            unitId: config.id,
            faction: req.faction,
            originalFaction: req.faction,
            tier: req.tierOverride ?? config.tier,
            layer: req.layer ?? 'BATTLEFIELD',
            lifecycle: 'ALIVE',
            pos: {
              x: clampInt(req.pos.x + offsetX, 360, LOGICAL_WIDTH - 360),
              y: clampInt(req.pos.y + offsetY, 2400, 10600),
            },
            vel: { x: 0, y: 0 },
            isMoving: false,
            hp: config.stats.maxHp,
            maxHp: config.stats.maxHp,
            shield: 0,
            attack: config.stats.attack,
            attackRange: config.stats.attackRange,
            attackIntervalTicks: config.stats.attackIntervalTicks,
            moveSpeed: config.stats.moveSpeed,
            collisionRadius: config.stats.collisionRadius,
            powerScore: config.powerScore,
            stackCount: 1,
            timeScaleBps: BPS_BASE,
            nextAttackTick: engine.currentTick + config.stats.attackIntervalTicks,
            spawnTick: engine.currentTick,
            reviveCount: 0,
            reviveCompleteTick: null,
            rewindImmuneUntilTick: 0,
            possessedCount: 0,
            targetEntityId: null,
            statuses: req.initialStatuses
              ? req.initialStatuses.map((s) => ({ ...s, appliedTick: engine.currentTick }))
              : [],
            customCounters: {},
            uiAnchorSlot: req.uiAnchorSlot ?? null,
          });
          engine.nextEntityId += 1;
          engine.entities.push(entity);
          created.push(entity);

          // 同步执行 onSpawn（确保 D02 落地瞬移 + 30 ticks 无敌立刻生效）
          engine.behaviors.get(entity.unitId)?.onSpawn?.(entity, engine.ruleContext);
        }
        return created;
      },
      spawnZone(zone: Omit<ZoneState, 'zoneId' | 'createdTick'>): ZoneState {
        const created: ZoneState = {
          ...zone,
          zoneId: engine.nextZoneId,
          createdTick: engine.currentTick,
        };
        engine.nextZoneId += 1;
        engine.zones.push(created);
        return created;
      },
      applyStatus(
        targetEntityId: EntityId,
        status: Omit<StatusEffectState, 'appliedTick'>,
      ): boolean {
        const target = engine.getEntity(targetEntityId);
        if (!target || target.lifecycle === 'ERASED') return false;
        const applied: StatusEffectState = { ...status, appliedTick: engine.currentTick };
        const existingIdx = target.statuses.findIndex((s) => s.type === applied.type);
        if (existingIdx >= 0) {
          target.statuses[existingIdx] = applied;
        } else {
          target.statuses.push(applied);
        }
        return true;
      },
      removeStatus(targetEntityId: EntityId, type: StatusEffectType): void {
        const target = engine.getEntity(targetEntityId);
        if (!target) return;
        target.statuses = target.statuses.filter((s) => s.type !== type);
      },
      hasStatus(entity: UnitRuntimeState, type: StatusEffectType): boolean {
        return entity.statuses.some(
          (status) =>
            status.type === type &&
            (status.expiresTick < 0 || status.expiresTick > engine.currentTick),
        );
      },
      dispatchDamage(
        sourceEntityId: EntityId | null,
        targetEntityId: EntityId,
        amount: number,
        flags: readonly DamageFlag[],
        propagationDepth: 0 | 1 = 0,
      ): DamageEvent {
        const event: DamageEvent = {
          eventId: engine.nextDamageEventId,
          sourceEntityId,
          targetEntityId,
          originalAmount: amount,
          amount,
          propagationDepth,
          flags: new Set<DamageFlag>(flags),
          cancelled: false,
          convertedToHeal: false,
          tick: engine.currentTick,
        };
        engine.nextDamageEventId += 1;

        return engine.pipeline.resolveDamage(event, engine.ruleContext, {
          getBehavior: (unitId) => engine.behaviors.get(unitId) ?? null,
          getBossContract: (entityId) => engine.getBossInfo(entityId),
          isInEnemyAntiGimmickField: (entity) => engine.isInEnemyAntiGimmickField(entity),
          isReadOnlyBlocked: (entity) => engine.isReadOnlyBlocked(entity),
          isFactionReviveBlocked: (faction) =>
            faction === 'PLAYER' && engine.playerReviveBlockedThisRound,
          isSameTickReviveBlocked: (entityId) => engine.sameTickReviveBlocked.has(entityId),
          recordDamageDealt: (srcId, dmg) => {
            if (dmg > 0) {
              engine.entityHitFlashUntil.set(targetEntityId, engine.currentTick + 5);
            }
            if (srcId === null) return;
            const src = engine.getEntity(srcId);
            if (src && src.faction === 'PLAYER') {
              engine.recordUnitDamage(src.unitId, dmg);
            }
          },
          debtLedger: engine.debtLedger,
          isGuaranteedProcActive: () =>
            Boolean(
              engine.activeBoss &&
                engine.activeBoss.state.stageState === 'ENGAGED' &&
                engine.activeBoss.state.guaranteedProcActive,
            ),
          isNumericCrushActive: (targetEntity) =>
            Boolean(
              engine.activeBoss &&
                engine.activeBoss.state.entityId === targetEntity.entityId &&
                engine.activeBoss.state.numericCrushActive,
            ),
          onInstantRevive: (revived) => {
            engine.handleReviveCompleted(revived);
          },
          onDirectDamageResolved: (victim, actualDamage, flags, ctx) => {
            triggerTwistedNurseConversion(victim, actualDamage, flags, ctx);
          },
          onCriticalDamage: (_src, _victim, ctx) => {
            if (!engine.inChimeNotify) {
              engine.inChimeNotify = true;
              try {
                notifyShatteredChimes(ctx);
              } finally {
                engine.inChimeNotify = false;
              }
            }
          },
          onUnitDied: (victim) => {
            if (victim.tier === 'BOSS' && engine.activeBoss?.state.entityId === victim.entityId) {
              engine.finishCombatRound(true);
              return;
            }
            engine.handleS06AllyDeath(victim);
          },
          onUnitErased: (victim, reason) => {
            engine.ruleContext.emitVisualCue({
              type: 'TEXT_POP',
              pos: { x: victim.pos.x, y: victim.pos.y },
              entityId: victim.entityId,
              text: `存在抹除 (${reason})`,
              durationTicks: 30,
            });
          },
        });
      },
      healEntity(
        targetEntityId: EntityId,
        amount: number,
        _sourceEntityId: EntityId | null,
      ): number {
        const target = engine.getEntity(targetEntityId);
        if (!target || target.lifecycle !== 'ALIVE') return 0;
        const requested = Math.max(0, Math.floor(amount));
        // 迷雾星海·嵌套悖论箱：回血变真伤子房间规则
        if (
          requested > 0 &&
          engine.activeBoss &&
          engine.activeBoss.state.bossId === 'BOSS_PARADOX_BOX' &&
          engine.paradoxBoxController.isInHealToTrueDmgRoom(engine.activeBoss.state, target.pos)
        ) {
          engine.ruleContext.dispatchDamage(
            engine.activeBoss.state.entityId,
            target.entityId,
            requested,
            ['TRUE_DAMAGE', 'NON_DIRECT'],
            1,
          );
          engine.ruleContext.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: target.pos.x, y: target.pos.y },
            entityId: target.entityId,
            text: `回血转真伤 -${requested}`,
            durationTicks: 22,
          });
          return 0;
        }
        if (engine.isReadOnlyBlocked(target)) return 0;
        const healed = Math.min(requested, Math.max(0, target.maxHp - target.hp));
        target.hp += healed;
        return healed;
      },
      eraseEntity(targetEntityId: EntityId, _reason: string): boolean {
        const target = engine.getEntity(targetEntityId);
        if (!target || target.lifecycle === 'ERASED') return false;
        target.hp = 0;
        target.lifecycle = 'ERASED';
        target.reviveCompleteTick = null;
        return true;
      },
      emitScamEvent(event: UIScamEvent): void {
        engine.scamController.emitEvent(event);
      },
      emitVisualCue(cue: Omit<VisualCueEvent, 'cueId' | 'tick'>): void {
        engine.visualCues.push({
          ...cue,
          cueId: engine.nextCueId,
          tick: engine.currentTick,
        });
        engine.nextCueId += 1;
        if (cue.type === 'BOSS_CHAPTER_BANNER' && cue.text) {
          engine.bossChapterBannerUntilTick =
            engine.currentTick + Math.min(Math.max(1, cue.durationTicks), BOSS_CHAPTER_BANNER_MAX_TICKS);
        }
        if (cue.type === 'COUNTER_BANNER' && cue.text) {
          const isHighPriorityBanner =
            cue.text.includes('破窗追击') ||
            cue.text.includes('击退') ||
            cue.text.includes('觉醒') ||
            cue.text.includes('必成反噬') ||
            cue.text.includes('规则对冲自爆') ||
            cue.text.includes('供能桩全部切断') ||
            cue.text.includes('反客为主') ||
            cue.text.includes('公证生效') ||
            cue.text.includes('红笔划掉') ||
            cue.text.includes('化身全破') ||
            cue.text.includes('调频雷达显形') ||
            cue.text.includes('恶魔左轮') ||
            cue.text.includes('双倍锯管') ||
            cue.text.includes('空包赌命') ||
            cue.text.includes('俄罗斯轮盘走火');

          const sourceEntity =
            cue.entityId !== undefined ? engine.getEntity(cue.entityId) : null;
          const isEnemyRoutineBanner =
            !isHighPriorityBanner &&
            sourceEntity !== null &&
            sourceEntity.faction !== 'PLAYER';
          const isNormalThrottled =
            !isHighPriorityBanner &&
            engine.currentTick < engine.lastNormalBannerTick + 24;
          const priorityLocked = engine.currentTick < engine.counterBannerPriorityUntilTick;

          if (!isEnemyRoutineBanner && (isHighPriorityBanner || (!priorityLocked && !isNormalThrottled))) {
            engine.counterBannerText = cue.text;
            engine.counterBannerUntilTick =
              engine.currentTick + Math.max(cue.durationTicks, COUNTER_BANNER_MIN_TICKS);
            if (cue.text.includes('破窗追击')) {
              engine.counterBannerPriorityUntilTick = engine.currentTick + 24;
            }
            if (!isHighPriorityBanner) {
              engine.lastNormalBannerTick = engine.currentTick;
            }
            engine.screenShakeUntilTick = Math.max(
              engine.screenShakeUntilTick,
              engine.currentTick + SCREEN_SHAKE_TICKS,
            );
            engine.hitStopVisualUntilTick = Math.max(
              engine.hitStopVisualUntilTick,
              engine.currentTick + 3,
            );
          }

          const refund = isEnemyRoutineBanner ? 0 : engine.computeCounterRefund(cue.text);
          if (refund > 0 && engine.currentTick >= engine.lastCounterRefundTick + 16) {
            engine.lastCounterRefundTick = engine.currentTick;
            engine.playerDeployEnergy = Math.min(
              DEPLOY_ENERGY_MAX,
              engine.playerDeployEnergy + refund,
            );
            engine.visualCues.push({
              cueId: engine.nextCueId,
              type: 'ENERGY_REFUND',
              tick: engine.currentTick,
              pos: { x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y - 340 },
              text: `⚡ 赚费 +${refund}！`,
              durationTicks: 30,
            });
            engine.nextCueId += 1;
          }

          if (isHighPriorityBanner && !engine.inChimeNotify) {
            engine.inChimeNotify = true;
            try {
              notifyShatteredChimes(engine.ruleContext);
            } finally {
              engine.inChimeNotify = false;
            }
          }
        }
      },
    };
  }
}
