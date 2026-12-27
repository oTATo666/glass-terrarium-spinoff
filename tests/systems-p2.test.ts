import { describe, expect, it } from 'vitest';
import type {
  SystemBehavior,
  SystemEffectContext,
  SystemId,
  SystemRuntimeState,
  UnitId,
} from '@/types';
import { BPS_BASE } from '@/types';
import {
  COLLECTIBLE_UNITS,
  SYSTEM_BEHAVIOR_MAP,
  SYSTEM_BEHAVIORS,
  SYSTEM_CONFIG_MAP,
  UNIT_CONFIG_MAP,
  validateDeck,
} from '@/data';
import { createTestRng } from './helpers/testRng';

interface SystemContextOverrides {
  readonly round?: number;
  readonly tick?: number;
  readonly seed?: number;
  readonly effectivenessBps?: number;
  readonly state?: Partial<SystemRuntimeState>;
  readonly playerDeckUnitIds?: readonly UnitId[];
  readonly enemyDeckUnitIds?: readonly UnitId[];
  readonly playerPowerEstimate?: number;
  readonly enemyPowerEstimate?: number;
  readonly inheritedPassiveLabel?: string | null;
}

function makeSystemContext(
  systemId: SystemId,
  overrides: SystemContextOverrides = {},
): SystemEffectContext {
  const state: SystemRuntimeState = {
    systemId,
    equippedRound: 1,
    triggersUsed: 0,
    lockedUntilRound: 0,
    weakenedByConflict: false,
    ...overrides.state,
  };
  return {
    round: overrides.round ?? 1,
    tick: overrides.tick ?? 0,
    ownerFaction: 'PLAYER',
    rng: createTestRng(overrides.seed ?? 1),
    effectivenessBps: overrides.effectivenessBps ?? BPS_BASE,
    state,
    playerDeckUnitIds: overrides.playerDeckUnitIds ?? ['A01', 'B01', 'C02', 'D01'],
    enemyDeckUnitIds: overrides.enemyDeckUnitIds ?? ['A05', 'B04', 'C03', 'E02'],
    playerPowerEstimate: overrides.playerPowerEstimate ?? 1000,
    enemyPowerEstimate: overrides.enemyPowerEstimate ?? 800,
    inheritedPassiveLabel: overrides.inheritedPassiveLabel,
  };
}

function getBehavior(systemId: SystemId): SystemBehavior {
  const behavior = SYSTEM_BEHAVIOR_MAP.get(systemId);
  if (!behavior) {
    throw new Error(`SystemBehavior 缺失：${systemId}`);
  }
  return behavior;
}

const LATE_SUMMON_POOL: readonly UnitId[] = ['A06', 'B05', 'B06', 'C05', 'C06', 'D05', 'D06'];
const WEAKENED_SUMMON_POOL: readonly UnitId[] = ['A03', 'A04', 'B03', 'D03', 'D04'];
const STEALABLE_BUFF_POOL: readonly string[] = [
  'BUFF_HASTE',
  'INVINCIBLE',
  'HP_LOCKED',
  'CAUSAL_INVERTED',
];

