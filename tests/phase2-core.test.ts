import { describe, expect, it } from 'vitest';
import { BattleEngine, evaluateSystemSlots, getActiveSystemCount, PLAYER_BASE_POS } from '@/core';
import { UNIT_CONFIG_MAP, validateDeck } from '@/data';
import type { DeckValidationResult } from '@/types';

describe('Phase 2 Core：3 处遗留收口回归', () => {
  it('B03 时间债主挂 CAUSAL_DEBT 后击杀 B02 SL 死士，瞬时读档复活触发债务结算反杀', () => {
    const engine = new BattleEngine({ seed: 6001, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    const [creditor] = ctx.spawnUnit({ unitId: 'B03', faction: 'PLAYER', pos: { x: 4500, y: 7800 } });
    const [soldier] = ctx.spawnUnit({ unitId: 'B02', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });

    // 挂上 150% 因果债账单并打入生前承伤
    ctx.applyStatus(soldier.entityId, {
      type: 'CAUSAL_DEBT',
      sourceEntityId: creditor.entityId,
      expiresTick: engine.tick + 120,
      value: 15000,
      stacks: 1,
    });
    // 一次性致死伤害：触发 B02 onBeforeDeath 瞬时满血复活 → Stage 7 回调 handleReviveCompleted 追讨 150% 债务 → 再度击杀
    ctx.dispatchDamage(creditor.entityId, soldier.entityId, soldier.maxHp, ['DIRECT'], 0);
    expect(soldier.reviveCount).toBe(1);
    expect(soldier.lifecycle).toBe('DEAD');
  });

  it('非高优 COUNTER_BANNER 敌方过滤与冷却限流，且绝不覆盖【破窗追击！】24-tick 保护锁', () => {
    const engine = new BattleEngine({ seed: 6002, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();
    const [enemyHammer] = ctx.spawnUnit({ unitId: 'D06', faction: 'ENEMY', pos: { x: 4500, y: 6500 } });

    // 敌方触发常规横幅被过滤
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      entityId: enemyHammer.entityId,
      text: '【概念重锤！复活资格粉碎！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toBeNull();

    // 我方常规横幅触发后 24 ticks 内限流防刷屏
    const [allyHammer] = ctx.spawnUnit({ unitId: 'D06', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      entityId: allyHammer.entityId,
      text: '【概念重锤！复活资格粉碎！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('概念重锤');
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      entityId: allyHammer.entityId,
      text: '【越界处刑！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('概念重锤');

    // 高优【破窗追击！】覆盖并锁定 24 ticks
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      text: '【破窗追击！穹顶击碎！】',
      durationTicks: 46,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('破窗追击');
    for (let i = 0; i < 10; i += 1) engine.stepTick();
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      entityId: allyHammer.entityId,
      text: '【越界处刑！】',
      durationTicks: 30,
    });
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('破窗追击');
  });

  it('validateDeck 复用 @/types 的 DeckValidationResult 契约', () => {
    const result: DeckValidationResult = validateDeck(
      ['A01', 'A02', 'B01', 'C03'],
      ['A01', 'A02', 'B01', 'C03'],
      UNIT_CONFIG_MAP,
    );
    expect(result.valid).toBe(true);
    expect(result.count).toBe(4);
  });
});

describe('Phase 2 Core：7 个高难核心兵种', () => {
  it('B05 平行宇宙投影：第 3 次普攻拉出残影，且受最多 3 个残影上限保护', () => {
    const engine = new BattleEngine({ seed: 6101, scenario: 'PVP_STANDARD' });
    const draft = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft.cardId, tick: engine.tick });
    const ctx = engine.getRuleContext();

    const [echoOwner] = ctx.spawnUnit({ unitId: 'B05', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    const [target] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4500, y: 7800 } });
    target.maxHp = 999999;
    target.hp = 999999;
    target.attack = 0;
    echoOwner.attackIntervalTicks = 5;

    for (let i = 0; i < 90; i += 1) engine.stepTick();
    const echoes = ctx
      .getAliveEntities('PLAYER')
      .filter((e) => e.unitId === 'B05' && e.customCounters.isEcho === 1);
    expect(echoes.length).toBeGreaterThanOrEqual(1);
    expect(echoes.length).toBeLessThanOrEqual(3);
  });

  it('B06 存档点寄生物：死后留可打爆存档点 5 秒拉回阵亡友军，READ_ONLY 区阻断', () => {
    const engine = new BattleEngine({ seed: 6102, scenario: 'PVP_STANDARD' });
    const draft = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft.cardId, tick: engine.tick });
    const ctx = engine.getRuleContext();

    const [ally] = ctx.spawnUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 4300, y: 8200 } });
    ctx.dispatchDamage(null, ally.entityId, 99999, ['DIRECT'], 0);
    expect(ally.lifecycle).toBe('DEAD');

    const [parasite] = ctx.spawnUnit({ unitId: 'B06', faction: 'PLAYER', pos: { x: 4500, y: 8200 } });
    ctx.dispatchDamage(null, parasite.entityId, 99999, ['DIRECT'], 0);

    const savePoints = ctx
      .getAliveEntities('PLAYER')
      .filter((e) => e.unitId === 'B06' && e.customCounters.isSavePoint === 1);
    expect(savePoints).toHaveLength(1);
    // 防止场景随机敌军在 5 秒读条内提前打爆存档点
    savePoints[0].maxHp = 99999;
    savePoints[0].hp = 99999;

    for (let i = 0; i < 105; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) e.attack = 0;
      engine.stepTick();
    }
    expect(ally.lifecycle).toBe('ALIVE');
    expect(ally.hp).toBeGreaterThan(0);
  });

  it('C01 伪人：开局 DISGUISED 潜行，被 AOE 或 A05 逼出原形后首刀打出背刺暴击', () => {
    const engine = new BattleEngine({ seed: 6103, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    const [mimic] = ctx.spawnUnit({ unitId: 'C01', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    expect(ctx.hasStatus(mimic, 'DISGUISED')).toBe(true);

    // 受到 AOE 伤害提前逼出原形
    ctx.dispatchDamage(null, mimic.entityId, 50, ['AOE'], 0);
    expect(ctx.hasStatus(mimic, 'DISGUISED')).toBe(false);

    // 验证 A05 也能在 tick 内识破另一只伪人
    const [mimic2] = ctx.spawnUnit({ unitId: 'C01', faction: 'PLAYER', pos: { x: 6000, y: 8000 } });
    ctx.spawnUnit({ unitId: 'A05', faction: 'ENEMY', pos: { x: 6000, y: 8000 } });
    const draft = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft.cardId, tick: engine.tick });
    engine.stepTick();
    expect(ctx.hasStatus(mimic2, 'DISGUISED')).toBe(false);
  });

  it('C05 扭曲护士：周围敌方受直接伤害转为护盾与攻击力，NON_DIRECT 不触发', () => {
    const engine = new BattleEngine({ seed: 6104, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    const [nurse] = ctx.spawnUnit({ unitId: 'C05', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    const [enemy] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 4600, y: 8000 } });
    const baseAtk = nurse.attack;

    ctx.dispatchDamage(null, enemy.entityId, 200, ['NON_DIRECT'], 0);
    expect(nurse.shield).toBe(0);
    expect(nurse.attack).toBe(baseAtk);

    ctx.dispatchDamage(null, enemy.entityId, 200, ['DIRECT'], 0);
    expect(nurse.shield).toBe(70);
    expect(nurse.attack).toBe(baseAtk + 40);
  });

  it('E01 失控改写墨水团：铺设 INK_BLACKOUT 区并挂 IFF_DISABLED', () => {
    const engine = new BattleEngine({ seed: 6105, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    const [ally] = ctx.spawnUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 4600, y: 8000 } });
    ctx.spawnUnit({ unitId: 'E01', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });

    expect(ctx.getZones('INK_BLACKOUT').length).toBeGreaterThanOrEqual(1);
    expect(ctx.hasStatus(ally, 'IFF_DISABLED')).toBe(true);
  });

  it('E04 碎裂的风铃：暴击/反制响满 5 次抹除多方一半单位，受 A04 静音消音阻断', () => {
    const engine = new BattleEngine({ seed: 6106, scenario: 'PVP_STANDARD' });
    const ctx = engine.getRuleContext();

    const [chime] = ctx.spawnUnit({ unitId: 'E04', faction: 'PLAYER', pos: { x: 4500, y: 8000 } });
    for (let i = 0; i < 6; i += 1) {
      ctx.spawnUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2000 + i * 300, y: 6000 } });
    }
    const [dummy] = ctx.spawnUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 7000, y: 6000 } });
    dummy.maxHp = 99999;
    dummy.hp = 99999;

    for (let i = 0; i < 5; i += 1) {
      ctx.dispatchDamage(null, dummy.entityId, 10, ['DIRECT', 'CRITICAL'], 0);
    }
    const aliveEnemies = ctx.getAliveEntities('ENEMY').length;
    expect(aliveEnemies).toBeLessThan(7);

    // 挂 SILENCED 后无法继续充能
    ctx.applyStatus(chime.entityId, {
      type: 'SILENCED',
      sourceEntityId: null,
      expiresTick: engine.tick + 100,
      value: 1,
      stacks: 1,
    });
    const prevCount = chime.customCounters.chimeCount ?? 0;
    ctx.dispatchDamage(null, dummy.entityId, 10, ['DIRECT', 'CRITICAL'], 0);
    expect(chime.customCounters.chimeCount ?? 0).toBe(prevCount);
  });

  it('E05 切面投影（失控版）：3 形态同生，每 60 ticks 确定性轮换位置与血量', () => {
    const engine = new BattleEngine({ seed: 6107, scenario: 'PVP_STANDARD' });
    const draft = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft.cardId, tick: engine.tick });
    const ctx = engine.getRuleContext();

    const prisms = ctx.spawnUnit({
      unitId: 'E05',
      faction: 'PLAYER',
      pos: { x: 4500, y: 8000 },
      count: 3,
    });
    expect(prisms).toHaveLength(3);
    expect(prisms.map((p) => p.customCounters.prismForm)).toEqual([0, 1, 2]);
    // 暴躁带 BUFF_HASTE，冷漠带 INVINCIBLE
    expect(ctx.hasStatus(prisms[0], 'BUFF_HASTE')).toBe(true);
    prisms[0].hp = 300;
    prisms[1].hp = 600;
    prisms[2].hp = 900;
    prisms[0].moveSpeed = 0;
    prisms[1].moveSpeed = 0;
    prisms[2].moveSpeed = 0;

    for (let i = 0; i < 61; i += 1) {
      for (const e of ctx.getAliveEntities('ENEMY')) e.attack = 0;
      engine.stepTick();
    }
    expect(prisms[0].hp).toBe(900);
    expect(prisms[1].hp).toBe(300);
    expect(prisms[2].hp).toBe(600);
  });
});

