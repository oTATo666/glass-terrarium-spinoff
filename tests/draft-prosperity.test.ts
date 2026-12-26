import { describe, expect, it } from 'vitest';
import type {
  DraftContextInput,
  ProsperityRoundMetrics,
  ProsperityState,
} from '@/types';
import { DEPLOY_ENERGY_MAX, PROSPERITY_MAX } from '@/types';
import {
  PIXEL_SPRITE_MAP,
  SYSTEM_CONFIGS,
  UNIT_CONFIG_MAP,
  createInitialProsperityState,
  generateDraftOptions,
  updateProsperity,
} from '@/data';
import {
  PROSPERITY_SANCTION_RESET_VALUE,
  PROSPERITY_SANCTION_ROTATION,
} from '@/data/prosperity';
import { createTestRng } from './helpers/testRng';

const BASE_DECK: readonly string[] = ['A01', 'A02', 'B01', 'C02', 'D01', 'D02'];

function makeDraftInput(overrides: Partial<DraftContextInput> = {}): DraftContextInput {
  const base: DraftContextInput = {
    round: 1,
    mode: 'PVP_DUEL',
    deckUnitIds: BASE_DECK,
    unitConfigs: UNIT_CONFIG_MAP,
    currentBoardCounts: {},
    heartsRemaining: 4,
    ownedSystemIds: [],
    bannedUnitIds: [],
    prosperityValue: 0,
    rng: createTestRng(20261226),
  };
  return { ...base, ...overrides };
}

function makeWinMetrics(overrides: Partial<ProsperityRoundMetrics> = {}): ProsperityRoundMetrics {
  const base: ProsperityRoundMetrics = {
    round: 1,
    didWin: true,
    playerPower: 1000,
    enemyPower: 1000,
    survivingUnits: 3,
    enemySurvivingUnits: 3,
    triggeredUIScamCount: 0,
  };
  return { ...base, ...overrides };
}