describe('DS-P2-04 残缺系统确定性效果触发器 S01 ~ S08', () => {
  it('注册表完整：8 个触发器对应 S01 ~ S08，且均带非空触发阶段', () => {
    expect(SYSTEM_BEHAVIORS).toHaveLength(8);
    for (let i = 1; i <= 8; i += 1) {
      const id = `S0${i}`;
      const behavior = getBehavior(id);
      expect(behavior.systemId).toBe(id);
      expect(behavior.triggerPhases.length).toBeGreaterThan(0);
      expect(SYSTEM_CONFIG_MAP.has(id)).toBe(true);
    }
  });

  it('S01 每日情报：偷看 2 张互不相同的对手牌（1 真 1 假），冲突削弱后降为 1 张，空牌池不触发', () => {
    const full = getBehavior('S01').trigger(makeSystemContext('S01', { seed: 7 }));
    expect(full.triggered).toBe(true);
    expect(full.peekedEnemyUnitIds).toHaveLength(2);
    expect(new Set(full.peekedEnemyUnitIds).size).toBe(2);
    for (const unitId of full.peekedEnemyUnitIds ?? []) {
      expect(['A05', 'B04', 'C03', 'E02']).toContain(unitId);
    }
    expect(full.summaryText).toContain('偷看到 2 张对手牌');
    expect(full.summaryText).toContain('含 1 张诱饵');
    expect(full.drawbackText).toBe(SYSTEM_CONFIG_MAP.get('S01')?.drawbackSummary);

    // 同 seed 同输入完全确定性复现
    const replay = getBehavior('S01').trigger(makeSystemContext('S01', { seed: 7 }));
    expect(replay).toEqual(full);

    // 对手牌池为空时退回己方牌池
    const fallback = getBehavior('S01').trigger(
      makeSystemContext('S01', {
        seed: 7,
        enemyDeckUnitIds: [],
        playerDeckUnitIds: ['A01', 'B01', 'C02'],
      }),
    );
    expect(fallback.triggered).toBe(true);
    expect(fallback.peekedEnemyUnitIds).toHaveLength(2);
    expect(new Set(fallback.peekedEnemyUnitIds).size).toBe(2);
    for (const unitId of fallback.peekedEnemyUnitIds ?? []) {
      expect(['A01', 'B01', 'C02']).toContain(unitId);
    }

    // 冲突削弱 5000 bps：偷看数量减半向下取整（2 -> 1）
    const weakened = getBehavior('S01').trigger(
      makeSystemContext('S01', { seed: 7, effectivenessBps: 5000 }),
    );
    expect(weakened.triggered).toBe(true);
    expect(weakened.peekedEnemyUnitIds).toHaveLength(1);
    expect(weakened.summaryText).toContain('冲突削弱至 5000 bps');

    const empty = getBehavior('S01').trigger(
      makeSystemContext('S01', {
        seed: 7,
        enemyDeckUnitIds: [],
        playerDeckUnitIds: [],
      }),
    );
    expect(empty.triggered).toBe(false);
    expect(empty.peekedEnemyUnitIds).toHaveLength(0);
    expect(empty.summaryText).toContain('未偷看到任何情报');
  });

  it('S02 打卡签到：白嫖 3 名额外兵力 + 1 次额外选牌，代价始终为对手下回合 +1500 bps 伤害', () => {
    const full = getBehavior('S02').trigger(makeSystemContext('S02', { seed: 11 }));
    expect(full.triggered).toBe(true);
    expect(full.extraDraftCount).toBe(1);
    expect(full.bonusSpawnUnitIds).toHaveLength(3);
    for (const unitId of full.bonusSpawnUnitIds ?? []) {
      expect(['A01', 'B01', 'C02', 'D01']).toContain(unitId);
    }
    expect(full.enemyNextRoundDamageBonusBps).toBe(1500);
    expect(full.drawbackText).toContain('+15%');

    const replay = getBehavior('S02').trigger(makeSystemContext('S02', { seed: 11 }));
    expect(replay).toEqual(full);

    const weakened = getBehavior('S02').trigger(
      makeSystemContext('S02', { seed: 11, effectivenessBps: 5000 }),
    );
    expect(weakened.triggered).toBe(true);
    expect(weakened.bonusSpawnUnitIds).toHaveLength(1);
    expect(weakened.extraDraftCount).toBe(0);
    // 代价不随冲突削弱而减少
    expect(weakened.enemyNextRoundDamageBonusBps).toBe(1500);
    expect(weakened.summaryText).toContain('冲突削弱至 5000 bps');

    const emptyDeck = getBehavior('S02').trigger(
      makeSystemContext('S02', { seed: 11, playerDeckUnitIds: [] }),
    );
    expect(emptyDeck.triggered).toBe(true);
    expect(emptyDeck.bonusSpawnUnitIds).toHaveLength(0);
    expect(emptyDeck.extraDraftCount).toBe(1);
  });

  it('S03 残缺模拟器：满效给出与战力对比一致的必中推演，冲突削弱后按缺失比例确定性失真', () => {
    const win = getBehavior('S03').trigger(
      makeSystemContext('S03', { seed: 3, playerPowerEstimate: 1200, enemyPowerEstimate: 800 }),
    );
    expect(win.triggered).toBe(true);
    expect(win.simulatedOutcome).toBe('WIN');
    expect(win.summaryText).toContain('推演结果「胜」');

    const lose = getBehavior('S03').trigger(
      makeSystemContext('S03', { seed: 3, playerPowerEstimate: 500, enemyPowerEstimate: 900 }),
    );
    expect(lose.simulatedOutcome).toBe('LOSE');
    expect(lose.summaryText).toContain('推演结果「负」');

    const equal = getBehavior('S03').trigger(
      makeSystemContext('S03', { seed: 3, playerPowerEstimate: 900, enemyPowerEstimate: 900 }),
    );
    expect(equal.simulatedOutcome).toBe('WIN');

    // 冲突削弱下同 seed 结果完全一致，且跨 seed 会确定性出现胜负两种失真
    const weakenedA = getBehavior('S03').trigger(
      makeSystemContext('S03', {
        seed: 9,
        effectivenessBps: 5000,
        playerPowerEstimate: 5000,
        enemyPowerEstimate: 1000,
      }),
    );
    const weakenedB = getBehavior('S03').trigger(
      makeSystemContext('S03', {
        seed: 9,
        effectivenessBps: 5000,
        playerPowerEstimate: 5000,
        enemyPowerEstimate: 1000,
      }),
    );
    expect(weakenedB).toEqual(weakenedA);
    expect(weakenedA.summaryText).toContain('冲突削弱至 5000 bps');

    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const result = getBehavior('S03').trigger(
        makeSystemContext('S03', {
          seed,
          effectivenessBps: 5000,
          playerPowerEstimate: 5000,
          enemyPowerEstimate: 1000,
        }),
      );
      expect(['WIN', 'LOSE']).toContain(result.simulatedOutcome);
      outcomes.add(result.simulatedOutcome ?? '');
    }
    expect(outcomes.has('WIN')).toBe(true);
    expect(outcomes.has('LOSE')).toBe(true);
  });

  it('S04 阴间聊天群：偷 1 个强力 Buff 并曝光己方 1 张牌；冲突削弱后偷取失败但仍曝光底牌', () => {
    const full = getBehavior('S04').trigger(makeSystemContext('S04', { seed: 5 }));
    expect(full.triggered).toBe(true);
    expect(full.stolenBuffType).not.toBeNull();
    expect(STEALABLE_BUFF_POOL).toContain(full.stolenBuffType);
    expect(['A01', 'B01', 'C02', 'D01']).toContain(full.exposedOwnUnitId);
    expect(full.summaryText).toContain('成功偷取 1 个强力 Buff');

    const replay = getBehavior('S04').trigger(makeSystemContext('S04', { seed: 5 }));
    expect(replay).toEqual(full);

    const weakened = getBehavior('S04').trigger(
      makeSystemContext('S04', { seed: 5, effectivenessBps: 5000 }),
    );
    expect(weakened.stolenBuffType).toBeNull();
    expect(['A01', 'B01', 'C02', 'D01']).toContain(weakened.exposedOwnUnitId);
    expect(weakened.summaryText).toContain('偷取失败');
    expect(weakened.summaryText).toContain('冲突削弱至 5000 bps');

    const emptyDeck = getBehavior('S04').trigger(
      makeSystemContext('S04', { seed: 5, playerDeckUnitIds: [] }),
    );
    expect(emptyDeck.stolenBuffType).not.toBeNull();
    expect(emptyDeck.exposedOwnUnitId).toBeNull();
  });

  it('S05 深蓝透支加点：同一兵种本回合战力 ×2，下回合强制休眠；冲突削弱后倍率减半为 ×1', () => {
    const full = getBehavior('S05').trigger(makeSystemContext('S05', { seed: 13 }));
    expect(full.triggered).toBe(true);
    expect(full.boostedUnitId).not.toBeNull();
    expect(full.boostedUnitId).toBe(full.sleepNextRoundUnitId);
    expect(['A01', 'B01', 'C02', 'D01']).toContain(full.boostedUnitId);
    expect(full.summaryText).toContain('×2.00');
    expect(full.summaryText).toContain(`指定「${full.boostedUnitId}」`);
    expect(full.summaryText).toContain('下回合强制休眠');

    const replay = getBehavior('S05').trigger(makeSystemContext('S05', { seed: 13 }));
    expect(replay).toEqual(full);

    const weakened = getBehavior('S05').trigger(
      makeSystemContext('S05', { seed: 13, effectivenessBps: 5000 }),
    );
    expect(weakened.boostedUnitId).toBe(weakened.sleepNextRoundUnitId);
    expect(weakened.summaryText).toContain('×1.00');
    expect(weakened.summaryText).toContain('冲突削弱至 5000 bps');

    const emptyDeck = getBehavior('S05').trigger(
      makeSystemContext('S05', { seed: 13, playerDeckUnitIds: [] }),
    );
    expect(emptyDeck.boostedUnitId).toBeNull();
    expect(emptyDeck.sleepNextRoundUnitId).toBeNull();
    expect(emptyDeck.summaryText).toContain('无可加点兵种');
  });

  it('S06 善恶双面切换：按 tick / 100 奇偶确定性切换 GOOD_HEAL 与 EVIL_EXPLODE，并按效率缩放百分比', () => {
    const expectMode = (
      tick: number,
      mode: 'GOOD_HEAL' | 'EVIL_EXPLODE',
      effectivenessBps = BPS_BASE,
    ) => {
      const result = getBehavior('S06').trigger(
        makeSystemContext('S06', { seed: 1, tick, effectivenessBps }),
      );
      expect(result.triggered).toBe(true);
      expect(result.alignmentMode).toBe(mode);
      return result;
    };

    expect(expectMode(0, 'GOOD_HEAL').summaryText).toContain('当前为善面');
    expect(expectMode(0, 'GOOD_HEAL').summaryText).toContain('20%');
    expect(expectMode(99, 'GOOD_HEAL').alignmentMode).toBe('GOOD_HEAL');
    expect(expectMode(100, 'EVIL_EXPLODE').summaryText).toContain('当前为恶面');
    expect(expectMode(100, 'EVIL_EXPLODE').summaryText).toContain('30%');
    expect(expectMode(199, 'EVIL_EXPLODE').alignmentMode).toBe('EVIL_EXPLODE');
    expect(expectMode(200, 'GOOD_HEAL').alignmentMode).toBe('GOOD_HEAL');
    expect(expectMode(300, 'EVIL_EXPLODE').alignmentMode).toBe('EVIL_EXPLODE');
    expect(expectMode(-5, 'GOOD_HEAL').alignmentMode).toBe('GOOD_HEAL');

    const weakenedGood = expectMode(0, 'GOOD_HEAL', 5000);
    expect(weakenedGood.summaryText).toContain('10%');
    expect(weakenedGood.summaryText).toContain('冲突削弱至 5000 bps');
    const weakenedEvil = expectMode(100, 'EVIL_EXPLODE', 5000);
    expect(weakenedEvil.summaryText).toContain('15%');
  });

  it('S07 前辈遗言：首次继承上局被动，第二次触发自毁并扣士气 1，第三次起不再触发', () => {
    const first = getBehavior('S07').trigger(
      makeSystemContext('S07', {
        state: { triggersUsed: 0 },
        inheritedPassiveLabel: '红绿灯处刑回响',
      }),
    );
    expect(first.triggered).toBe(true);
    expect(first.selfDestructed).toBe(false);
    expect(first.moraleDelta).toBe(0);
    expect(first.summaryText).toContain('继承上局战败者被动「红绿灯处刑回响」');
    expect(first.summaryText).toContain('第 1/2 次触发');

    const fallbackLabel = getBehavior('S07').trigger(
      makeSystemContext('S07', { state: { triggersUsed: 0 }, inheritedPassiveLabel: null }),
    );
    expect(fallbackLabel.summaryText).toContain('上局战败者·残响被动');

    const second = getBehavior('S07').trigger(
      makeSystemContext('S07', {
        state: { triggersUsed: 1 },
        inheritedPassiveLabel: '红绿灯处刑回响',
      }),
    );
    expect(second.triggered).toBe(true);
    expect(second.selfDestructed).toBe(true);
    expect(second.moraleDelta).toBe(-1);
    expect(second.summaryText).toContain('当场自毁');
    expect(second.summaryText).toContain('士气 -1');

    const third = getBehavior('S07').trigger(
      makeSystemContext('S07', {
        state: { triggersUsed: 2 },
        inheritedPassiveLabel: '红绿灯处刑回响',
      }),
    );
    expect(third.triggered).toBe(false);
    expect(third.selfDestructed).toBe(false);
    expect(third.moraleDelta).toBe(0);
    expect(third.summaryText).toContain('触发次数已耗尽');
  });

  it('S08 因果典当行：满效召唤高阶后期池兵种，冲突削弱后退化到中前期池，均禁己方复活', () => {
    const full = getBehavior('S08').trigger(makeSystemContext('S08', { seed: 17 }));
    expect(full.triggered).toBe(true);
    expect(full.bonusSpawnUnitIds).toHaveLength(1);
    expect(LATE_SUMMON_POOL).toContain(full.bonusSpawnUnitIds?.[0]);
    expect(full.blockOwnReviveThisRound).toBe(true);
    expect(full.summaryText).toContain('随机高阶后期兵种');
    expect(full.summaryText).toContain('禁复活');

    const replay = getBehavior('S08').trigger(makeSystemContext('S08', { seed: 17 }));
    expect(replay).toEqual(full);

    const weakened = getBehavior('S08').trigger(
      makeSystemContext('S08', { seed: 17, effectivenessBps: 5000 }),
    );
    expect(weakened.triggered).toBe(true);
    expect(weakened.bonusSpawnUnitIds).toHaveLength(1);
    expect(WEAKENED_SUMMON_POOL).toContain(weakened.bonusSpawnUnitIds?.[0]);
    expect(weakened.blockOwnReviveThisRound).toBe(true);
    expect(weakened.summaryText).toContain('退化中前期兵种');
    expect(weakened.summaryText).toContain('冲突削弱至 5000 bps');

    const zeroEff = getBehavior('S08').trigger(
      makeSystemContext('S08', { seed: 17, effectivenessBps: 0 }),
    );
    expect(zeroEff.triggered).toBe(true);
    expect(zeroEff.bonusSpawnUnitIds).toHaveLength(0);
    expect(zeroEff.blockOwnReviveThisRound).toBe(true);
    expect(zeroEff.summaryText).toContain('未能召唤兵种');
    expect(zeroEff.summaryText).toContain('仍被禁复活');
  });
});