describe('Phase 2 Core：残缺系统槽位冲突评估器、运行时与操作日志', () => {
  it('evaluateSystemSlots 正确计算 S01↔S04、S05↔S08 对称冲突与 Boss 免疫', () => {
    const evals = evaluateSystemSlots(['S01', 'S04', 'S02'], ['S02']);
    expect(evals.find((e) => e.systemId === 'S01')?.effectivenessBps).toBe(5000);
    expect(evals.find((e) => e.systemId === 'S04')?.effectivenessBps).toBe(5000);
    expect(evals.find((e) => e.systemId === 'S01')?.conflictedWith).toEqual(['S04']);
    expect(evals.find((e) => e.systemId === 'S02')?.disabledByBoss).toBe(true);
    expect(evals.find((e) => e.systemId === 'S02')?.effectivenessBps).toBe(0);
    expect(getActiveSystemCount(['S01', 'S04', 'S02'], ['S02'])).toBe(2);

    const evals2 = evaluateSystemSlots(['S05', 'S08']);
    expect(evals2.find((e) => e.systemId === 'S05')?.effectivenessBps).toBe(5000);
    expect(evals2.find((e) => e.systemId === 'S08')?.effectivenessBps).toBe(5000);
  });

  it('A03 读取 getActiveSystemCount；S07 触发 2 次自毁；跨线操作日志记录刷新/加速/红笔', () => {
    const engine = new BattleEngine({ seed: 6201, scenario: 'PVP_STANDARD' });
    engine.equipSystem('S01');
    engine.equipSystem('S04');
    engine.equipSystem('S07');
    expect(engine.getRuleContext().getActiveSystemCount?.('PLAYER')).toBe(3);

    engine.dispatchCommand({ type: 'REFRESH_DRAFT', tick: engine.tick });
    engine.dispatchCommand({ type: 'TOGGLE_SPEED', requested2x: true, tick: engine.tick });
    const draft = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft.cardId, tick: engine.tick });
    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'REDACTION', tick: engine.tick });

    const stats = engine.getActionLogStats();
    expect(stats.refreshCount).toBe(1);
    expect(stats.speedToggleCount).toBe(1);
    expect(stats.redactionUseCount).toBe(1);

    // 连续两回合结算触发 S07 自毁并移除
    engine.applyBaseDamage('ENEMY', 1000);
    engine.stepTick();
    expect(engine.getRenderSnapshot().hud.ownedSystemIds).toContain('S07');

    engine.dispatchCommand({ type: 'START_NEXT_ROUND', tick: engine.tick });
    const draft2 = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draft2.cardId, tick: engine.tick });
    engine.applyBaseDamage('ENEMY', 1000);
    engine.stepTick();
    expect(engine.getRenderSnapshot().hud.ownedSystemIds).not.toContain('S07');
    expect(engine.getNarrativeLog().lastChapterBanner).toContain('零号切面');
  });
});

