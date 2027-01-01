import { describe, expect, it } from 'vitest';
import {
  BattleEngine,
  CausalDebtLedger,
  EntityPool,
  PLAYER_BASE_POS,
  TemporalBuffer,
  mergeOverflowUnits,
} from '@/core';
import { UNIT_CONFIG_MAP } from '@/data';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';
import {
  BASE_MAX_HP,
  DEPLOY_ENERGY_INITIAL,
  DEPLOY_ENERGY_MAX,
  DEPLOY_ENERGY_REGEN_NUMERATOR,
  DEPLOY_OVERHEAT_MAX_STACKS,
} from '@/types';

describe('确定性主循环与重放', () => {
  it('同 seed + 同指令序列运行 200 ticks 快照 100% 一致', () => {
    const run = () => {
      const engine = new BattleEngine({
        seed: 777777,
        scenario: 'PVP_STANDARD',
        platform: createDouyinMockAdapter(),
      });
      const cards = engine.getRenderSnapshot().hud.draftCards;
      expect(cards.length).toBeGreaterThan(0);
      engine.dispatchCommand({ type: 'SELECT_CARD', cardId: cards[0].cardId, tick: engine.tick });
      for (let i = 0; i < 200; i += 1) {
        engine.stepTick();
      }
      return engine.getRenderSnapshot();
    };

    const a = run();
    const b = run();
    expect(a.tick).toBe(200);
    expect(a.hud).toEqual(b.hud);
    expect(a.entities).toEqual(b.entities);
    expect(a.zones).toEqual(b.zones);
  });
});

