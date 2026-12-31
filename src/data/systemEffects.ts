import type {
  SeededRNG,
  StatusEffectType,
  SystemBehavior,
  SystemEffectContext,
  SystemEffectResult,
  SystemId,
  UnitId,
} from '@/types';
import { BPS_BASE } from '@/types';
import { SYSTEM_CONFIG_MAP } from './systems';

/** S04 可偷取的强力增益池（确定性顺序） */
const STEALABLE_BUFF_POOL: readonly StatusEffectType[] = [
  'BUFF_HASTE',
  'INVINCIBLE',
  'HP_LOCKED',
  'CAUSAL_INVERTED',
];

/** S08 完整效果随机召唤的高阶后期兵种池（LATE，确定性升序） */
const LATE_SUMMON_POOL: readonly UnitId[] = [
  'A06',
  'B05',
  'B06',
  'C05',
  'C06',
  'D05',
  'D06',
];

/** S08 被冲突削弱时退化召唤的中前期兵种池 */
const WEAKENED_SUMMON_POOL: readonly UnitId[] = ['A03', 'A04', 'B03', 'D03', 'D04'];

function readParam(systemId: SystemId, key: string, fallback: number): number {
  const value = SYSTEM_CONFIG_MAP.get(systemId)?.params[key];
  return typeof value === 'number' ? value : fallback;
}

function drawbackOf(systemId: SystemId): string {
  return SYSTEM_CONFIG_MAP.get(systemId)?.drawbackSummary ?? '';
}

/** 冲突削弱系数归一化到 [0, 10000] */
function normalizedEffectiveness(ctx: SystemEffectContext): number {
  return Math.max(0, Math.min(BPS_BASE, ctx.effectivenessBps));
}

/** 按 effectivenessBps 衰减正整数收益（5000 即减半向下取整） */
function scalePositiveCount(base: number, effectivenessBps: number): number {
  if (base <= 0) return 0;
  return Math.max(0, Math.floor((base * effectivenessBps) / BPS_BASE));
}

function pickOrNull<T>(rng: SeededRNG, items: readonly T[]): T | null {
  if (items.length === 0) return null;
  return rng.pick(items);
}

function weakenSuffix(effectivenessBps: number): string {
  return effectivenessBps < BPS_BASE ? `（冲突削弱至 ${effectivenessBps} bps）` : '';
}