describe('DS-P1-03 三选一卡池抽取算法', () => {
  it('同一 seed 下输出 100% 一致，最多 3 张且 cardId 互不相同', () => {
    const first = generateDraftOptions(makeDraftInput({ rng: createTestRng(12345) }));
    const second = generateDraftOptions(makeDraftInput({ rng: createTestRng(12345) }));

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(3);
    const cardIds = first.map((card) => card.cardId);
    expect(new Set(cardIds).size).toBe(cardIds.length);
    expect(first.some((card) => card.actionType === 'SPAWN')).toBe(true);
    for (const [index, card] of first.entries()) {
      expect(card.cardId).toContain(`r1-s${index}-`);
    }
  });

  it('永不包含 D01_MINION 与 bannedUnitIds，且所有兵种卡均来自出战卡池', () => {
    const allowed = ['A02', 'B01', 'D01', 'D02'];
    const banned = ['A01', 'C02'];
    for (let seed = 1; seed <= 30; seed += 1) {
      const options = generateDraftOptions(
        makeDraftInput({
          round: 5,
          heartsRemaining: 1,
          deckUnitIds: ['A01', 'A02', 'B01', 'C02', 'D01', 'D01_MINION', 'D02'],
          bannedUnitIds: banned,
          currentBoardCounts: { A02: 3, B01: 2, D01: 2 },
          rng: createTestRng(seed),
        }),
      );
      expect(options.length).toBeGreaterThan(0);
      for (const option of options) {
        expect(option.unitId).not.toBe('D01_MINION');
        if (option.unitId !== null) {
          expect(banned).not.toContain(option.unitId);
          expect(allowed).toContain(option.unitId);
        }
        if (option.actionType === 'DRAW_SYSTEM') {
          expect(option.unitId).toBeNull();
          expect(option.systemId).not.toBeNull();
        } else {
          expect(option.unitId).not.toBeNull();
          expect(option.systemId).toBeNull();
        }
      }
    }
  });

  it('场上某兵种已有 >= 2 只时出现 DOUBLE 翻倍卡', () => {
    const options = generateDraftOptions(
      makeDraftInput({
        round: 1,
        heartsRemaining: 4,
        currentBoardCounts: { D01: 2 },
        rng: createTestRng(5),
      }),
    );
    const doubleCard = options.find((card) => card.actionType === 'DOUBLE');
    expect(doubleCard).toBeDefined();
    expect(doubleCard?.unitId).toBe('D01');
    expect(doubleCard?.spawnCount).toBe(2);
    expect(options.some((card) => card.actionType === 'SPAWN')).toBe(true);
  });

  it('高回合或心数 <= 2 且系统槽未满时出现 DRAW_SYSTEM；条件不满足或槽满时不出现', () => {
    const highRound = generateDraftOptions(
      makeDraftInput({ round: 3, heartsRemaining: 4, rng: createTestRng(9) }),
    );
    expect(highRound.some((card) => card.actionType === 'DRAW_SYSTEM')).toBe(true);

    const lowHearts = generateDraftOptions(
      makeDraftInput({ round: 1, heartsRemaining: 2, rng: createTestRng(9) }),
    );
    expect(lowHearts.some((card) => card.actionType === 'DRAW_SYSTEM')).toBe(true);

    const notEligible = generateDraftOptions(
      makeDraftInput({ round: 2, heartsRemaining: 4, rng: createTestRng(9) }),
    );
    expect(notEligible.some((card) => card.actionType === 'DRAW_SYSTEM')).toBe(false);

    const fullSlots = generateDraftOptions(
      makeDraftInput({
        round: 4,
        heartsRemaining: 1,
        ownedSystemIds: ['S01', 'S02', 'S03'],
        rng: createTestRng(9),
      }),
    );
    expect(fullSlots.some((card) => card.actionType === 'DRAW_SYSTEM')).toBe(false);

    const withOwned = generateDraftOptions(
      makeDraftInput({
        round: 3,
        heartsRemaining: 4,
        ownedSystemIds: ['S01'],
        rng: createTestRng(11),
      }),
    );
    const systemCard = withOwned.find((card) => card.actionType === 'DRAW_SYSTEM');
    expect(systemCard).toBeDefined();
    expect(systemCard?.systemId).not.toBe('S01');
    expect(systemCard?.systemId).not.toBeNull();
    expect(SYSTEM_CONFIGS.map((system) => system.id)).toContain(systemCard?.systemId);
  });
});