describe('8 阶段规则拦截链（RulePipeline）', () => {
  it('REDLINE 穿透无敌、锁血、无坐标态并彻底 ERASED', () => {
    const engine = new BattleEngine({ seed: 101 });
    engine.startScenario('BOSS_HIVE');
    const ctx = engine.getRuleContext();
    const [unit] = ctx.spawnUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 4500, y: 9000 } });
    ctx.applyStatus(unit.entityId, {
      type: 'INVINCIBLE',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    ctx.applyStatus(unit.entityId, {
      type: 'HP_LOCKED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    ctx.applyStatus(unit.entityId, {
      type: 'UNCOORDINATED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });

    const event = ctx.dispatchDamage(null, unit.entityId, 99999, ['REDLINE'], 0);
    expect(event.cancelled).toBe(true);
    expect(event.cancelReason).toBe('ABSOLUTE_REDLINE_ERASED');
    expect(unit.lifecycle).toBe('ERASED');
    expect(unit.hp).toBe(0);
  });

  it('A05 维度保安禁花活领域破除 D02 无敌，并在进场时直接抹除大范围内 C03 分身群', () => {
    const engine = new BattleEngine({ seed: 202, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();
    const [camper] = ctx.spawnUnit({ unitId: 'D02', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });
    // 将 D02 拉回领域内
    camper.pos.x = 4600;
    camper.pos.y = 8100;
    const [goose1] = ctx.spawnUnit({ unitId: 'C03', faction: 'ENEMY', pos: { x: 4500, y: 8200 } });
    const [goose2] = ctx.spawnUnit({ unitId: 'C03', faction: 'ENEMY', pos: { x: 5800, y: 8000 } });
    expect(ctx.hasStatus(camper, 'INVINCIBLE')).toBe(true);

    // 维度保安进场：剥除 D02 无敌、瞬间抹除 2600 半径内全部 C03 并弹出反制横幅
    const [guard] = ctx.spawnUnit({ unitId: 'A05', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    expect(ctx.hasStatus(camper, 'INVINCIBLE')).toBe(false);
    expect(goose1.lifecycle).toBe('ERASED');
    expect(goose2.lifecycle).toBe('ERASED');
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.counterBannerText).toContain('维度封禁');
    expect(snap.hud.screenShakeTicks).toBeGreaterThan(0);

    const dmg = ctx.dispatchDamage(guard.entityId, camper.entityId, 200, ['DIRECT'], 0);
    expect(dmg.cancelled).toBe(false);
    expect(camper.hp).toBe(camper.maxHp - 200);
  });

  it('CAUSAL_INVERTED（Stage 3）严格早于 A02 镜面反伤（Stage 5），且双 A02 不死循环', () => {
    const engine = new BattleEngine({ seed: 303 });
    const ctx = engine.getRuleContext();
    const [attacker] = ctx.spawnUnit({ unitId: 'A02', faction: 'PLAYER', pos: { x: 3000, y: 8000 } });
    const [defender] = ctx.spawnUnit({ unitId: 'A02', faction: 'ENEMY', pos: { x: 3500, y: 8000 } });

    // 先验证因果倒置短路反伤
    defender.hp = 1000;
    ctx.applyStatus(attacker.entityId, {
      type: 'CAUSAL_INVERTED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const inverted = ctx.dispatchDamage(attacker.entityId, defender.entityId, 300, ['DIRECT'], 0);
    expect(inverted.convertedToHeal).toBe(true);
    expect(defender.hp).toBe(1300);
    expect(attacker.hp).toBe(attacker.maxHp);

    // 移除倒置后互殴，反伤只发生 1 跳（depth=1 不再反回，135% 真伤 = 270）
    ctx.removeStatus(attacker.entityId, 'CAUSAL_INVERTED');
    const atkBefore = attacker.hp;
    const defBefore = defender.hp;
    ctx.dispatchDamage(attacker.entityId, defender.entityId, 200, ['DIRECT'], 0);
    expect(defender.hp).toBe(defBefore - 200);
    expect(attacker.hp).toBe(atkBefore - 270);
  });
});

describe('3 秒快照回溯、灵魂锚点与因果债', () => {
  it('回溯可打断复活、还原夺舍阵营、被灵魂锚点劫持落点、结算因果债并触发 2 秒免疫', () => {
    const engine = new BattleEngine({ seed: 404 });
    const ctx = engine.getRuleContext();
    const buffer = new TemporalBuffer(60);
    const ledger = new CausalDebtLedger();

    const [target] = ctx.spawnUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 2000, y: 12000 } });
    buffer.capture(10, [target]);

    // 模拟被夺舍 + 移动 + 承伤 + 进入复活读条
    target.faction = 'ENEMY';
    target.pos.x = 6000;
    target.pos.y = 4000;
    target.hp = 500;
    ledger.recordDamage(target.entityId, 30, 200);
    ctx.applyStatus(target.entityId, {
      type: 'CAUSAL_DEBT',
      sourceEntityId: null,
      expiresTick: 200,
      value: 15000,
      stacks: 1,
    });

    const report1 = buffer.rewindEntities({
      currentTick: 40,
      rewindTicks: 30,
      targets: [target],
      ctx,
      debtLedger: ledger,
      getSoulAnchor: () => ({
        anchorId: 1,
        targetEntityId: target.entityId,
        ownerFaction: 'BOSS',
        executionPos: { x: 4500, y: 3100 },
        appliedTick: 0,
        expiresTick: 200,
      }),
      isReadOnlyBlocked: () => false,
      setSameTickReviveBlocked: () => {},
      settleDebtOnRewind: false,
    });

    expect(report1.rewoundCount).toBe(1);
    expect(report1.hijackedCount).toBe(1);
    expect(report1.factionRestoredCount).toBe(1);
    expect(report1.debtSettledTotal).toBe(300); // 200 * 1.5
    expect(target.faction).toBe('PLAYER');
    expect(target.pos).toEqual({ x: 4500, y: 3100 });
    expect(target.rewindImmuneUntilTick).toBe(80);

    // 免疫窗口内再次回溯必须跳过（防双时间猫死循环）
    const report2 = buffer.rewindEntities({
      currentTick: 50,
      rewindTicks: 30,
      targets: [target],
      ctx,
      debtLedger: ledger,
      getSoulAnchor: () => null,
      isReadOnlyBlocked: () => false,
      setSameTickReviveBlocked: () => {},
      settleDebtOnRewind: true,
    });
    expect(report2.rewoundCount).toBe(0);
  });
});

describe('C04 夺舍权限边界与 EntityPool 10 合 1', () => {
  it('C04 可夺舍普通单位，但对 BOSS 与同族 C04 免疫', () => {
    const engine = new BattleEngine({ seed: 505 });
    const ctx = engine.getRuleContext();

    const [slime1] = ctx.spawnUnit({ unitId: 'C04', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    const [truck] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4500, y: 8100 } });
    const baseAttack = truck.attack;
    truck.hp = 500;
    ctx.dispatchDamage(truck.entityId, slime1.entityId, 9999, ['DIRECT'], 0);
    expect(slime1.lifecycle).toBe('DEAD');
    expect(truck.faction).toBe('PLAYER');
    expect(truck.possessedCount).toBe(1);
    expect(truck.hp).toBe(truck.maxHp);
    expect(truck.attack).toBe(Math.floor((baseAttack * 13500) / 10000));
    expect(ctx.hasStatus(truck, 'BUFF_HASTE')).toBe(true);
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('夺舍成功');

    // 同族互杀不夺舍
    const [slime2] = ctx.spawnUnit({ unitId: 'C04', faction: 'PLAYER', pos: { x: 4600, y: 8000 } });
    const [enemySlime] = ctx.spawnUnit({ unitId: 'C04', faction: 'ENEMY', pos: { x: 4600, y: 8100 } });
    ctx.dispatchDamage(enemySlime.entityId, slime2.entityId, 9999, ['DIRECT'], 0);
    expect(enemySlime.faction).toBe('ENEMY');

    // Boss 天然免疫夺舍
    engine.startScenario('BOSS_HIVE');
    const hiveState = engine.getActiveBossState();
    expect(hiveState).not.toBeNull();
    const [slime3] = engine.getRuleContext().spawnUnit({ unitId: 'C04', faction: 'PLAYER', pos: { x: 4500, y: 3100 } });
    engine.getRuleContext().dispatchDamage(hiveState!.entityId, slime3.entityId, 9999, ['DIRECT'], 0);
    const bossEntity = engine.getRuleContext().getEntity(hiveState!.entityId);
    expect(bossEntity?.faction).toBe('BOSS');
  });

  it('EntityPool 与 mergeOverflowUnits 在 25 只鹅时确定性 10 合 1 并复用对象池', () => {
    const engine = new BattleEngine({ seed: 606 });
    const pool = new EntityPool();
    const entities = [];
    for (let i = 1; i <= 25; i += 1) {
      const config = UNIT_CONFIG_MAP.get('C03')!;
      entities.push(
        pool.acquire({
          entityId: i,
          unitId: 'C03',
          faction: 'PLAYER',
          originalFaction: 'PLAYER',
          tier: 'MINION',
          layer: 'BATTLEFIELD',
          lifecycle: 'ALIVE',
          pos: { x: 4500, y: 8000 },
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
          timeScaleBps: 10000,
          nextAttackTick: 20,
          spawnTick: 0,
          reviveCount: 0,
          reviveCompleteTick: null,
          rewindImmuneUntilTick: 0,
          possessedCount: 0,
          targetEntityId: null,
          statuses: [],
          customCounters: {},
          uiAnchorSlot: null,
        }),
      );
    }

    const mergedEvents: number[] = [];
    const removed = mergeOverflowUnits(
      entities,
      UNIT_CONFIG_MAP,
      pool,
      1,
      (merged) => mergedEvents.push(merged.stackCount),
    );
    expect(removed).toBe(9);
    expect(entities).toHaveLength(16);
    expect(mergedEvents).toEqual([10]);
    expect(pool.getStats().pooled).toBe(9);
    expect(engine.getScenario()).toBe('SIEGE_NIGHTMARE');
  });
});

describe('UI 诈骗防软锁与双 Boss 核心流程', () => {
  it('逃跑卡牌最多躲 2 次且落在安全视口，假广告 60 ticks 自动关闭，血条互换不改真血量', () => {
    const engine = new BattleEngine({ seed: 707, scenario: 'PVP_STANDARD' });
    engine.debugTriggerScam('RUNAWAY_CARD');
    const cardBefore = engine.getRenderSnapshot().hud.draftCards.find((c) => c.dodgeRemaining > 0)!;
    expect(cardBefore).toBeDefined();

    // 第一次点击被躲避
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: cardBefore.cardId, tick: engine.tick });
    expect(engine.getPhase()).toBe('DRAFT');
    const runaway = engine
      .getRenderSnapshot()
      .hud.activeScams.find((s) => s.type === 'RUNAWAY_CARD');
    expect(runaway?.type).toBe('RUNAWAY_CARD');
    if (runaway?.type === 'RUNAWAY_CARD') {
      expect(runaway.nextNormX).toBeGreaterThanOrEqual(0.08);
      expect(runaway.nextNormX).toBeLessThanOrEqual(0.92);
      expect(runaway.nextNormY).toBeGreaterThanOrEqual(0.08);
      expect(runaway.nextNormY).toBeLessThanOrEqual(0.92);
    }

    // 第二次点击被躲避后剩余 0
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: cardBefore.cardId, tick: engine.tick });
    expect(engine.getPhase()).toBe('DRAFT');

    // 第三次点击必然成功选中进入战斗
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: cardBefore.cardId, tick: engine.tick });
    expect(engine.getPhase()).toBe('COMBAT');

    // 假广告 60 ticks 自动关闭
    engine.debugTriggerScam('FAKE_AD_POPUP');
    expect(engine.getRenderSnapshot().hud.activeScams.some((s) => s.type === 'FAKE_AD_POPUP')).toBe(true);
    for (let i = 0; i < 61; i += 1) engine.stepTick();
    expect(engine.getRenderSnapshot().hud.activeScams.some((s) => s.type === 'FAKE_AD_POPUP')).toBe(false);

    // 血条互换只改视图模型
    engine.debugTriggerScam('HP_BAR_SWAP');
    expect(engine.getRenderSnapshot().hud.isHpSwapped).toBe(true);
    // 单方面 2 倍速仅改敌方实体 timeScaleBps
    engine.debugTriggerScam('UNILATERAL_SPEED_UP');
    engine.stepTick();
    const enemyUnits = engine.getRuleContext().getAliveEntities('ENEMY');
    if (enemyUnits.length > 0) {
      expect(enemyUnits[0].timeScaleBps).toBe(20000);
    }
  });

  it('记仇老板娘三阶段：P1 破框吞牌 → 撤退幕间(+30能量+不可攻击) → P2 假空血+红线 → P3 击破胜利', () => {
    const engine = new BattleEngine({ seed: 808 });
    engine.startScenario('BOSS_LANDLADY');
    const draftSnap = engine.getRenderSnapshot();
    expect(draftSnap.hud.draftCards.length).toBeLessThanOrEqual(2);
    expect(draftSnap.hud.bossChapterBanner).not.toBeNull();
    expect(draftSnap.hud.bossCutinText).toContain('壹');

    // 进入战斗并放置原地高血量肉盾桩（远离右下红线区），确保完整验证三阶段流转
    const card = draftSnap.hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: card.cardId, tick: engine.tick });
    const [wall] = engine.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: 1800, y: 9400 },
    });
    wall.maxHp = 999999;
    wall.hp = 999999;
    wall.attack = 0;
    wall.moveSpeed = 0;

    const bossState = engine.getActiveBossState()!;
    expect(bossState.phase).toBe('P1');
    expect(bossState.stageState).toBe('ENGAGED');
    expect(bossState.phaseMaxHp).toBe(2000);

    const energyBefore = engine.getRenderSnapshot().hud.player.deployEnergy ?? 0;
    // 打空 P1 血条：强制锁血不死、返还 +30 能量、进入 RETREATING
    engine.getRuleContext().dispatchDamage(null, bossState.entityId, 9999, ['DIRECT'], 0);
    expect(bossState.stageState).toBe('RETREATING');
    expect(bossState.phaseHp).toBe(0);
    expect(engine.getPhase()).toBe('COMBAT');
    expect(engine.getRenderSnapshot().hud.player.deployEnergy).toBe(Math.min(100, energyBefore + 30));

    // 20 ticks 后进入 INTERMISSION，期间 Boss 不可被伤害
    for (let i = 0; i < 20; i += 1) engine.stepTick();
    expect(bossState.stageState).toBe('INTERMISSION');
    const offFieldHit = engine.getRuleContext().dispatchDamage(null, bossState.entityId, 999, ['DIRECT'], 0);
    expect(offFieldHit.cancelled).toBe(true);

    // 推进至 P2 返场完成（将小兵攻击归零，避免非 Boss 单位提前拆爆基地干扰三阶段状态机断言）
    for (let i = 0; i < 210 && !(bossState.phase === 'P2' && bossState.stageState === 'ENGAGED'); i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(bossState.phase).toBe('P2');
    expect(bossState.stageState).toBe('ENGAGED');
    expect(bossState.fakeEmptyHpActive).toBe(true);
    expect(engine.getRenderSnapshot().hud.bossDisplayedHp).toBe(0);
    expect(engine.getRenderSnapshot().hud.redlineWarningRemainingTicks).toBe(30);

    // 击破 P2 → 幕间 2 → P3 返场 → 击破 P3 正式结算胜利
    engine.getRuleContext().dispatchDamage(null, bossState.entityId, 9999, ['DIRECT'], 0);
    expect(bossState.stageState).toBe('RETREATING');
    for (let i = 0; i < 210 && !(bossState.phase === 'P3' && bossState.stageState === 'ENGAGED'); i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(bossState.phase).toBe('P3');
    expect(bossState.stageState).toBe('ENGAGED');
    expect(bossState.fakeEmptyHpActive).toBe(false);

    engine.getRuleContext().dispatchDamage(null, bossState.entityId, 9999, ['DIRECT'], 0);
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getRenderSnapshot().settlement?.didWin).toBe(true);
  });

  it('废案母巢三阶段：E02 破无坐标态 → P2 同步化身窗口削血/超时免疫系统 → P3 击破胜利', () => {
    const engineKill = new BattleEngine({ seed: 909 });
    engineKill.startScenario('BOSS_HIVE');
    const hiveA = engineKill.getActiveBossState()!;
    expect(hiveA.isUncoordinated).toBe(true);
    expect(engineKill.getRuleContext().getAliveEntities('PLAYER')).toHaveLength(0);

    // 部署起始手牌中的 E02 调频雷达照射破除无坐标态
    const radarCard = engineKill.getRenderSnapshot().hud.draftCards.find((c) => c.unitId === 'E02')!;
    expect(radarCard).toBeDefined();
    engineKill.dispatchCommand({ type: 'DEPLOY_CARD', cardId: radarCard.cardId, tick: engineKill.tick });
    for (let i = 0; i < 45; i += 1) engineKill.stepTick();
    expect(hiveA.isUncoordinated).toBe(false);

    // 放置肉盾桩确保幕间护卫潮不会在验证 P2/P3 期间提前推爆基地
    const [wallA] = engineKill.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 1200 },
    });
    wallA.maxHp = 999999;
    wallA.hp = 999999;
    wallA.attack = 0;
    wallA.moveSpeed = 0;

    // 击破 P1 → 撤退幕间 1（+30 能量）→ 返场进入 P2 并刷出 3 个隐藏化身
    const eBefore = engineKill.getRenderSnapshot().hud.player.deployEnergy ?? 0;
    engineKill.getRuleContext().dispatchDamage(null, hiveA.entityId, 99999, ['DIRECT'], 0);
    expect(hiveA.stageState).toBe('RETREATING');
    expect(engineKill.getRenderSnapshot().hud.player.deployEnergy).toBe(Math.min(100, eBefore + 30));

    for (let i = 0; i < 210 && !(hiveA.phase === 'P2' && hiveA.stageState === 'ENGAGED'); i += 1) {
      engineKill.stepTick();
    }
    expect(hiveA.phase).toBe('P2');
    expect(hiveA.stageState).toBe('ENGAGED');
    expect(hiveA.avatars).toHaveLength(3);

    // 连续点击每个化身 2 次全部击碎 → 削减母巢 50% P2 血量
    for (const avatar of hiveA.avatars.slice()) {
      engineKill.dispatchCommand({
        type: 'CLICK_UI_AVATAR',
        avatarEntityId: avatar.avatarEntityId,
        tick: engineKill.tick,
      });
      engineKill.dispatchCommand({
        type: 'CLICK_UI_AVATAR',
        avatarEntityId: avatar.avatarEntityId,
        tick: engineKill.tick,
      });
    }
    engineKill.stepTick();
    expect(hiveA.phaseHp).toBe(Math.floor(hiveA.phaseMaxHp / 2));
    expect(engineKill.getRenderSnapshot().hud.counterBannerText).toContain('化身全破');

    // 击破剩余 P2 → 幕间 2 → P3 返场 → 击破 P3 胜利
    engineKill.getRuleContext().dispatchDamage(null, hiveA.entityId, 99999, ['DIRECT'], 0);
    expect(hiveA.stageState).toBe('RETREATING');
    for (let i = 0; i < 210 && !(hiveA.phase === 'P3' && hiveA.stageState === 'ENGAGED'); i += 1) {
      engineKill.stepTick();
    }
    expect(hiveA.phase).toBe('P3');
    expect(hiveA.stageState).toBe('ENGAGED');

    engineKill.getRuleContext().dispatchDamage(null, hiveA.entityId, 99999, ['DIRECT'], 0);
    expect(engineKill.getPhase()).toBe('ROUND_RESULT');
    expect(engineKill.getRenderSnapshot().settlement?.didWin).toBe(true);

    // 场景 B：P2 化身窗口超时未清完 → 免疫已装备系统 S02
    const engineTimeout = new BattleEngine({ seed: 910 });
    engineTimeout.startScenario('BOSS_HIVE');
    const [wallB] = engineTimeout.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 1200 },
    });
    wallB.maxHp = 999999;
    wallB.hp = 999999;
    wallB.attack = 0;
    wallB.moveSpeed = 0;
    const hiveB = engineTimeout.getActiveBossState()!;
    engineTimeout.getRuleContext().dispatchDamage(null, hiveB.entityId, 99999, ['DIRECT'], 0);
    for (let i = 0; i < 210 && !(hiveB.phase === 'P2' && hiveB.stageState === 'ENGAGED'); i += 1) {
      engineTimeout.stepTick();
    }
    expect(hiveB.phase).toBe('P2');
    for (let i = 0; i < 165; i += 1) engineTimeout.stepTick();
    expect(hiveB.immuneSystemIds).toContain('S02');
  });
});

