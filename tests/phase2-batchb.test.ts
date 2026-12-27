import { describe, expect, it } from 'vitest';
import { BattleEngine, MetaProfileStore, PLAYER_BASE_POS } from '@/core';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';

describe('Phase 2 Batch B：3 大表层 Boss（两阶段撤退→幕间破窗→进化返场）', () => {
  it('BOSS_BRANCH 坏档枯枝：P1 坏档捞尸+锚锁 → 幕间破窗震落 → P2 强制重抽 2 张手牌 → 击破胜利', () => {
    const engine = new BattleEngine({ seed: 8001 });
    engine.startScenario('BOSS_BRANCH');
    const boss = engine.getActiveBossState()!;
    expect(boss.maxPhases).toBe(2);
    expect(boss.currentPhaseIndex).toBe(1);
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'B04',
      'E06',
      'A05',
    ]);

    // 放 1 名阵亡敌军与 1 名我方主力，验证 P1 捞尸与挂锚点
    const ctx = engine.getRuleContext();
    const [deadEnemy] = ctx.spawnUnit({ unitId: 'A01', faction: 'ENEMY', pos: { x: 4500, y: 5000 } });
    ctx.dispatchDamage(null, deadEnemy.entityId, 99999, ['DIRECT'], 0);
    expect(deadEnemy.lifecycle).toBe('DEAD');

    const [hero] = ctx.spawnUnit({ unitId: 'D01', faction: 'PLAYER', pos: { x: 4500, y: 7800 } });
    hero.maxHp = 999999;
    hero.hp = 999999;
    hero.attack = 0;

    for (let i = 0; i < 72; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(deadEnemy.lifecycle).toBe('ALIVE');
    expect(ctx.hasStatus(hero, 'SOUL_ANCHORED')).toBe(true);

    // 击穿 P1 → 撤退返 +30 能量 → 幕间破窗震落 → P2 强制重抽前 2 张手牌
    const initialCardIds = engine.getRenderSnapshot().hud.draftCards.map((c) => c.cardId);
    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(boss.stageState).toBe('RETREATING');
    for (let i = 0; i < 25 && boss.stageState !== 'INTERMISSION'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.stageState).toBe('INTERMISSION');
    const wps = engine.getRenderSnapshot().hud.domeWeakpoints ?? [];
    expect(wps).toHaveLength(2);
    expect(wps.every((w) => w.pos.y === 6900)).toBe(true);
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[0].weakpointId, tick: engine.tick });
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[1].weakpointId, tick: engine.tick });

    for (let i = 0; i < 30 && boss.stageState !== 'ENGAGED'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.currentPhaseIndex).toBe(2);
    expect(boss.stageState).toBe('ENGAGED');
    const afterCardIds = engine.getRenderSnapshot().hud.draftCards.map((c) => c.cardId);
    expect(afterCardIds[0]).not.toBe(initialCardIds[0]);
    expect(afterCardIds[1]).not.toBe(initialCardIds[1]);

    // 击破 P2 胜利
    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getRenderSnapshot().settlement?.didWin).toBe(true);
  });

  it('BOSS_TYRANT 堵门暴君：P1 铺 GRAVITY_PULL 拉人 → 幕间破窗 → P2 零帧夺舍前排（A05 领域可防）', () => {
    const engine = new BattleEngine({ seed: 8002 });
    engine.startScenario('BOSS_TYRANT');
    const boss = engine.getActiveBossState()!;
    expect(boss.maxPhases).toBe(2);
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'A06',
      'C04',
      'A01',
    ]);

    const ctx = engine.getRuleContext();
    const [frontline] = ctx.spawnUnit({ unitId: 'D01', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    frontline.maxHp = 999999;
    frontline.hp = 999999;
    frontline.attack = 0;
    frontline.moveSpeed = 0;

    for (let i = 0; i < 22; i += 1) engine.stepTick();
    expect(ctx.getZones('GRAVITY_PULL').length).toBeGreaterThanOrEqual(1);

    // 打穿 P1 → 幕间破窗 → P2 返场夺舍 frontline
    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    for (let i = 0; i < 25 && boss.stageState !== 'INTERMISSION'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    const wps = engine.getRenderSnapshot().hud.domeWeakpoints ?? [];
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[0].weakpointId, tick: engine.tick });
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[1].weakpointId, tick: engine.tick });
    for (let i = 0; i < 30 && boss.stageState !== 'ENGAGED'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.currentPhaseIndex).toBe(2);
    expect(frontline.faction).toBe('ENEMY');
    expect(
      engine
        .getRenderSnapshot()
        .visualCues.some((cue) => cue.type === 'POSSESSION_SWAP' && cue.text === '零帧夺舍！'),
    ).toBe(true);

    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getRenderSnapshot().settlement?.didWin).toBe(true);
  });

  it('BOSS_LOOM 因果织布机：P1 挂 CAUSAL_DEBT → 打空触发 3 秒回溯与债务结算 → P2 击破胜利', () => {
    const engine = new BattleEngine({ seed: 8003 });
    engine.startScenario('BOSS_LOOM');
    const boss = engine.getActiveBossState()!;
    expect(boss.maxPhases).toBe(2);
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'D06',
      'E06',
      'B03',
    ]);

    const ctx = engine.getRuleContext();
    const [tank] = ctx.spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: PLAYER_BASE_POS.x, y: 8000 },
    });
    tank.maxHp = 99999;
    tank.hp = 99999;
    tank.attack = 0;
    tank.moveSpeed = 0;

    for (let i = 0; i < 62; i += 1) engine.stepTick();
    expect(ctx.hasStatus(tank, 'CAUSAL_DEBT')).toBe(true);

    // 给 tank 记入生前伤害，击破 P1 时触发局部回溯并结算债务
    ctx.dispatchDamage(null, tank.entityId, 500, ['DIRECT'], 0);
    const hpBeforeRewind = tank.hp;
    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(boss.stageState).toBe('RETREATING');
    expect(tank.hp).toBeLessThanOrEqual(hpBeforeRewind);
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('倒转 3 秒');

    for (let i = 0; i < 25 && boss.stageState !== 'INTERMISSION'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    const wps = engine.getRenderSnapshot().hud.domeWeakpoints ?? [];
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[0].weakpointId, tick: engine.tick });
    engine.dispatchCommand({ type: 'CRACK_DOME_WEAKPOINT', weakpointId: wps[1].weakpointId, tick: engine.tick });
    for (let i = 0; i < 30 && boss.stageState !== 'ENGAGED'; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.currentPhaseIndex).toBe(2);
    ctx.dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getRenderSnapshot().settlement?.didWin).toBe(true);
  });
});