const S01_DAILY_INTEL: SystemBehavior = {
  systemId: 'S01',
  triggerPhases: ['PRE_DRAFT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const requested = readParam('S01', 'peekCardCount', 2);
    const peekCount = Math.max(1, scalePositiveCount(requested, eff));
    const pool = ctx.enemyDeckUnitIds.length > 0 ? ctx.enemyDeckUnitIds : ctx.playerDeckUnitIds;
    const peeked: UnitId[] = [];
    for (let i = 0; i < peekCount && pool.length > 0; i += 1) {
      const candidate = ctx.rng.pick(pool);
      if (peeked.length > 0 && peeked[0] === candidate && pool.length > 1) {
        // 优先保证两张展示卡互不相同（1 真 1 假），确定性取下一张
        const index = pool.indexOf(candidate);
        peeked.push(pool[(index + 1) % pool.length]);
      } else {
        peeked.push(candidate);
      }
    }
    const fakeCount = peeked.length > 1 ? 1 : 0;
    return {
      triggered: peeked.length > 0,
      summaryText:
        peeked.length > 0
          ? `每日情报：偷看到 ${peeked.length} 张对手牌（含 ${fakeCount} 张诱饵，不标注真伪）${weakenSuffix(eff)}`
          : `每日情报：对手牌池为空，本轮未偷看到任何情报${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S01'),
      peekedEnemyUnitIds: peeked,
    };
  },
};

const S02_CHECKIN: SystemBehavior = {
  systemId: 'S02',
  triggerPhases: ['PRE_COMBAT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const bonusCount = scalePositiveCount(readParam('S02', 'bonusUnitCount', 3), eff);
    const extraDraftCount = scalePositiveCount(readParam('S02', 'extraDraftCount', 1), eff);
    const enemyBonusBps = readParam('S02', 'enemyDamageBonusBps', 1500);
    const bonusSpawnUnitIds: UnitId[] = [];
    if (ctx.playerDeckUnitIds.length > 0) {
      for (let i = 0; i < bonusCount; i += 1) {
        bonusSpawnUnitIds.push(ctx.rng.pick(ctx.playerDeckUnitIds));
      }
    }
    return {
      triggered: true,
      summaryText: `打卡签到：白嫖 ${bonusSpawnUnitIds.length} 名额外兵力与 ${extraDraftCount} 次额外选牌${weakenSuffix(eff)}`,
      drawbackText: `每签 1 次，对手下回合全队伤害 +${(enemyBonusBps / 100).toFixed(0)}%（${enemyBonusBps} bps）。`,
      extraDraftCount,
      bonusSpawnUnitIds,
      enemyNextRoundDamageBonusBps: enemyBonusBps,
    };
  },
};

const S03_BROKEN_SIMULATOR: SystemBehavior = {
  systemId: 'S03',
  triggerPhases: ['PRE_COMBAT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const trueOutcome: 'WIN' | 'LOSE' =
      ctx.playerPowerEstimate >= ctx.enemyPowerEstimate ? 'WIN' : 'LOSE';
    let simulatedOutcome = trueOutcome;
    if (eff < BPS_BASE) {
      // 冲突削弱后模拟器失真：按 (10000 - eff) 的确定性概率给出相反结果
      const distortBps = BPS_BASE - eff;
      if (ctx.rng.chanceBps(distortBps)) {
        simulatedOutcome = trueOutcome === 'WIN' ? 'LOSE' : 'WIN';
      }
    }
    return {
      triggered: true,
      summaryText: `残缺模拟器：推演结果「${simulatedOutcome === 'WIN' ? '胜' : '负'}」，不提供过程且消耗资源不返还${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S03'),
      simulatedOutcome,
    };
  },
};

const S04_UNDERWORLD_CHAT: SystemBehavior = {
  systemId: 'S04',
  triggerPhases: ['PRE_DRAFT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const stealCount = scalePositiveCount(readParam('S04', 'stealBuffCount', 1), eff);
    const stolenBuffType =
      stealCount > 0 ? (pickOrNull(ctx.rng, STEALABLE_BUFF_POOL) as StatusEffectType | null) : null;
    const exposedOwnUnitId = pickOrNull(ctx.rng, ctx.playerDeckUnitIds);
    return {
      triggered: true,
      summaryText:
        stolenBuffType !== null
          ? `阴间聊天群：成功偷取 1 个强力 Buff「${stolenBuffType}」，但己方核心牌已暴露${weakenSuffix(eff)}`
          : `阴间聊天群：冲突削弱导致偷取失败，但己方核心牌仍被暴露${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S04'),
      exposedOwnUnitId,
      stolenBuffType,
    };
  },
};

const S05_OVERDRAFT: SystemBehavior = {
  systemId: 'S05',
  triggerPhases: ['PRE_COMBAT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const baseMultiplier = readParam('S05', 'powerMultiplierBps', 20000);
    const effectiveMultiplierBps = Math.floor((baseMultiplier * eff) / BPS_BASE);
    const target = pickOrNull(ctx.rng, ctx.playerDeckUnitIds);
    return {
      triggered: true,
      summaryText:
        target !== null
          ? `深蓝透支加点：指定「${target}」本回合战力 ×${(effectiveMultiplierBps / 10000).toFixed(2)}，代价是下回合强制休眠${weakenSuffix(eff)}`
          : `深蓝透支加点：己方牌池为空，本轮无可加点兵种${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S05'),
      boostedUnitId: target,
      boostedPowerMultiplierBps: effectiveMultiplierBps,
      sleepNextRoundUnitId: target,
    };
  },
};

const S06_ALIGNMENT_FLIP: SystemBehavior = {
  systemId: 'S06',
  triggerPhases: ['ON_ALLY_DEATH', 'ON_TICK'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const flipIntervalTicks = Math.max(1, readParam('S06', 'flipIntervalTicks', 100));
    const phaseIndex = Math.floor(Math.max(0, ctx.tick) / flipIntervalTicks);
    const alignmentMode: 'GOOD_HEAL' | 'EVIL_EXPLODE' =
      phaseIndex % 2 === 0 ? 'GOOD_HEAL' : 'EVIL_EXPLODE';
    const healBps = Math.floor((readParam('S06', 'goodHealBps', 2000) * eff) / BPS_BASE);
    const evilDamageBps = Math.floor((readParam('S06', 'evilDamageBps', 3000) * eff) / BPS_BASE);
    return {
      triggered: true,
      summaryText:
        alignmentMode === 'GOOD_HEAL'
          ? `善恶双面切换：当前为善面，友军阵亡时按 ${(healBps / 100).toFixed(0)}% 为队友回血${weakenSuffix(eff)}`
          : `善恶双面切换：当前为恶面，友军阵亡时按 ${(evilDamageBps / 100).toFixed(0)}% 爆炸伤敌（可能误伤队友）${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S06'),
      alignmentMode,
    };
  },
};

const S07_LAST_WORDS: SystemBehavior = {
  systemId: 'S07',
  triggerPhases: ['ROUND_END'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const maxTriggers = readParam('S07', 'maxTriggersPerMatch', 2);
    const selfDestructAt = readParam('S07', 'selfDestructTriggerCount', 2);
    const moraleLoss = readParam('S07', 'moraleLoss', 1);
    const nextUse = ctx.state.triggersUsed + 1;
    if (nextUse > maxTriggers) {
      return {
        triggered: false,
        summaryText: '前辈遗言：本局触发次数已耗尽，晴天娃娃陷入沉默。',
        drawbackText: drawbackOf('S07'),
        selfDestructed: false,
        moraleDelta: 0,
      };
    }
    const inheritedLabel = ctx.inheritedPassiveLabel ?? '上局战败者·残响被动';
    const selfDestructed = nextUse >= selfDestructAt;
    if (selfDestructed) {
      return {
        triggered: true,
        summaryText: `前辈遗言：第 ${nextUse} 次触发已达上限，继承「${inheritedLabel}」后晴天娃娃当场自毁，士气 -${moraleLoss}。`,
        drawbackText: drawbackOf('S07'),
        selfDestructed: true,
        moraleDelta: -moraleLoss,
      };
    }
    return {
      triggered: true,
      summaryText: `前辈遗言：继承上局战败者被动「${inheritedLabel}」（第 ${nextUse}/${maxTriggers} 次触发）。`,
      drawbackText: drawbackOf('S07'),
      selfDestructed: false,
      moraleDelta: 0,
    };
  },
};

const S08_CAUSAL_PAWN: SystemBehavior = {
  systemId: 'S08',
  triggerPhases: ['PRE_COMBAT'],
  trigger(ctx: SystemEffectContext): SystemEffectResult {
    const eff = normalizedEffectiveness(ctx);
    const baseSummonCount = readParam('S08', 'summonCount', 1);
    let summonPool: readonly UnitId[] = [];
    if (eff >= BPS_BASE) {
      summonPool = LATE_SUMMON_POOL;
    } else if (eff > 0) {
      summonPool = WEAKENED_SUMMON_POOL;
    }
    const summonCount = eff > 0 ? Math.max(1, scalePositiveCount(baseSummonCount, eff)) : 0;
    const bonusSpawnUnitIds: UnitId[] = [];
    for (let i = 0; i < summonCount; i += 1) {
      const picked = pickOrNull(ctx.rng, summonPool);
      if (picked !== null) bonusSpawnUnitIds.push(picked);
    }
    return {
      triggered: true,
      summaryText:
        bonusSpawnUnitIds.length > 0
          ? `因果典当行：召唤 ${bonusSpawnUnitIds.length} 只${eff >= BPS_BASE ? '随机高阶后期兵种' : '退化中前期兵种'}（${bonusSpawnUnitIds.join('、')}），本回合己方全员禁复活${weakenSuffix(eff)}`
          : `因果典当行：冲突削弱过度，本轮未能召唤兵种，但己方仍被禁复活${weakenSuffix(eff)}`,
      drawbackText: drawbackOf('S08'),
      bonusSpawnUnitIds,
      blockOwnReviveThisRound: true,
    };
  },
};

/** 8 大残缺系统（S01 ~ S08）确定性效果触发器清单 */
export const SYSTEM_BEHAVIORS: readonly SystemBehavior[] = [
  S01_DAILY_INTEL,
  S02_CHECKIN,
  S03_BROKEN_SIMULATOR,
  S04_UNDERWORLD_CHAT,
  S05_OVERDRAFT,
  S06_ALIGNMENT_FLIP,
  S07_LAST_WORDS,
  S08_CAUSAL_PAWN,
];

/** 残缺系统 ID → 效果触发器只读索引表 */
export const SYSTEM_BEHAVIOR_MAP: ReadonlyMap<SystemId, SystemBehavior> = new Map<
  SystemId,
  SystemBehavior
>(SYSTEM_BEHAVIORS.map((behavior): [SystemId, SystemBehavior] => [behavior.systemId, behavior]));