describe('Phase 1.5：1000 血基地、应急脉冲与战斗中实时派兵', () => {
  it('基地默认初始化为 1000 HP，HudViewModel 完整填充实时能量与脉冲状态', () => {
    const engine = new BattleEngine({ seed: 1501, scenario: 'PVP_STANDARD' });
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.player.maxHp).toBe(BASE_MAX_HP);
    expect(snap.hud.player.hp).toBe(1000);
    expect(snap.hud.enemy.maxHp).toBe(1000);
    expect(snap.hud.enemy.hp).toBe(1000);
    expect(snap.hud.player.deployEnergy).toBe(DEPLOY_ENERGY_INITIAL);
    expect(snap.hud.player.deployEnergyMax).toBe(DEPLOY_ENERGY_MAX);
    expect(snap.hud.player.emergencyPulseReady).toBe(true);
    expect(snap.hud.enemy.emergencyPulseReady).toBe(true);
    expect(snap.hud.realTimeDeployEnabled).toBe(true);
  });

  it('基地首次跌破半血（<=500）触发单次应急脉冲击退敌军、扣 120 血并发 BASE_PULSE', () => {
    const engine = new BattleEngine({ seed: 1502, scenario: 'PVP_STANDARD' });
    const firstCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: firstCard.cardId, tick: engine.tick });
    expect(engine.getPhase()).toBe('COMBAT');

    const ctx = engine.getRuleContext();
    const [enemyNear] = ctx.spawnUnit({
      unitId: 'A02',
      faction: 'ENEMY',
      pos: { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 300 },
    });
    const hpBefore = enemyNear.hp;
    const yBefore = enemyNear.pos.y;

    // 首次跌到 480 HP：触发脉冲
    engine.applyBaseDamage('PLAYER', 520);
    const snap1 = engine.getRenderSnapshot();
    expect(snap1.hud.player.hp).toBe(480);
    expect(snap1.hud.player.emergencyPulseReady).toBe(false);
    expect(enemyNear.pos.y).toBeLessThan(yBefore - 1500);
    expect(enemyNear.hp).toBe(hpBefore - 120);
    expect(snap1.visualCues.some((cue) => cue.type === 'BASE_PULSE')).toBe(true);

    // 再次受击不再重复触发脉冲
    const hpAfterPulse = enemyNear.hp;
    engine.applyBaseDamage('PLAYER', 100);
    expect(engine.getRenderSnapshot().hud.player.hp).toBe(380);
    expect(enemyNear.hp).toBe(hpAfterPulse);
  });

  it('战斗中能量确定性回复，DEPLOY_CARD 扣费出兵并替换单槽位；能量不足拒绝出兵', () => {
    const engine = new BattleEngine({ seed: 1503, scenario: 'PVP_STANDARD' });
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });
    expect(engine.getPhase()).toBe('COMBAT');

    // 开局我方 0 兵，无静默预刷
    expect(engine.getRuleContext().getAliveEntities('PLAYER')).toHaveLength(0);

    // 先推进 25 ticks 回复能量
    for (let i = 0; i < 25; i += 1) engine.stepTick();
    const beforeSnap = engine.getRenderSnapshot();
    const energyBefore = beforeSnap.hud.player.deployEnergy ?? 0;
    expect(energyBefore).toBeGreaterThan(DEPLOY_ENERGY_INITIAL);

    const cardToDeploy = beforeSnap.hud.draftCards.find((c) => c.unitId !== null)!;
    const cost = cardToDeploy.cost ?? 25;
    const countBefore = engine.getRuleContext().getAliveEntities('PLAYER').length;

    engine.dispatchCommand({
      type: 'DEPLOY_CARD',
      cardId: cardToDeploy.cardId,
      tick: engine.tick,
    });

    const afterSnap = engine.getRenderSnapshot();
    expect(afterSnap.hud.player.deployEnergy).toBe(energyBefore - cost);
    expect(afterSnap.hud.draftCards.some((c) => c.cardId === cardToDeploy.cardId)).toBe(false);
    expect(afterSnap.hud.draftCards).toHaveLength(beforeSnap.hud.draftCards.length);
    expect(engine.getRuleContext().getAliveEntities('PLAYER').length).toBeGreaterThan(countBefore);
    expect(afterSnap.visualCues.some((cue) => cue.type === 'PLAYER_DROP')).toBe(true);
  });

  it('敌方 AI 在战斗过程中持续动态派兵，且同 seed 下完全确定性一致', () => {
    const simulate = () => {
      const engine = new BattleEngine({ seed: 1504, scenario: 'PVP_STANDARD' });
      const card = engine.getRenderSnapshot().hud.draftCards[0];
      engine.dispatchCommand({ type: 'SELECT_CARD', cardId: card.cardId, tick: engine.tick });
      const startEnemyEnergy = engine.getRenderSnapshot().hud.enemy.deployEnergy ?? 0;
      const startEnemyCount = engine.getRuleContext().getAliveEntities('ENEMY').length;
      for (let i = 0; i < 80; i += 1) engine.stepTick();
      const snap = engine.getRenderSnapshot();
      return {
        startEnemyEnergy,
        startEnemyCount,
        endEnemyEnergy: snap.hud.enemy.deployEnergy ?? 0,
        endEnemyEntities: snap.entities.filter((e) => e.faction === 'ENEMY'),
      };
    };

    const a = simulate();
    const b = simulate();
    expect(a.endEnemyEntities).toEqual(b.endEnemyEntities);
    expect(a.endEnemyEnergy).toBe(b.endEnemyEnergy);
    // 敌方能量实际消耗过（不会一直满额 100 且零出兵）
    expect(a.endEnemyEnergy).toBeLessThan(DEPLOY_ENERGY_MAX);
  });
});