describe('DS-P15-02 实时派兵卡牌费用与像素头像字段', () => {
  it('每张卡片均包含合法整数 cost（<= DEPLOY_ENERGY_MAX），兵种卡带合法 spriteId，系统卡为 null', () => {
    const scenarios: readonly DraftContextInput[] = [
      makeDraftInput({ round: 1, heartsRemaining: 4, rng: createTestRng(11) }),
      makeDraftInput({
        round: 1,
        heartsRemaining: 4,
        currentBoardCounts: { D01: 2, A02: 3 },
        rng: createTestRng(22),
      }),
      makeDraftInput({ round: 3, heartsRemaining: 4, rng: createTestRng(33) }),
      makeDraftInput({
        round: 4,
        heartsRemaining: 1,
        ownedSystemIds: ['S01'],
        currentBoardCounts: { A01: 2, B01: 2 },
        rng: createTestRng(44),
      }),
    ];

    let sawSpawn = false;
    let sawDouble = false;
    let sawSystem = false;

    for (const scenario of scenarios) {
      const options = generateDraftOptions(scenario);
      expect(options.length).toBeGreaterThan(0);
      for (const card of options) {
        expect(Number.isInteger(card.cost), `${card.cardId}.cost`).toBe(true);
        const cost = card.cost ?? -1;
        expect(cost, `${card.cardId}.cost 下限`).toBeGreaterThanOrEqual(0);
        expect(cost, `${card.cardId}.cost 上限`).toBeLessThanOrEqual(DEPLOY_ENERGY_MAX);

        if (card.actionType === 'DRAW_SYSTEM') {
          sawSystem = true;
          expect(card.spriteId, `${card.cardId}.spriteId`).toBeNull();
          expect(cost, `${card.cardId}.cost 固定 35`).toBe(35);
        } else {
          expect(card.unitId).not.toBeNull();
          const unit = UNIT_CONFIG_MAP.get(card.unitId ?? '');
          expect(unit, `${card.cardId} 对应兵种配置`).toBeDefined();
          const expectedSpriteId = unit?.spriteId ?? unit?.id ?? '';
          expect(card.spriteId, `${card.cardId}.spriteId`).toBe(expectedSpriteId);
          expect(PIXEL_SPRITE_MAP.has(card.spriteId ?? ''), `${card.cardId} 像素点阵存在`).toBe(true);

          if (card.actionType === 'SPAWN') {
            sawSpawn = true;
            expect(cost, `${card.cardId} SPAWN 费用`).toBe(unit?.deployCost ?? 25);
          } else if (card.actionType === 'DOUBLE') {
            sawDouble = true;
            expect(cost, `${card.cardId} DOUBLE 费用上浮`).toBeGreaterThan(unit?.deployCost ?? 25);
            expect(cost, `${card.cardId} DOUBLE 费用上限`).toBeLessThanOrEqual(DEPLOY_ENERGY_MAX);
          }
        }
      }
    }

    expect(sawSpawn).toBe(true);
    expect(sawDouble).toBe(true);
    expect(sawSystem).toBe(true);
  });
});

describe('DS-P1-03 顺境值公式', () => {
  it('初始状态正确且 updateProsperity 为纯函数（不修改入参 state）', () => {
    const initial = createInitialProsperityState();
    expect(initial).toEqual({
      value: 0,
      winStreak: 0,
      sanctionsTriggered: 0,
      lastSanction: 'NONE',
      lastSanctionRound: 0,
    });

    const frozen: ProsperityState = Object.freeze({ ...initial });
    const snapshotBefore = JSON.stringify(frozen);
    const result = updateProsperity(frozen, makeWinMetrics());

    expect(JSON.stringify(frozen)).toBe(snapshotBefore);
    expect(result.nextState).not.toBe(frozen);
    expect(result.nextState.value).toBeGreaterThan(frozen.value);
    expect(result.nextState.winStreak).toBe(1);
    expect(result.delta).toBe(result.nextState.value - frozen.value);
    expect(result.sanctionTriggered).toBe('NONE');
    expect(result.nextState.value).toBeLessThan(PROSPERITY_MAX);
  });

  it('连胜 / 碾压 / 存活兵力优势均抬高顺境值，战败适度回落且下限为 0', () => {
    const base = createInitialProsperityState();
    const plainWin = updateProsperity(base, makeWinMetrics());
    const crushWin = updateProsperity(base, makeWinMetrics({ playerPower: 1600, enemyPower: 1000 }));
    const survivingWin = updateProsperity(
      base,
      makeWinMetrics({ survivingUnits: 6, enemySurvivingUnits: 1 }),
    );

    expect(plainWin.nextState.value).toBeGreaterThan(0);
    expect(crushWin.nextState.value).toBeGreaterThan(plainWin.nextState.value);
    expect(survivingWin.nextState.value).toBeGreaterThan(plainWin.nextState.value);

    // 连胜越多，单回合加成越高
    const plainWinGain = plainWin.nextState.value - base.value;
    const streak2 = updateProsperity(plainWin.nextState, makeWinMetrics({ round: 2 }));
    expect(streak2.nextState.winStreak).toBe(2);
    expect(streak2.nextState.value - plainWin.nextState.value).toBeGreaterThan(plainWinGain);

    // 战败：连胜清零、顺境值回落
    const lost = updateProsperity(streak2.nextState, makeWinMetrics({ round: 3, didWin: false }));
    expect(lost.nextState.winStreak).toBe(0);
    expect(lost.nextState.value).toBeLessThan(streak2.nextState.value);
    expect(lost.nextState.value).toBeGreaterThanOrEqual(0);
    expect(lost.sanctionTriggered).toBe('NONE');

    // 下限为 0
    const atZero = updateProsperity(base, makeWinMetrics({ didWin: false }));
    expect(atZero.nextState.value).toBe(0);
    expect(atZero.delta).toBe(0);
  });

  it('连胜推满顺境值必然触发制裁，按轮换顺序回落至 25 并递增 sanctionsTriggered', () => {
    let state = createInitialProsperityState();
    const triggered: string[] = [];
    const triggeredRounds: number[] = [];

    for (let round = 1; round <= 30 && triggered.length < 4; round += 1) {
      const prevValue = state.value;
      const result = updateProsperity(state, makeWinMetrics({ round }));
      state = result.nextState;
      expect(state.value).toBeGreaterThanOrEqual(0);
      expect(state.value).toBeLessThanOrEqual(PROSPERITY_MAX);
      expect(result.delta).toBe(state.value - prevValue);

      if (result.sanctionTriggered !== 'NONE') {
        triggered.push(result.sanctionTriggered);
        triggeredRounds.push(round);
        expect(state.value).toBe(PROSPERITY_SANCTION_RESET_VALUE);
        expect(state.lastSanction).toBe(result.sanctionTriggered);
        expect(state.lastSanctionRound).toBe(round);
        expect(state.sanctionsTriggered).toBe(triggered.length);
      }
    }

    expect(triggered).toEqual([
      'DROP_GATE_BOSS',
      'SYSTEM_TAKEOVER_GEESE',
      'HANG_MVP_CORPSE',
      'DROP_GATE_BOSS',
    ]);
    expect(PROSPERITY_SANCTION_ROTATION).toEqual([
      'DROP_GATE_BOSS',
      'SYSTEM_TAKEOVER_GEESE',
      'HANG_MVP_CORPSE',
    ]);
    expect(triggeredRounds.length).toBe(4);
  });
});