describe('Phase 2 Batch B：MetaProfileStore 与自定义卡组接线', () => {
  it('默认 6 张卡组合法；拒绝 3 张 / 7 张 / 重复 / D01_MINION；合法 4~6 张写入引擎并持久化', () => {
    const platform = createDouyinMockAdapter();
    const store = new MetaProfileStore(platform);
    expect(store.getState().unlockedUnitIds).toHaveLength(30);
    expect(store.getState().selectedDeckUnitIds).toHaveLength(6);

    expect(store.setSelectedDeck(['A01', 'A02', 'B01']).valid).toBe(false);
    expect(
      store.setSelectedDeck(['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'B01']).valid,
    ).toBe(false);
    expect(store.setSelectedDeck(['A01', 'A01', 'A02', 'B01']).valid).toBe(false);
    expect(store.setSelectedDeck(['A01', 'A02', 'B01', 'D01_MINION']).valid).toBe(false);

    const ok = store.setSelectedDeck(['A05', 'B04', 'C04', 'E01']);
    expect(ok.valid).toBe(true);

    const engine = new BattleEngine({
      seed: 8010,
      platform,
      deckUnitIds: store.getState().selectedDeckUnitIds,
    });
    expect(engine.getDeckUnitIds()).toEqual(['A05', 'B04', 'C04', 'E01']);
    expect(engine.setDeckUnitIds(['A01', 'A02'])).toBe(false);
    expect(engine.setDeckUnitIds(['A01', 'A02', 'C03', 'E02', 'D06'])).toBe(true);
    expect(engine.getDeckUnitIds()).toEqual(['A01', 'A02', 'C03', 'E02', 'D06']);

    // 验证平台持久化恢复
    const reloaded = new MetaProfileStore(platform);
    expect(reloaded.getState().selectedDeckUnitIds).toEqual(['A05', 'B04', 'C04', 'E01']);
  });

  it('recordBossEncounter / recordMatchOutcome 正确累计死亡并解锁陈列室与废案碎片墙', () => {
    const platform = createDouyinMockAdapter();
    const store = new MetaProfileStore(platform);
    store.recordBossEncounter('BOSS_BRANCH');
    expect(store.getState().encounteredBossIds).toContain('BOSS_BRANCH');

    for (let i = 0; i < 5; i += 1) {
      store.recordMatchOutcome({
        didWin: false,
        exhibitId: i === 0 ? 'EXHIBIT_02' : null,
        narrativeLog: store.getState().narrativeLog,
      });
    }
    const state = store.getState();
    expect(state.totalDeaths).toBe(5);
    expect(state.unlockedExhibitIds).toContain('EXHIBIT_02');
    expect(state.unlockedFragmentIds).toContain('FRAGMENT_01');
  });
});