describe('阴间围城（SIEGE_NIGHTMARE）、开局预览与时间猫抹除复活', () => {
  it('默认进入 SIEGE_NIGHTMARE 来袭警报期，我方 0 兵 60 能量，点击立即开战触发敌方裂隙', () => {
    const engine = new BattleEngine({ seed: 2026 });
    expect(engine.getScenario()).toBe('SIEGE_NIGHTMARE');
    const prepSnap = engine.getRenderSnapshot();
    expect(prepSnap.hud.phase).toBe('PREP');
    expect(prepSnap.hud.waveBriefing).not.toBeNull();
    expect(prepSnap.hud.waveBriefing?.entries.length).toBeGreaterThanOrEqual(4);
    expect(prepSnap.hud.player.deployEnergy).toBe(DEPLOY_ENERGY_INITIAL);
    expect(prepSnap.hud.player.unitCount).toBe(0);
    expect(prepSnap.hud.draftCards.map((c) => c.unitId)).toEqual(['A05', 'B04', 'C04']);

    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    const combatSnap = engine.getRenderSnapshot();
    expect(combatSnap.hud.phase).toBe('COMBAT');
    expect(combatSnap.hud.player.unitCount).toBe(0);
    expect(combatSnap.hud.enemy.unitCount).toBeGreaterThan(0);
    expect(combatSnap.visualCues.some((cue) => cue.type === 'ENEMY_RIFT')).toBe(true);

    // 手动空投 1 张牌触发 PLAYER_DROP
    const card = combatSnap.hud.draftCards[0];
    engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: card.cardId, tick: engine.tick });
    const afterDeploy = engine.getRenderSnapshot();
    expect(afterDeploy.hud.player.unitCount).toBeGreaterThan(0);
    expect(afterDeploy.visualCues.some((cue) => cue.type === 'PLAYER_DROP')).toBe(true);
  });

  it('B04 流浪时间猫落地即脉冲，直接抹除处于 REVIVING 读条中的敌方复活甲并弹出横幅', () => {
    const engine = new BattleEngine({ seed: 2027, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();
    const [grunt] = ctx.spawnUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });
    // 打死一次使其进入 REVIVING 读条
    ctx.dispatchDamage(null, grunt.entityId, 9999, ['DIRECT'], 0);
    expect(grunt.lifecycle).toBe('REVIVING');

    ctx.spawnUnit({ unitId: 'B04', faction: 'PLAYER', pos: { x: 4700, y: 8000 } });
    expect(grunt.lifecycle).toBe('ERASED');
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.counterBannerText).toContain('时间回拨');
    expect(snap.hud.screenShakeTicks).toBeGreaterThan(0);
  });

  it('SIEGE_NIGHTMARE 同 seed + 同指令重放 240 ticks 100% 确定性一致', () => {
    const run = () => {
      const engine = new BattleEngine({ seed: 3030 });
      engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
      const firstCard = engine.getRenderSnapshot().hud.draftCards[0];
      engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: firstCard.cardId, tick: engine.tick });
      for (let i = 0; i < 240; i += 1) engine.stepTick();
      return engine.getRenderSnapshot();
    };
    const a = run();
    const b = run();
    expect(a.hud).toEqual(b.hud);
    expect(a.entities).toEqual(b.entities);
    expect(a.zones).toEqual(b.zones);
  });
});