describe('测试用 SeededRNG（mulberry32）', () => {
  it('getState / setState 可精确恢复随机序列', () => {
    const rng = createTestRng(424242);
    rng.next();
    rng.next();
    rng.nextInt(1, 100);
    const snapshot = rng.getState();
    expect(snapshot.algorithm).toBe('mulberry32');
    expect(snapshot.seed).toBe(424242);
    expect(snapshot.callCount).toBe(3);

    const after = [rng.next(), rng.nextInt(1, 100), rng.chanceBps(5000) ? 1 : 0];

    const restored = createTestRng(1);
    restored.setState(snapshot);
    const replay = [restored.next(), restored.nextInt(1, 100), restored.chanceBps(5000) ? 1 : 0];
    expect(replay).toEqual(after);
    expect(restored.getState()).toEqual(rng.getState());
  });

  it('pickWeighted 按权重确定性抽取且不修改原数组，shuffle 返回新数组', () => {
    const items = [
      { id: 'a', weight: 0 },
      { id: 'b', weight: 3 },
      { id: 'c', weight: 1 },
    ];
    const snapshot = items.map((item) => ({ ...item }));

    const rngA = createTestRng(99);
    const rngB = createTestRng(99);
    const picksA = Array.from({ length: 20 }, () => rngA.pickWeighted(items, (item) => item.weight).id);
    const picksB = Array.from({ length: 20 }, () => rngB.pickWeighted(items, (item) => item.weight).id);

    expect(picksA).toEqual(picksB);
    expect(picksA).not.toContain('a');
    expect(items).toEqual(snapshot);

    const original = [1, 2, 3, 4, 5];
    const shuffled = createTestRng(7).shuffle(original);
    expect(original).toEqual([1, 2, 3, 4, 5]);
    expect(shuffled).toHaveLength(original.length);
    expect(shuffled.slice().sort((x, y) => x - y)).toEqual(original);
  });
});
