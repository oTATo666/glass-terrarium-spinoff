import type {
  ProsperityRoundMetrics,
  ProsperitySanctionType,
  ProsperityState,
  ProsperityUpdateResult,
} from '@/types';
import { PROSPERITY_MAX } from '@/types';

/** 顺境值拉满后的制裁轮换顺序（按 sanctionsTriggered % 3 确定性轮换） */
export const PROSPERITY_SANCTION_ROTATION: readonly ProsperitySanctionType[] = [
  'DROP_GATE_BOSS',
  'SYSTEM_TAKEOVER_GEESE',
  'HANG_MVP_CORPSE',
];

/** 制裁触发后回落到的安全区间 */
export const PROSPERITY_SANCTION_RESET_VALUE = 25;

const WIN_BASE_GAIN = 8;
const STREAK_BONUS_PER_WIN = 2;
const STREAK_BONUS_CAP = 12;
const CRUSH_BONUS = 10;
const SURVIVING_ADVANTAGE_BASE_BONUS = 5;
const SURVIVING_ADVANTAGE_MAX_EXTRA = 5;
const DEFEAT_DROP = 15;

/** 初始顺境值状态（纯数据，无随机、无时间） */
export function createInitialProsperityState(): ProsperityState {
  return {
    value: 0,
    winStreak: 0,
    sanctionsTriggered: 0,
    lastSanction: 'NONE',
    lastSanctionRound: 0,
  };
}

/**
 * 顺境值回合结算纯函数（不修改入参 state）：
 * - 胜利：基础 +8，连胜每场 +2（上限 +12）；碾压（playerPower > enemyPower * 1.5，全整数比较）额外 +10；
 *   存活兵力占优额外 +5 ~ +10。
 * - 战败：连胜清零，顺境值回落 15（下限 0）。
 * - 更新后 value >= PROSPERITY_MAX(100)：按 sanctionsTriggered % 3 轮换触发制裁，
 *   顺境值重置至 25 并递增 sanctionsTriggered。
 * - delta 为净变化量（nextState.value - state.value），满足 state.value + delta === nextState.value。
 */
export function updateProsperity(
  state: ProsperityState,
  metrics: ProsperityRoundMetrics,
): ProsperityUpdateResult {
  let rawValue = state.value;
  let nextWinStreak = 0;

  if (metrics.didWin) {
    nextWinStreak = state.winStreak + 1;
    let gain = WIN_BASE_GAIN;
    gain += Math.min(STREAK_BONUS_CAP, nextWinStreak * STREAK_BONUS_PER_WIN);
    // 碾压判定：playerPower > enemyPower * 1.5 等价于全整数比较 playerPower * 2 > enemyPower * 3
    if (metrics.playerPower * 2 > metrics.enemyPower * 3) {
      gain += CRUSH_BONUS;
    }
    const survivingAdvantage = metrics.survivingUnits - metrics.enemySurvivingUnits;
    if (survivingAdvantage > 0) {
      gain +=
        SURVIVING_ADVANTAGE_BASE_BONUS +
        Math.min(SURVIVING_ADVANTAGE_MAX_EXTRA, survivingAdvantage);
    }
    rawValue = state.value + gain;
  } else {
    nextWinStreak = 0;
    rawValue = Math.max(0, state.value - DEFEAT_DROP);
  }

  let nextValue = rawValue;
  let sanctionTriggered: ProsperitySanctionType = 'NONE';
  let sanctionsTriggered = state.sanctionsTriggered;
  let lastSanction = state.lastSanction;
  let lastSanctionRound = state.lastSanctionRound;

  if (rawValue >= PROSPERITY_MAX) {
    const rotationIndex = state.sanctionsTriggered % PROSPERITY_SANCTION_ROTATION.length;
    sanctionTriggered = PROSPERITY_SANCTION_ROTATION[rotationIndex];
    sanctionsTriggered = state.sanctionsTriggered + 1;
    lastSanction = sanctionTriggered;
    lastSanctionRound = metrics.round;
    nextValue = PROSPERITY_SANCTION_RESET_VALUE;
  }

  const nextState: ProsperityState = {
    value: nextValue,
    winStreak: nextWinStreak,
    sanctionsTriggered,
    lastSanction,
    lastSanctionRound,
  };

  return {
    nextState,
    delta: nextState.value - state.value,
    sanctionTriggered,
  };
}