describe('QA 精修回归测试（P0/P1/平衡与反制协作）', () => {
  it('P0-2：第 2 波败给记仇老板娘后进入第 3 波，activeBoss 清空且废案母巢正常刷新', () => {
    const engine = new BattleEngine({ seed: 4001 });
    // 第 1 波快速通关进入第 2 波
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    engine.applyBaseDamage('ENEMY', 1000);
    engine.stepTick();
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    engine.dispatchCommand({ type: 'START_NEXT_ROUND', tick: engine.tick });
    expect(engine.getRenderSnapshot().hud.round).toBe(2);

    // 第 2 波放置高血量无攻击肉盾桩，确保撑到 180 ticks 刷出记仇老板娘后再主动战败
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    const [wall] = engine.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 1200 },
    });
    wall.maxHp = 99999;
    wall.hp = 99999;
    wall.attack = 0;
    for (let i = 0; i < 185; i += 1) {
      if (engine.getPhase() !== 'COMBAT') break;
      engine.stepTick();
    }
    expect(engine.getActiveBossState()?.bossId).toBe('BOSS_LANDLADY');
    engine.applyBaseDamage('PLAYER', 1000);
    engine.stepTick();
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getActiveBossState()).toBeNull();

    // 进入第 3 波：残留清空，开战立即刷新废案母巢
    engine.dispatchCommand({ type: 'START_NEXT_ROUND', tick: engine.tick });
    expect(engine.getRenderSnapshot().hud.round).toBe(3);
    expect(engine.getActiveBossState()).toBeNull();
    expect(engine.getRenderSnapshot().entities).toHaveLength(0);
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    expect(engine.getActiveBossState()?.bossId).toBe('BOSS_HIVE');
  });

  it('P1-3 & FAKE_AD 去重：切换场景清空全部诈骗，同类假广告严格只保留 1 个', () => {
    const engine = new BattleEngine({ seed: 4002 });
    engine.debugTriggerScam('FAKE_AD_POPUP');
    engine.debugTriggerScam('FAKE_AD_POPUP');
    const adCount = engine
      .getRenderSnapshot()
      .hud.activeScams.filter((scam) => scam.type === 'FAKE_AD_POPUP').length;
    expect(adCount).toBe(1);

    engine.debugTriggerScam('FAKE_SYSTEM_ANNOUNCEMENT');
    engine.debugTriggerScam('HP_BAR_SWAP');
    engine.debugTriggerScam('UNILATERAL_SPEED_UP');
    expect(engine.getRenderSnapshot().hud.activeScams.length).toBeGreaterThanOrEqual(4);
    expect(engine.getRenderSnapshot().hud.isHpSwapped).toBe(true);

    engine.startScenario('PVP_STANDARD');
    const afterSwitch = engine.getRenderSnapshot();
    expect(afterSwitch.hud.activeScams).toHaveLength(0);
    expect(afterSwitch.hud.isHpSwapped).toBe(false);
  });

  it('A05 与 C04 友军不拆台：己方 A05 领域不封己方 C04，敌方 A05 领域正常封禁', () => {
    const engine = new BattleEngine({ seed: 4003, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    // 场景 1：己方 A05 + 己方 C04，敌方 D01 在己方 A05 领域内击杀 C04 → 仍成功夺舍反水
    ctx.spawnUnit({ unitId: 'A05', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    const [slimeAlly] = ctx.spawnUnit({ unitId: 'C04', faction: 'PLAYER', pos: { x: 4600, y: 8000 } });
    const [truckEnemy] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4700, y: 8000 } });
    ctx.dispatchDamage(truckEnemy.entityId, slimeAlly.entityId, 9999, ['DIRECT'], 0);
    expect(truckEnemy.faction).toBe('PLAYER');
    expect(truckEnemy.possessedCount).toBe(1);

    // 场景 2：敌方 A05 覆盖己方 C04，敌方 A02 击杀己方 C04 → 被敌方 A05 封禁不夺舍
    engine.startScenario('PVP_STANDARD');
    const ctx2 = engine.getRuleContext();
    ctx2.spawnUnit({ unitId: 'A05', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });
    const [slimeBlocked] = ctx2.spawnUnit({ unitId: 'C04', faction: 'PLAYER', pos: { x: 4600, y: 8000 } });
    const [attackerEnemy] = ctx2.spawnUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4700, y: 8000 } });
    ctx2.dispatchDamage(attackerEnemy.entityId, slimeBlocked.entityId, 9999, ['DIRECT'], 0);
    expect(attackerEnemy.faction).toBe('ENEMY');
    expect(attackerEnemy.possessedCount).toBe(0);
  });

  it('P0-1 整数分频回能(+13/s)、动态应急增援、D02 裂隙标注与 Boss 章节横幅 1.5s 收起', () => {
    const engine = new BattleEngine({ seed: 4004 });
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    const initSnap = engine.getRenderSnapshot();
    expect(initSnap.hud.player.deployEnergy).toBe(DEPLOY_ENERGY_INITIAL);
    expect(
      initSnap.visualCues.some(
        (cue) => cue.type === 'ENEMY_RIFT' && cue.text === '⚠ 敌军空降堵门',
      ),
    ).toBe(true);

    // 推进 20 ticks（1 秒）验证整数分频回能严格 +11
    for (let i = 0; i < 20; i += 1) engine.stepTick();
    expect(engine.getRenderSnapshot().hud.player.deployEnergy).toBe(
      DEPLOY_ENERGY_INITIAL + DEPLOY_ENERGY_REGEN_NUMERATOR,
    );

    // 触发高压应急增援（我方场上单位 >= 7 且 elapsed >= 60）
    const ctx = engine.getRuleContext();
    for (let i = 0; i < 8; i += 1) {
      ctx.spawnUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 4500, y: 9200 } });
    }
    for (let i = 0; i < 45; i += 1) engine.stepTick();
    const afterReinf = engine.getRenderSnapshot();
    expect(
      afterReinf.visualCues.some(
        (cue) => cue.type === 'TEXT_POP' && Boolean(cue.text?.includes('紧急增援')),
      ),
    ).toBe(true);

    // Boss 章节横幅 1.5s（30 ticks）自动收起
    engine.startScenario('BOSS_LANDLADY');
    expect(engine.getRenderSnapshot().hud.bossChapterBanner).not.toBeNull();
    for (let i = 0; i < 31; i += 1) engine.stepTick();
    expect(engine.getRenderSnapshot().hud.bossChapterBanner).toBeNull();
  });
});

