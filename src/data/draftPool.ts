import type {
  CardActionType,
  CardOption,
  DraftContextInput,
  SystemConfig,
  SystemId,
  UnitConfig,
  UnitId,
} from '@/types';
import { DEPLOY_ENERGY_MAX, MAX_SYSTEM_SLOTS } from '@/types';
import { SYSTEM_CONFIGS } from './systems';

/** 三选一卡槽数量上限 */
export const DRAFT_OPTION_COUNT = 3;
/** 缺省 SPAWN 卡部署能量费用 */
const DEFAULT_SPAWN_CARD_COST = 25;
/** DOUBLE 翻倍卡相对基础兵种部署费用的上浮值 */
const DOUBLE_CARD_COST_SURCHARGE = 20;
/** DRAW_SYSTEM 残缺系统卡部署能量费用 */
const SYSTEM_CARD_COST = 35;
/** 高回合阈值：round >= 3 时允许出现 DRAW_SYSTEM 抽系统卡 */
export const DRAFT_HIGH_ROUND_THRESHOLD = 3;
/** 低心数阈值：heartsRemaining <= 2 时允许出现 DRAW_SYSTEM 抽系统卡 */
export const DRAFT_LOW_HEARTS_THRESHOLD = 2;
/** 场上同兵种数量达到该值时允许出现 DOUBLE 翻倍卡 */
export const DRAFT_DOUBLE_MIN_BOARD_COUNT = 2;

/** 从出战卡池（deckUnitIds）解析可抽取兵种：排除 bannedUnitIds 与 draftWeight <= 0 的衍生物 */
function resolveUnitPool(input: DraftContextInput): UnitConfig[] {
  const banned = new Set<UnitId>(input.bannedUnitIds);
  const seen = new Set<UnitId>();
  const pool: UnitConfig[] = [];

  const pushIfEligible = (unitId: UnitId): void => {
    if (seen.has(unitId)) return;
    seen.add(unitId);
    if (banned.has(unitId)) return;
    const config = input.unitConfigs.get(unitId);
    if (!config) return;
    if (config.draftWeight <= 0) return;
    pool.push(config);
  };

  if (input.deckUnitIds.length > 0) {
    for (const unitId of input.deckUnitIds) pushIfEligible(unitId);
  } else {
    // 卡组为空时按 ID 升序兜底，保证跨端确定性
    const allIds = Array.from(input.unitConfigs.keys()).sort();
    for (const unitId of allIds) pushIfEligible(unitId);
  }
  return pool;
}

/** 尚未装备的残缺系统（按 SYSTEM_CONFIGS 固定顺序） */
function resolveAvailableSystems(input: DraftContextInput): SystemConfig[] {
  const owned = new Set<SystemId>(input.ownedSystemIds);
  return SYSTEM_CONFIGS.filter((system) => !owned.has(system.id));
}

function makeCardId(
  round: number,
  slotIndex: number,
  actionType: CardActionType,
  targetId: UnitId | SystemId,
): string {
  return `card-r${round}-s${slotIndex}-${actionType.toLowerCase()}-${targetId}`;
}

function buildSpawnCard(input: DraftContextInput, slotIndex: number, config: UnitConfig): CardOption {
  const spawnCount = Math.max(1, Math.floor(config.baseSpawnCount));
  return {
    cardId: makeCardId(input.round, slotIndex, 'SPAWN', config.id),
    actionType: 'SPAWN',
    unitId: config.id,
    systemId: null,
    title: config.name,
    subtitle: `${config.role} · 兵力 +${spawnCount}`,
    spawnCount,
    powerScore: config.powerScore * spawnCount,
    isBlackedOut: false,
    dodgeRemaining: 0,
    cost: config.deployCost ?? DEFAULT_SPAWN_CARD_COST,
    spriteId: config.spriteId ?? config.id,
  };
}

function buildDoubleCard(
  input: DraftContextInput,
  slotIndex: number,
  config: UnitConfig,
  boardCount: number,
): CardOption {
  return {
    cardId: makeCardId(input.round, slotIndex, 'DOUBLE', config.id),
    actionType: 'DOUBLE',
    unitId: config.id,
    systemId: null,
    title: `${config.name} 翻倍`,
    subtitle: `场上 ${boardCount} 只 → ${boardCount * 2} 只`,
    spawnCount: boardCount,
    powerScore: config.powerScore * boardCount,
    isBlackedOut: false,
    dodgeRemaining: 0,
    cost: Math.min(
      DEPLOY_ENERGY_MAX,
      (config.deployCost ?? DEFAULT_SPAWN_CARD_COST) + DOUBLE_CARD_COST_SURCHARGE,
    ),
    spriteId: config.spriteId ?? config.id,
  };
}

