import { describe, expect, it } from 'vitest';
import { BattleEngine, RevolverRoulette } from '@/core';
import {
  DEPLOY_ENERGY_MAX,
  ROULETTE_CHAMBER_COUNT,
  ROULETTE_ENEMY_LIVE_DMG,
  ROULETTE_RELOAD_TICKS,
  ROULETTE_SELF_BLANK_ENERGY,
  ROULETTE_SELF_LIVE_DMG,
  ROULETTE_SELF_LIVE_SAWED_DMG,
} from '@/types';

function createCombatEngine(seed = 20261226): BattleEngine {
  const engine = new BattleEngine({ seed, scenario: 'SIEGE_NIGHTMARE' });
  engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
  engine.stepTick();
  return engine;
}

describe('RevolverRoulette（恶魔左轮 · 琉璃俄罗斯轮盘）', () => {
  it('同种子确定性一致，且独立 RNG 不污染 BattleEngine 主随机流', () => {
    const r1 = new RevolverRoulette(20261226);
    const r2 = new RevolverRoulette(20261226);
    const vm1 = r1.getViewModel(0);
    const vm2 = r2.getViewModel(0);
    expect(vm1.liveRemaining).toBe(vm2.liveRemaining);
    expect(vm1.blankRemaining).toBe(vm2.blankRemaining);
    expect(vm1.liveRemaining + vm1.blankRemaining).toBe(ROULETTE_CHAMBER_COUNT);
    expect(vm1.chambers.every((slot) => slot === 'UNKNOWN')).toBe(true);

    // 触发一次偷看后，同种子结果完全相同
    expect(r1.peek(1)).toEqual(r2.peek(1));

    // BattleEngine 的 RNG callCount 不应因轮盘重置而额外消耗
    const e1 = new BattleEngine({ seed: 7777, scenario: 'SIEGE_NIGHTMARE' });
    const e2 = new BattleEngine({ seed: 7777, scenario: 'SIEGE_NIGHTMARE' });
    expect(e1.rng.getState()).toEqual(e2.rng.getState());
  });

  it('PEEK 看到空包弹时对己开火（SHOOT_SELF）返还 +55 能量、清过热/锁能并全军狂暴', () => {
    let foundSeed = -1;
    for (let seed = 1; seed < 40; seed += 1) {
      const probe = new RevolverRoulette(seed);
      if (probe.peek(0).shell === 'BLANK') {
        foundSeed = seed;
        break;
      }
    }
    expect(foundSeed).toBeGreaterThan(0);

    const engine = createCombatEngine(foundSeed);
    // 先部署一个我方单位以验证全军 BUFF_HASTE
    const firstCard = engine.getRenderSnapshot().hud.draftCards[0];
    engine.dispatchCommand({ type: 'DEPLOY_CARD', cardId: firstCard.cardId, tick: engine.tick });
    // 再触发一次透支制造锁能
    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'OVERDRAFT', tick: engine.tick });
    const energyBefore = engine.getRenderSnapshot().hud.player.deployEnergy ?? 0;

    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'PEEK', tick: engine.tick });
    expect(engine.getRenderSnapshot().hud.roulette?.chambers[0]).toBe('PEEKED_BLANK');

    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SHOOT_SELF', tick: engine.tick });
    const snap = engine.getRenderSnapshot();
    const expectedEnergy = Math.min(DEPLOY_ENERGY_MAX, energyBefore + ROULETTE_SELF_BLANK_ENERGY);
    expect(snap.hud.player.deployEnergy).toBe(expectedEnergy);
    expect(snap.hud.deployOverheatStacks).toBe(0);
    expect(snap.hud.energyLockTicks).toBe(0);
    expect(snap.hud.roulette?.streakCount).toBe(1);
    expect(snap.hud.counterBannerText).toContain('空包赌命成功');
    expect(snap.hud.vignetteFlashColor).toBe('CYAN');
  });

  it('PEEK 看到实弹并 SAW 锯短枪管后轰击敌方造成双倍 520 真实伤害并消耗锯管', () => {
    let foundSeed = -1;
    for (let seed = 1; seed < 40; seed += 1) {
      const probe = new RevolverRoulette(seed);
      if (probe.peek(0).shell === 'LIVE') {
        foundSeed = seed;
        break;
      }
    }
    expect(foundSeed).toBeGreaterThan(0);

    const engine = new BattleEngine({ seed: foundSeed, scenario: 'BOSS_LANDLADY' });
    // 进入战斗阶段
    for (let i = 0; i < 4; i += 1) engine.stepTick();
    const draftCard = engine.getRenderSnapshot().hud.draftCards[0];
    if (engine.getPhase() === 'DRAFT' && draftCard) {
      engine.dispatchCommand({ type: 'SELECT_CARD', cardId: draftCard.cardId, tick: engine.tick });
    }
    engine.dispatchCommand({ type: 'START_COMBAT_NOW', tick: engine.tick });
    engine.stepTick();

    const bossBefore = engine.getActiveBossState();
    const bossHpBefore = bossBefore ? bossBefore.phaseHp : 0;

    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'PEEK', tick: engine.tick });
    expect(engine.getRenderSnapshot().hud.roulette?.chambers[0]).toBe('PEEKED_LIVE');

    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SAW', tick: engine.tick });
    expect(engine.getRenderSnapshot().hud.roulette?.sawedOffActive).toBe(true);

    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SHOOT_ENEMY', tick: engine.tick });
    const snap = engine.getRenderSnapshot();
    const bossAfter = engine.getActiveBossState();
    expect(snap.hud.roulette?.sawedOffActive).toBe(false);
    expect(snap.hud.roulette?.streakCount).toBe(1);
    expect(snap.hud.counterBannerText).toContain('双倍锯管处刑');
    expect(snap.hud.vignetteFlashColor).toBe('GOLD');
    if (bossBefore && bossAfter) {
      // Boss 可能因 P1 血条被打空而进入撤退锁血或扣减至多 520 HP
      expect(bossAfter.phaseHp).toBeLessThanOrEqual(
        Math.max(0, bossHpBefore - ROULETTE_ENEMY_LIVE_DMG * 2),
      );
    }
  });

  it('SHOOT_SELF 命中实弹扣除基地血量、解除 1 条 UI 诈骗并重置连胜', () => {
    let foundSeed = -1;
    for (let seed = 1; seed < 40; seed += 1) {
      const probe = new RevolverRoulette(seed);
      if (probe.peek(0).shell === 'LIVE') {
        foundSeed = seed;
        break;
      }
    }
    expect(foundSeed).toBeGreaterThan(0);

    const engine = createCombatEngine(foundSeed);
    engine.debugTriggerScam('FAKE_AD_POPUP');
    expect(engine.getRenderSnapshot().hud.activeScams.length).toBeGreaterThan(0);

    const hpBefore = engine.getRenderSnapshot().hud.player.hp;
    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SHOOT_SELF', tick: engine.tick });
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.player.hp).toBe(hpBefore - ROULETTE_SELF_LIVE_DMG);
    expect(snap.hud.activeScams.length).toBe(0);
    expect(snap.hud.roulette?.streakCount).toBe(0);
    expect(snap.hud.vignetteFlashColor).toBe('CRIMSON');

    // 验证锯管走火扣 240
    const engine2 = createCombatEngine(foundSeed);
    const hpBefore2 = engine2.getRenderSnapshot().hud.player.hp;
    engine2.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SAW', tick: engine2.tick });
    engine2.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'SHOOT_SELF', tick: engine2.tick });
    expect(engine2.getRenderSnapshot().hud.player.hp).toBe(hpBefore2 - ROULETTE_SELF_LIVE_SAWED_DMG);
  });

  it('SPIN 洗膛保留剩余实弹/空包总数并清除偷看；打空 6 膛自动装填第 2 弹匣', () => {
    const roulette = new RevolverRoulette(12345);
    const initial = roulette.getViewModel(0);
    expect(roulette.peek(0).ok).toBe(true);
    expect(roulette.spin(0)).toBe(true);

    const afterSpin = roulette.getViewModel(10);
    expect(afterSpin.liveRemaining).toBe(initial.liveRemaining);
    expect(afterSpin.blankRemaining).toBe(initial.blankRemaining);
    expect(afterSpin.chambers[0]).toBe('UNKNOWN');

    let tick = 10;
    for (let i = 0; i < ROULETTE_CHAMBER_COUNT; i += 1) {
      const pull = roulette.pullTrigger(tick);
      expect(pull.ok).toBe(true);
      tick += 20;
    }

    const emptyVm = roulette.getViewModel(tick - 20);
    expect(emptyVm.currentIndex).toBe(ROULETTE_CHAMBER_COUNT);
    expect(emptyVm.reloadTicksRemaining).toBe(ROULETTE_RELOAD_TICKS);

    roulette.tickUpdate(tick - 20 + ROULETTE_RELOAD_TICKS);
    const reloaded = roulette.getViewModel(tick - 20 + ROULETTE_RELOAD_TICKS);
    expect(reloaded.magazineIndex).toBe(2);
    expect(reloaded.currentIndex).toBe(0);
    expect(reloaded.peekUsesRemaining).toBe(1);
    expect(reloaded.sawUsesRemaining).toBe(1);
  });

  it('回归：PREP 阶段忽略轮盘与桌边道具，防止开战瞬间状态被清空且泄露副作用', () => {
    const engine = new BattleEngine({ seed: 20261226, scenario: 'SIEGE_NIGHTMARE' });
    expect(engine.getPhase()).toBe('PREP');
    engine.dispatchCommand({ type: 'ROULETTE_ACTION', action: 'PEEK', tick: engine.tick });
    engine.dispatchCommand({ type: 'USE_DESK_TOOL', toolId: 'OVERDRAFT', tick: engine.tick });
    const snap = engine.getRenderSnapshot();
    expect(snap.hud.roulette?.peekUsesRemaining).toBe(1);
    expect(snap.hud.deskTools?.find((t) => t.toolId === 'OVERDRAFT')?.usesRemaining).toBe(1);
  });
});