describe('8→9.5 五大玩法与视听质变回归测试', () => {
  it('盲点机器人（每 7 ticks 轮点 3 卡槽）在第 2 波受回能与过热上限压制，无法 800 ticks 内平推通关', () => {
    const engine = new BattleEngine({ seed: 5001 });
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    engine.applyBaseDamage('ENEMY', BASE_MAX_HP);
    engine.stepTick();
    engine.dispatchCommand({ type: 'START_NEXT_ROUND', tick: engine.tick });
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    let maxOverheat = 0;
    let slot = 0;
    for (let i = 0; i < 800; i += 1) {
      if (engine.getPhase() !== 'COMBAT') break;
      if (i % 7 === 0) {
        const cards = engine.getRenderSnapshot().hud.draftCards;
        const card = cards[slot % cards.length];
        slot += 1;
        if (card) {
          engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: card.cardId, tick: engine.tick });
        }
      }
      engine.stepTick();
      const overheat = engine.getRenderSnapshot().hud.deployOverheatStacks ?? 0;
      if (overheat > maxOverheat) maxOverheat = overheat;
    }
    const endSnap = engine.getRenderSnapshot();
    expect(maxOverheat).toBe(DEPLOY_OVERHEAT_MAX_STACKS);
    const wonQuickly =
      endSnap.hud.phase === 'ROUND_RESULT' && endSnap.settlement?.didWin === true;
    expect(wonQuickly).toBe(false);
  });

  it('精准空投坐标 deployX/deployY 生效且越界坐标被安全钳制', () => {
    const engine = new BattleEngine({ seed: 5002, scenario: 'PVP_STANDARD' });
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });

    // 正常合法坐标（跳过 D02/D03/E03 等落地强制瞬移单位，确保断言针对空投坐标本身）
    const card1 =
      engine
        .getRenderSnapshot()
        .hud.draftCards.find((c) => c.unitId && !['D02', 'D03', 'E03'].includes(c.unitId)) ??
      engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({
      type: 'DEPLOY_CARD',
      cardId: card1.cardId,
      tick: engine.tick,
      deployX: 2200,
      deployY: 7200,
    });
    const deployed1 = engine.getRuleContext().getAliveEntities('PLAYER');
    expect(deployed1.length).toBeGreaterThan(0);
    const u1 = deployed1[0];
    expect(Math.abs(u1.pos.x - 2200)).toBeLessThanOrEqual(600);
    expect(Math.abs(u1.pos.y - 7200)).toBeLessThanOrEqual(600);

    // 补满能量后测试越界钳制（跳过 D02/D03/E03 等落地强制瞬移单位）
    for (let i = 0; i < 200; i += 1) engine.stepTick();
    const card2 =
      engine
        .getRenderSnapshot()
        .hud.draftCards.find((c) => c.unitId && !['D02', 'D03', 'E03'].includes(c.unitId)) ??
      engine.getRenderSnapshot().hud.draftCards[0];
    const beforeIds = new Set(
      engine.getRuleContext().getAliveEntities('PLAYER').map((e) => e.entityId),
    );
    engine.dispatchCommand({
      type: 'DEPLOY_CARD',
      cardId: card2.cardId,
      tick: engine.tick,
      deployX: -999,
      deployY: 100,
    });
    const spawned2 = engine
      .getRuleContext()
      .getAliveEntities('PLAYER')
      .filter((e) => !beforeIds.has(e.entityId));
    expect(spawned2.length).toBeGreaterThan(0);
    const u2 = spawned2[0];
    // deployX/Y 被钳制到 [700, 8300] × [6400, 10200]；多单位散开偏移(-480)后仍受战场边界 [360, 8640] 约束
    expect(u2.pos.x).toBeGreaterThanOrEqual(360);
    expect(u2.pos.x).toBeLessThanOrEqual(1180);
    expect(u2.pos.y).toBeGreaterThanOrEqual(6200);
    expect(u2.pos.y).toBeLessThanOrEqual(7200);
  });

  it('反制概念赚费返能：A05 抹除敌方 C03 分身触发 ENERGY_REFUND(+18) 与 Hit-Stop', () => {
    const engine = new BattleEngine({ seed: 5003, scenario: 'PVP_STANDARD' });
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });

    // 先消耗一次卡牌能量，保证当前能量低于上限 100 便于观测 +18 返还
    const cardSpend = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({
      type: 'DEPLOY_CARD',
      cardId: cardSpend.cardId,
      tick: engine.tick,
      deployX: 1200,
      deployY: 10000,
    });
    const energyBeforeCounter = engine.getRenderSnapshot().hud.player.deployEnergy ?? 0;
    expect(energyBeforeCounter).toBeLessThanOrEqual(82);

    const ctx = engine.getRuleContext();
    ctx.spawnUnit({ unitId: 'C03', faction: 'ENEMY', pos: { x: 4500, y: 7800 } });
    ctx.spawnUnit({ unitId: 'A05', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });

    const snap = engine.getRenderSnapshot();
    expect(snap.visualCues.some((cue) => cue.type === 'ENERGY_REFUND')).toBe(true);
    expect(snap.hud.player.deployEnergy).toBe(Math.min(DEPLOY_ENERGY_MAX, energyBeforeCounter + 18));
    expect(snap.hud.hitStopVisualTicks ?? 0).toBeGreaterThan(0);
  });

  it('反杀诈骗 HIJACK_SCAM：假广告反手砸脸致盲返能，血条互换盖章公证偷血且每波限 1 次', () => {
    const engine = new BattleEngine({ seed: 5004, scenario: 'PVP_STANDARD' });
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });
    const ctx = engine.getRuleContext();
    const [enemy] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4500, y: 6500 } });

    // 1) 假广告转发给敌方
    engine.debugTriggerScam('FAKE_AD_POPUP');
    const adScam = engine
      .getRenderSnapshot()
      .hud.activeScams.find((s) => s.type === 'FAKE_AD_POPUP')!;
    const energyBeforeAd = engine.getRenderSnapshot().hud.player.deployEnergy ?? 0;
    engine.dispatchCommand({ type: 'HIJACK_SCAM', scamId: adScam.scamId, tick: engine.tick });

    const afterAd = engine.getRenderSnapshot();
    expect(afterAd.hud.activeScams.some((s) => s.scamId === adScam.scamId)).toBe(false);
    expect(enemy.statuses.some((st) => st.type === 'AD_BLINDED')).toBe(true);
    expect(afterAd.hud.player.deployEnergy).toBe(Math.min(DEPLOY_ENERGY_MAX, energyBeforeAd + 10));
    expect(afterAd.visualCues.some((c) => c.type === 'SCAM_HIJACK_AD')).toBe(true);
    expect(afterAd.hud.counterBannerText).toContain('反客为主');

    // 2) 血条互换盖章公证偷血（每波限 1 次）
    engine.applyBaseDamage('PLAYER', 200);
    const playerHpBefore = engine.getRenderSnapshot().hud.player.hp;
    const enemyHpBefore = engine.getRenderSnapshot().hud.enemy.hp;
    engine.debugTriggerScam('HP_BAR_SWAP');
    const swapSnap = engine.getRenderSnapshot();
    expect(swapSnap.hud.hpSwapNotarizeAvailable).toBe(true);
    const swapScamId = swapSnap.hud.hpSwapScamId!;
    engine.dispatchCommand({ type: 'HIJACK_SCAM', scamId: swapScamId, tick: engine.tick });

    const afterSwap = engine.getRenderSnapshot();
    const expectedSteal = Math.max(50, Math.floor((enemyHpBefore * 1000) / 10000));
    expect(afterSwap.hud.isHpSwapped).toBe(false);
    expect(afterSwap.hud.enemy.hp).toBe(enemyHpBefore - expectedSteal);
    expect(afterSwap.hud.player.hp).toBe(Math.min(BASE_MAX_HP, playerHpBefore + expectedSteal));
    expect(afterSwap.hud.hpSwapNotarizeAvailable).toBe(false);

    // 同一波再次触发互换不可再次公证
    engine.debugTriggerScam('HP_BAR_SWAP');
    expect(engine.getRenderSnapshot().hud.hpSwapNotarizeAvailable).toBe(false);
  });

  it('桌边禁忌道具 USE_DESK_TOOL：红笔划掉清诈骗沉默精英，透支借贷 +45 能量并锁能 80 ticks', () => {
    const engine = new BattleEngine({ seed: 5005, scenario: 'PVP_STANDARD' });
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });
    const ctx = engine.getRuleContext();

    // 准备一个带 BUFF_HASTE 的精英敌人和 1 条假公告
    const [elite] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4500, y: 6000 } });
    elite.tier = 'ELITE';
    ctx.applyStatus(elite.entityId, {
      type: 'BUFF_HASTE',
      sourceEntityId: null,
      expiresTick: engine.tick + 200,
      value: 1,
      stacks: 1,
    });
    // 同时触发多条活动 UI 诈骗（假公告 / 假广告 / 血条互换 / 单方面 2x / 逃跑卡牌）
    engine.debugTriggerScam('FAKE_SYSTEM_ANNOUNCEMENT');
    engine.debugTriggerScam('FAKE_AD_POPUP');
    engine.debugTriggerScam('HP_BAR_SWAP');
    engine.debugTriggerScam('UNILATERAL_SPEED_UP');
    engine.debugTriggerScam('RUNAWAY_CARD');
    expect(engine.getRenderSnapshot().hud.activeScams.length).toBeGreaterThanOrEqual(4);

    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'REDACTION', tick: engine.tick });
    const afterRedact = engine.getRenderSnapshot();
    expect(afterRedact.hud.activeScams).toHaveLength(0);
    expect(afterRedact.hud.isHpSwapped).toBe(false);
    expect(afterRedact.hud.draftCards.every((card) => card.dodgeRemaining === 0)).toBe(true);
    expect(elite.statuses.some((s) => s.type === 'BUFF_HASTE')).toBe(false);
    expect(elite.statuses.some((s) => s.type === 'SILENCED')).toBe(true);
    expect(afterRedact.visualCues.some((c) => c.type === 'REDACTION_SLASH')).toBe(true);
    expect(
      afterRedact.hud.deskTools?.find((t) => t.toolId === 'REDACTION')?.usesRemaining,
    ).toBe(0);

    // 先花光部分能量再透支借贷（确保借贷后 <= DEPLOY_ENERGY_MAX）
    while ((engine.getRenderSnapshot().hud.player.deployEnergy ?? 0) > 55) {
      const card = engine.getRenderSnapshot().hud.draftCards[0];
      engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: card.cardId, tick: engine.tick });
    }
    const beforeOverdraft = engine.getRenderSnapshot().hud.player.deployEnergy ?? 0;
    expect(beforeOverdraft).toBeLessThanOrEqual(55);

    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'OVERDRAFT', tick: engine.tick });
    const afterOverdraft = engine.getRenderSnapshot();
    expect(afterOverdraft.hud.player.deployEnergy).toBe(beforeOverdraft + 45);
    expect(afterOverdraft.hud.energyLockTicks).toBe(80);
    expect(
      afterOverdraft.hud.deskTools?.find((t) => t.toolId === 'OVERDRAFT')?.usesRemaining,
    ).toBe(0);

    // 锁定期间推进 20 ticks 不自然回复能量
    const lockedEnergy = afterOverdraft.hud.player.deployEnergy ?? 0;
    for (let i = 0; i < 20; i += 1) engine.stepTick();
    expect(engine.getRenderSnapshot().hud.player.deployEnergy).toBe(lockedEnergy);
    expect(engine.getRenderSnapshot().hud.energyLockTicks).toBe(60);
  });

  it('Boss 幕间穹顶破窗追击：击碎 2 枚弱点触发 GLASS_SHATTER，提前震落 Boss 并眩晕 40 ticks', () => {
    const engine = new BattleEngine({ seed: 5006 });
    engine.startScenario('BOSS_LANDLADY');
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });

    const [wall] = engine.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: PLAYER_BASE_POS.x, y: PLAYER_BASE_POS.y - 1200 },
    });
    wall.maxHp = 999999;
    wall.hp = 999999;
    wall.attack = 0;
    wall.moveSpeed = 0;

    const boss = engine.getActiveBossState()!;
    engine.getRuleContext().dispatchDamage(null, boss.entityId, 99999, ['DIRECT'], 0);
    expect(boss.stageState).toBe('RETREATING');

    // 推进至 INTERMISSION 并压制非 Boss 敌人攻击，防止测试期间基地被偷
    for (let i = 0; i < 25 && boss.stageState !== 'INTERMISSION'; i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.stageState).toBe('INTERMISSION');
    const wps = engine.getRenderSnapshot().hud.domeWeakpoints ?? [];
    expect(wps).toHaveLength(2);
    expect(wps.every((w) => !w.cracked)).toBe(true);
    expect(wps.every((w) => w.pos.y === 6900)).toBe(true);

    // 击碎全部 2 枚弱点
    engine.dispatchCommand({
      type: 'CRACK_DOME_WEAKPOINT',
      weakpointId: wps[0].weakpointId,
      tick: engine.tick,
    });
    engine.dispatchCommand({
      type: 'CRACK_DOME_WEAKPOINT',
      weakpointId: wps[1].weakpointId,
      tick: engine.tick,
    });
    const afterCrack = engine.getRenderSnapshot();
    expect(afterCrack.visualCues.filter((c) => c.type === 'GLASS_SHATTER')).toHaveLength(2);
    expect(boss.intermissionTicksRemaining).toBe(0);
    expect(afterCrack.hud.counterBannerText).toContain('破窗追击');

    // 24-tick 高优先级保护锁：普通短横幅不能立刻覆盖【破窗追击！】
    engine.getRuleContext().emitVisualCue({
      type: 'COUNTER_BANNER',
      text: '【镜面处刑！弹杀敌军！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('破窗追击');

    // 推进 25 ticks 保护锁解除后，普通短横幅可正常更新
    for (let i = 0; i < 25; i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    engine.getRuleContext().emitVisualCue({
      type: 'COUNTER_BANNER',
      text: '【镜面处刑！弹杀敌军！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('镜面处刑');

    // 若尚未回到 ENGAGED，继续推进直至 Boss 落地眩晕
    for (let i = 0; i < 20 && boss.stageState !== 'ENGAGED'; i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.stageState).toBe('ENGAGED');
    const bossEntity = engine.getRuleContext().getEntity(boss.entityId)!;
    const stunStatus = bossEntity.statuses.find((s) => s.type === 'STUNNED');
    expect(stunStatus).toBeDefined();
    expect((stunStatus?.expiresTick ?? 0) - engine.tick).toBeGreaterThanOrEqual(13);
  });
});