function buildSystemCard(
  input: DraftContextInput,
  slotIndex: number,
  system: SystemConfig,
): CardOption {
  return {
    cardId: makeCardId(input.round, slotIndex, 'DRAW_SYSTEM', system.id),
    actionType: 'DRAW_SYSTEM',
    unitId: null,
    systemId: system.id,
    title: system.name,
    subtitle: `残缺系统 · ${system.positiveSummary}`,
    spawnCount: 0,
    powerScore: 0,
    isBlackedOut: false,
    dodgeRemaining: 0,
    cost: SYSTEM_CARD_COST,
    spriteId: null,
  };
}

/**
 * 三选一卡池抽取纯函数：固定返回最多 3 张不同选项。
 * - 仅在出战卡池内抽取，排除 bannedUnitIds 与 draftWeight <= 0 的衍生物（D01_MINION）。
 * - 兵种抽取严格调用 input.rng.pickWeighted（权重 = draftWeight），无任何原生随机。
 * - 始终覆盖 SPAWN；场上同兵种 >= 2 时可出现 DOUBLE；
 *   高回合（round >= 3）或心数 <= 2 且已装备系统 < 3 槽时可出现 DRAW_SYSTEM。
 * - cardId 由 round + 槽位索引 + 行动类型 + 目标 ID 确定性生成。
 */
export function generateDraftOptions(input: DraftContextInput): readonly CardOption[] {
  const pool = resolveUnitPool(input);
  const availableSystems = resolveAvailableSystems(input);

  const canDrawSystem =
    (input.round >= DRAFT_HIGH_ROUND_THRESHOLD ||
      input.heartsRemaining <= DRAFT_LOW_HEARTS_THRESHOLD) &&
    input.ownedSystemIds.length < MAX_SYSTEM_SLOTS &&
    availableSystems.length > 0;

  const doublable = pool.filter(
    (config) => (input.currentBoardCounts[config.id] ?? 0) >= DRAFT_DOUBLE_MIN_BOARD_COUNT,
  );
  const canDouble = doublable.length > 0;

  // 槽位行动编排：0 号槽固定 SPAWN；其后优先 DOUBLE、DRAW_SYSTEM，不足 3 张再用 SPAWN 补齐
  const plan: CardActionType[] = [];
  if (pool.length > 0) plan.push('SPAWN');
  if (canDouble) plan.push('DOUBLE');
  if (canDrawSystem) plan.push('DRAW_SYSTEM');
  while (plan.length < DRAFT_OPTION_COUNT && pool.length > 0) {
    plan.push('SPAWN');
  }

  const remainingPool = pool.slice();
  const remainingDoublable = doublable.slice();
  const remainingSystems = availableSystems.slice();
  const cards: CardOption[] = [];

  for (const actionType of plan) {
    if (cards.length >= DRAFT_OPTION_COUNT) break;

    if (actionType === 'SPAWN') {
      if (remainingPool.length === 0) continue;
      const picked = input.rng.pickWeighted(remainingPool, (config) => config.draftWeight);
      const pickedIndex = remainingPool.indexOf(picked);
      if (pickedIndex >= 0) remainingPool.splice(pickedIndex, 1);
      cards.push(buildSpawnCard(input, cards.length, picked));
    } else if (actionType === 'DOUBLE') {
      if (remainingDoublable.length === 0) continue;
      const picked = input.rng.pickWeighted(remainingDoublable, (config) => config.draftWeight);
      const pickedIndex = remainingDoublable.indexOf(picked);
      if (pickedIndex >= 0) remainingDoublable.splice(pickedIndex, 1);
      const boardCount = input.currentBoardCounts[picked.id] ?? 0;
      cards.push(buildDoubleCard(input, cards.length, picked, boardCount));
    } else if (actionType === 'DRAW_SYSTEM') {
      if (remainingSystems.length === 0) continue;
      const picked = input.rng.pick(remainingSystems);
      const pickedIndex = remainingSystems.indexOf(picked);
      if (pickedIndex >= 0) remainingSystems.splice(pickedIndex, 1);
      cards.push(buildSystemCard(input, cards.length, picked));
    }
  }

  return cards;
}