describe('Phase 2 Core：3 大跨时间线终极 Boss（三阶段演出 + 破局闭环）', () => {
  it('BOSS_PSEUDO_GOD：常规伤害钳制为 1 → C03 必成反噬穿透打穿 P1 → 破窗震落 P2 → 击破 P3', () => {
    const engine = new BattleEngine({ seed: 7001 });
    engine.startScenario('BOSS_PSEUDO_GOD');
    const boss = engine.getActiveBossState()!;
    expect(boss.guaranteedProcActive).toBe(true);
    expect(boss.rankCrushCap).toBe(1);
    expect(engine.getRenderSnapshot().hud.bossChapterBanner).toContain('零号切面');
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'C03',
      'E02',
      'B03',
    ]);

    // 常规直伤钳制为 1
    const hpBefore = boss.phaseHp;
    engine.getRuleContext().dispatchDamage(null, boss.entityId, 500, ['DIRECT'], 0);
    expect(boss.phaseHp).toBe(hpBefore - 1);

    // 投放 C03 薛定谔的鹅触发 100% 必成反噬穿透位阶压制
    const [goose] = engine.getRuleContext().spawnUnit({
      unitId: 'C03',
      faction: 'PLAYER',
      pos: { x: 4500, y: 4600 },
    });
    engine.getRuleContext().dispatchDamage(boss.entityId, goose.entityId, 100, ['DIRECT'], 0);
    expect(boss.phaseHp).toBe(hpBefore - 1 - 1200);
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('必成反噬');

    // 打穿 P1 → 撤退返 +30 能量 → 幕间破窗震落 P2 → 击破 P3 胜利
    engine.getRuleContext().dispatchDamage(null, boss.entityId, 99999, ['TRUE_DAMAGE', 'SELF_DESTRUCT'], 1);
    expect(boss.stageState).toBe('RETREATING');
    for (let i = 0; i < 25 && boss.stageState !== 'INTERMISSION'; i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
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
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.currentPhaseIndex).toBe(2);
    expect(boss.stageState).toBe('ENGAGED');

    engine.getRuleContext().dispatchDamage(null, boss.entityId, 99999, ['TRUE_DAMAGE', 'SELF_DESTRUCT'], 1);
    for (let i = 0; i < 210 && !(boss.currentPhaseIndex === 3 && boss.stageState === 'ENGAGED'); i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    expect(boss.currentPhaseIndex).toBe(3);
    engine.getRuleContext().dispatchDamage(null, boss.entityId, 99999, ['TRUE_DAMAGE', 'SELF_DESTRUCT'], 1);
    expect(engine.getPhase()).toBe('ROUND_RESULT');
    expect(engine.getRenderSnapshot().settlement?.didWin).toBe(true);
  });

  it('BOSS_PARADOX_BOX：3 间矛盾房间 + 回血变真伤 → E01 涂抹隔断触发规则对冲自爆破防', () => {
    const engine = new BattleEngine({ seed: 7002 });
    engine.startScenario('BOSS_PARADOX_BOX');
    const boss = engine.getActiveBossState()!;
    const rooms = engine.getRenderSnapshot().paradoxRooms ?? [];
    expect(rooms).toHaveLength(3);
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'E01',
      'E02',
      'D06',
    ]);

    // 找到 HEAL_TO_TRUE_DMG 房间并验证回血转真伤
    const healRoom = rooms.find((r) => r.rule === 'HEAL_TO_TRUE_DMG')!;
    const [victim] = engine.getRuleContext().spawnUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: 4500, y: Math.floor((healRoom.yMin + healRoom.yMax) / 2) },
    });
    const hpBeforeHeal = victim.hp;
    engine.getRuleContext().healEntity(victim.entityId, 200, null);
    expect(victim.hp).toBeLessThan(hpBeforeHeal);

    // 投放 E01 改写墨水团覆盖隔断线 y=5400 → 触发规则对冲自爆，剥除无坐标态、眩晕、扣 65% phaseMaxHp
    const p1Max = boss.phaseMaxHp;
    engine.getRuleContext().spawnUnit({ unitId: 'E01', faction: 'PLAYER', pos: { x: 4500, y: 5400 } });
    expect(boss.isUncoordinated).toBe(false);
    expect(boss.phaseHp).toBe(p1Max - Math.floor((p1Max * 6500) / 10000));
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('规则对冲自爆');
  });

  it('BOSS_ABSOLUTE_NUM：碾碎机制伤害 → E02 扫出 3 供能桩 → REDACTION 不误删 → 全毁破防', () => {
    const engine = new BattleEngine({ seed: 7003 });
    engine.startScenario('BOSS_ABSOLUTE_NUM');
    const boss = engine.getActiveBossState()!;
    expect(boss.numericCrushActive).toBe(true);
    expect(engine.getRenderSnapshot().hud.draftCards.map((c) => c.unitId)).toEqual([
      'E02',
      'E01',
      'D04',
    ]);

    // 机制类伤害（反伤 / 概念狙击）被绝对数值碾碎
    const hpBefore = boss.phaseHp;
    const ev = engine.getRuleContext().dispatchDamage(null, boss.entityId, 500, ['CONCEPT_SNIPE'], 0);
    expect(ev.cancelled).toBe(true);
    expect(boss.phaseHp).toBe(hpBefore);

    // 放置 E02 调频雷达扫描显形 3 座隐藏供能桩
    engine.getRuleContext().spawnUnit({ unitId: 'E02', faction: 'PLAYER', pos: { x: PLAYER_BASE_POS.x, y: 8000 } });
    for (let i = 0; i < 22; i += 1) {
      for (const e of engine.getRuleContext().getAliveEntities('ENEMY')) {
        if (e.tier !== 'BOSS') e.attack = 0;
      }
      engine.stepTick();
    }
    const pylons = engine.getRenderSnapshot().powerPylons ?? [];
    expect(pylons).toHaveLength(3);

    // 红笔划掉不误删 UI 供能桩（UI_HIDDEN_AVATAR 豁免）
    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'REDACTION', tick: engine.tick });
    expect(
      engine.getRenderSnapshot().hud.activeScams.some((s) => s.type === 'UI_HIDDEN_AVATAR'),
    ).toBe(true);

    // 击碎 2 座后排供能桩 + 点击 3 次 UI 供能桩 → 解除 numericCrushActive 并破防扣 45% phaseMaxHp
    for (const p of pylons) {
      if (p.slot === 'BATTLEFIELD_REAR') {
        engine.getRuleContext().dispatchDamage(null, p.pylonEntityId, 9999, ['DIRECT'], 0);
      } else {
        for (let k = 0; k < 3; k += 1) {
          engine.dispatchCommand({
            type: 'CLICK_UI_AVATAR',
            avatarEntityId: p.pylonEntityId,
            tick: engine.tick,
          });
        }
      }
    }
    expect(boss.numericCrushActive).toBe(false);
    expect(boss.isUncoordinated).toBe(false);
    expect(engine.getRenderSnapshot().hud.counterBannerText).toContain('供能桩全部切断');
  });
});