describe('DS-P2-05 出战卡组校验纯函数 validateDeck', () => {
  const unlockedAll: readonly UnitId[] = COLLECTIBLE_UNITS.map((unit) => unit.id);
  const baseDeck: readonly UnitId[] = ['A01', 'A02', 'B01', 'C02'];

  it('4 ~ 6 张已解锁可收集兵种通过校验（Phase 1 与 Phase 2 混编）', () => {
    expect(validateDeck(baseDeck, unlockedAll, UNIT_CONFIG_MAP)).toEqual({
      valid: true,
      reason: null,
      count: 4,
    });

    const sixDeck: readonly UnitId[] = ['A03', 'A04', 'B02', 'D04', 'E03', 'E05'];
    expect(validateDeck(sixDeck, unlockedAll, UNIT_CONFIG_MAP)).toEqual({
      valid: true,
      reason: null,
      count: 6,
    });
  });

  it('数量边界：3 张与 7 张均被拒绝并返回张数', () => {
    const tooFew = validateDeck(['A01', 'A02', 'B01'], unlockedAll, UNIT_CONFIG_MAP);
    expect(tooFew.valid).toBe(false);
    expect(tooFew.count).toBe(3);
    expect(tooFew.reason).toContain('4~6');
    expect(tooFew.reason).toContain('当前 3 张');

    const tooMany = validateDeck(
      ['A01', 'A02', 'B01', 'C02', 'D01', 'D04', 'E02'],
      unlockedAll,
      UNIT_CONFIG_MAP,
    );
    expect(tooMany.valid).toBe(false);
    expect(tooMany.count).toBe(7);
    expect(tooMany.reason).toContain('4~6');

    const zero = validateDeck([], unlockedAll, UNIT_CONFIG_MAP);
    expect(zero.valid).toBe(false);
    expect(zero.count).toBe(0);
  });

  it('重复兵种：拒绝并对重复 ID 报错', () => {
    const duplicated = validateDeck(['A01', 'A01', 'B01', 'C02'], unlockedAll, UNIT_CONFIG_MAP);
    expect(duplicated.valid).toBe(false);
    expect(duplicated.reason).toContain('重复');
    expect(duplicated.reason).toContain('A01');
  });

  it('未知兵种与不可收集衍生物（D01_MINION）均不可编入', () => {
    const unknownId = 'Z99' as UnitId;
    const unknown = validateDeck(
      ['A01', 'A02', 'B01', unknownId],
      [...unlockedAll, unknownId],
      UNIT_CONFIG_MAP,
    );
    expect(unknown.valid).toBe(false);
    expect(unknown.reason).toContain('不可编入卡组');
    expect(unknown.reason).toContain(unknownId);

    expect(UNIT_CONFIG_MAP.get('D01_MINION')?.draftWeight).toBe(0);
    const derivative = validateDeck(
      ['A01', 'A02', 'B01', 'D01_MINION'],
      [...unlockedAll, 'D01_MINION'],
      UNIT_CONFIG_MAP,
    );
    expect(derivative.valid).toBe(false);
    expect(derivative.reason).toContain('不可编入卡组');
    expect(derivative.reason).toContain('D01_MINION');
  });

  it('未解锁兵种：拒绝并指明尚未解锁', () => {
    const lockedOut = unlockedAll.filter((id) => id !== 'C02');
    const locked = validateDeck(baseDeck, lockedOut, UNIT_CONFIG_MAP);
    expect(locked.valid).toBe(false);
    expect(locked.reason).toContain('C02');
    expect(locked.reason).toContain('尚未解锁');

    const emptyUnlocked = validateDeck(baseDeck, [], UNIT_CONFIG_MAP);
    expect(emptyUnlocked.valid).toBe(false);
    expect(emptyUnlocked.reason).toContain('尚未解锁');
  });
});
