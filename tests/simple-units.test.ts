import { describe, expect, it } from 'vitest';
import type { DamageEvent, DamageFlag } from '@/types';
import { UNIT_CONFIG_MAP } from '@/data';
import {
  A01_TRAFFIC_HUNTER_BEHAVIOR,
  A02_MIRROR_WALKER_BEHAVIOR,
  B01_REVIVE_GRUNT_BEHAVIOR,
  C02_WET_GHOST_BEHAVIOR,
  D01_HONEST_TRUCK_BEHAVIOR,
  D02_GATE_CAMPER_BEHAVIOR,
} from '@/units/simple';
import { MockRuleContext } from './helpers/mockRuleContext';

interface DamageEventInit {
  readonly sourceEntityId?: number | null;
  readonly targetEntityId: number;
  readonly amount: number;
  readonly flags?: readonly DamageFlag[];
  readonly propagationDepth?: 0 | 1;
  readonly cancelled?: boolean;
  readonly convertedToHeal?: boolean;
  readonly eventId?: number;
  readonly tick?: number;
}

function makeDamageEvent(init: DamageEventInit): DamageEvent {
  return {
    eventId: init.eventId ?? 1,
    sourceEntityId: init.sourceEntityId ?? null,
    targetEntityId: init.targetEntityId,
    originalAmount: init.amount,
    amount: init.amount,
    propagationDepth: init.propagationDepth ?? 0,
    flags: new Set(init.flags ?? []),
    cancelled: init.cancelled ?? false,
    convertedToHeal: init.convertedToHeal ?? false,
    tick: init.tick ?? 0,
  };
}

function createContext(tick = 0): MockRuleContext {
  return new MockRuleContext({ unitConfigs: UNIT_CONFIG_MAP, tick });
}

describe('A01 红绿灯猎手', () => {
  it('selectTarget 仅锁定移动中的敌方单位，站桩敌人完全无视；无移动目标返回 null', () => {
    const ctx = createContext();
    const hunter = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 1000, y: 1000 } });
    const stationary = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 1100, y: 1000 },
      isMoving: false,
    });
    const moving = ctx.createUnit({
      unitId: 'D02',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
      isMoving: true,
    });
    const allyMoving = ctx.createUnit({
      unitId: 'D02',
      faction: 'PLAYER',
      pos: { x: 1050, y: 1000 },
      isMoving: true,
    });

    const target =
      A01_TRAFFIC_HUNTER_BEHAVIOR.selectTarget?.(hunter, [stationary, moving, allyMoving], ctx) ??
      null;
    expect(target).not.toBeNull();
    expect(target?.entityId).toBe(moving.entityId);

    const noMovingTarget =
      A01_TRAFFIC_HUNTER_BEHAVIOR.selectTarget?.(hunter, [stationary, allyMoving], ctx) ?? null;
    expect(noMovingTarget).toBeNull();
  });

  it('onBeforeAttack 对移动中目标派发 DIRECT + CRITICAL 暴击伤害，站桩目标不派发', () => {
    const ctx = createContext();
    const hunter = ctx.createUnit({
      unitId: 'A01',
      faction: 'PLAYER',
      pos: { x: 1000, y: 1000 },
      attack: 120,
    });
    const moving = ctx.createUnit({
      unitId: 'D02',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
      isMoving: true,
    });

    const proceed = A01_TRAFFIC_HUNTER_BEHAVIOR.onBeforeAttack?.(hunter, moving, ctx);
    expect(proceed).toBe(false);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const event = ctx.dispatchedDamageEvents[0];
    expect(event.sourceEntityId).toBe(hunter.entityId);
    expect(event.targetEntityId).toBe(moving.entityId);
    expect(event.amount).toBe(288);
    expect(event.flags.has('DIRECT')).toBe(true);
    expect(event.flags.has('CRITICAL')).toBe(true);
    expect(event.propagationDepth).toBe(0);

    // 附近敌人受到 65% 暴击溅射（AOE + NON_DIRECT + CRITICAL = 187）
    const nearbyEnemy = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2400, y: 1000 },
      isMoving: false,
    });
    const thirdEnemy = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2200, y: 1200 },
      isMoving: false,
    });
    A01_TRAFFIC_HUNTER_BEHAVIOR.onBeforeAttack?.(hunter, moving, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(4);
    const splash = ctx.dispatchedDamageEvents[2];
    expect(splash.targetEntityId).toBe(nearbyEnemy.entityId);
    expect(splash.amount).toBe(187);
    expect(splash.flags.has('AOE')).toBe(true);
    expect(splash.flags.has('NON_DIRECT')).toBe(true);
    expect(splash.flags.has('CRITICAL')).toBe(true);
    expect(thirdEnemy.lifecycle).toBe('ALIVE');
    expect(
      ctx.visualCues.some(
        (cue) => cue.type === 'COUNTER_BANNER' && Boolean(cue.text?.includes('红灯违章处刑')),
      ),
    ).toBe(true);

    // 击杀目标时受 50 ticks 冷却保护，不重复刷横幅；冷却结束后再次触发
    const bannerCountBefore = ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER').length;
    moving.hp = 0;
    moving.lifecycle = 'DEAD';
    const stationary = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 1100, y: 1000 },
      isMoving: false,
    });
    const proceedStationary = A01_TRAFFIC_HUNTER_BEHAVIOR.onBeforeAttack?.(
      hunter,
      stationary,
      ctx,
    );
    expect(proceedStationary).toBe(false);
    expect(ctx.dispatchedDamageEvents).toHaveLength(4);

    // 冷却期内的移动暴击击杀不刷第二条横幅
    const moving2 = ctx.createUnit({
      unitId: 'D02',
      faction: 'ENEMY',
      pos: { x: 2050, y: 1000 },
      hp: 0,
      isMoving: true,
    });
    ctx.setTick(20);
    A01_TRAFFIC_HUNTER_BEHAVIOR.onBeforeAttack?.(hunter, moving2, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(
      bannerCountBefore,
    );

    // 冷却结束（>= 50 ticks）后再次触发
    ctx.setTick(55);
    A01_TRAFFIC_HUNTER_BEHAVIOR.onBeforeAttack?.(hunter, moving2, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(
      bannerCountBefore + 1,
    );
  });
});

describe('A02 镜面行者', () => {
  function setup(tick = 0) {
    const ctx = createContext(tick);
    const mirror = ctx.createUnit({
      unitId: 'A02',
      faction: 'PLAYER',
      pos: { x: 1000, y: 1000 },
      hp: 1800,
      maxHp: 1800,
    });
    const attacker = ctx.createUnit({
      unitId: 'A01',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
    });
    return { ctx, mirror, attacker };
  }

  it('反弹 135% 直接伤害为真实伤害给攻击者，且派生事件 propagationDepth 必须为 1', () => {
    const { ctx, mirror, attacker } = setup();
    const event = makeDamageEvent({
      sourceEntityId: attacker.entityId,
      targetEntityId: mirror.entityId,
      amount: 300,
      flags: ['DIRECT'],
    });
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);

    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const reflected = ctx.dispatchedDamageEvents[0];
    expect(reflected.sourceEntityId).toBe(mirror.entityId);
    expect(reflected.targetEntityId).toBe(attacker.entityId);
    expect(reflected.amount).toBe(405);
    expect(reflected.propagationDepth).toBe(1);
    expect(reflected.flags.has('REFLECTED')).toBe(true);
    expect(reflected.flags.has('TRUE_DAMAGE')).toBe(true);
    expect(reflected.flags.has('DIRECT')).toBe(false);

    // 反伤击杀攻击者时弹出专属横幅，并受 50 ticks 冷却限制
    attacker.hp = 0;
    attacker.lifecycle = 'DEAD';
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    expect(
      ctx.visualCues.filter(
        (cue) => cue.type === 'COUNTER_BANNER' && cue.text === '【镜面处刑！反伤弹杀敌军！】',
      ),
    ).toHaveLength(1);
    ctx.setTick(20);
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(1);
    ctx.setTick(55);
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(2);
  });

  it('propagationDepth = 1 的派生事件不再反伤，杜绝两只镜面行者无限弹球', () => {
    const { ctx, mirror } = setup();
    const mirror2 = ctx.createUnit({
      unitId: 'A02',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
      hp: 1800,
      maxHp: 1800,
    });
    const reflectedBack = makeDamageEvent({
      sourceEntityId: mirror.entityId,
      targetEntityId: mirror2.entityId,
      amount: 240,
      flags: ['REFLECTED'],
      propagationDepth: 1,
    });
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror2, reflectedBack, ctx);

    // 即便人为给 depth = 1 的事件打上 DIRECT 标记，也不得再派生
    const forged = makeDamageEvent({
      sourceEntityId: mirror.entityId,
      targetEntityId: mirror2.entityId,
      amount: 100,
      flags: ['DIRECT'],
      propagationDepth: 1,
    });
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror2, forged, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);
  });

  it('非 DIRECT / 已取消 / 已转治疗 / 无来源时均不反伤', () => {
    const { ctx, mirror, attacker } = setup();
    const cases: DamageEvent[] = [
      makeDamageEvent({
        sourceEntityId: attacker.entityId,
        targetEntityId: mirror.entityId,
        amount: 100,
        flags: ['AOE'],
      }),
      makeDamageEvent({
        sourceEntityId: attacker.entityId,
        targetEntityId: mirror.entityId,
        amount: 100,
        flags: ['DIRECT'],
        cancelled: true,
      }),
      makeDamageEvent({
        sourceEntityId: attacker.entityId,
        targetEntityId: mirror.entityId,
        amount: 100,
        flags: ['DIRECT'],
        convertedToHeal: true,
      }),
      makeDamageEvent({
        sourceEntityId: null,
        targetEntityId: mirror.entityId,
        amount: 100,
        flags: ['DIRECT'],
      }),
    ];
    for (const event of cases) {
      A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    }
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);
  });

  it('被 POLLUTED 污染时反伤失效', () => {
    const { ctx, mirror, attacker } = setup();
    ctx.applyStatus(mirror.entityId, {
      type: 'POLLUTED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const event = makeDamageEvent({
      sourceEntityId: attacker.entityId,
      targetEntityId: mirror.entityId,
      amount: 300,
      flags: ['DIRECT'],
    });
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);
  });
});

describe('B01 复活甲杂兵', () => {
  it('首次死亡进入 60 ticks 复活读条并阻止死亡，读条完成满血起立且只触发一次', () => {
    const ctx = createContext(100);
    const grunt = ctx.createUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 500, y: 500 } });
    grunt.hp = 0;

    const blocked = B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(grunt, null, ctx);
    expect(blocked).toBe(true);
    expect(grunt.lifecycle).toBe('REVIVING');
    expect(grunt.reviveCount).toBe(1);
    expect(grunt.reviveCompleteTick).toBe(160);

    ctx.setTick(159);
    B01_REVIVE_GRUNT_BEHAVIOR.onTick?.(grunt, ctx);
    expect(grunt.lifecycle).toBe('REVIVING');
    expect(grunt.hp).toBe(0);

    ctx.setTick(160);
    B01_REVIVE_GRUNT_BEHAVIOR.onTick?.(grunt, ctx);
    expect(grunt.lifecycle).toBe('ALIVE');
    expect(grunt.hp).toBe(grunt.maxHp);
    expect(grunt.reviveCompleteTick).toBeNull();
    expect(grunt.reviveCount).toBe(1);

    // 第二次死亡不再触发复活
    const blockedAgain = B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(grunt, null, ctx);
    expect(blockedAgain).toBe(false);
  });

  it('READ_ONLY 状态 / 只读区 / ERASED 均无法触发复活', () => {
    const ctx = createContext(10);

    const withStatus = ctx.createUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 500, y: 500 } });
    ctx.applyStatus(withStatus.entityId, {
      type: 'READ_ONLY',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    expect(B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(withStatus, null, ctx)).toBe(false);
    expect(withStatus.lifecycle).toBe('ALIVE');

    const inZone = ctx.createUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 900, y: 900 } });
    ctx.spawnZone({
      type: 'READ_ONLY',
      ownerEntityId: null,
      faction: 'NEUTRAL',
      center: { x: 900, y: 900 },
      radius: 400,
      expiresTick: -1,
      value: 1,
    });
    expect(B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(inZone, null, ctx)).toBe(false);

    const erased = ctx.createUnit({
      unitId: 'B01',
      faction: 'PLAYER',
      pos: { x: 100, y: 100 },
      lifecycle: 'ERASED',
    });
    expect(B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(erased, null, ctx)).toBe(false);
  });

  it('读条被外部打断或完成时处于只读区则不会起立', () => {
    const ctx = createContext(0);

    const erasedMidway = ctx.createUnit({ unitId: 'B01', faction: 'PLAYER', pos: { x: 100, y: 100 } });
    expect(B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(erasedMidway, null, ctx)).toBe(true);
    ctx.setTick(30);
    erasedMidway.lifecycle = 'ERASED';
    ctx.setTick(60);
    B01_REVIVE_GRUNT_BEHAVIOR.onTick?.(erasedMidway, ctx);
    expect(erasedMidway.lifecycle).toBe('ERASED');

    const readOnlyAtFinish = ctx.createUnit({
      unitId: 'B01',
      faction: 'PLAYER',
      pos: { x: 800, y: 800 },
    });
    expect(B01_REVIVE_GRUNT_BEHAVIOR.onBeforeDeath?.(readOnlyAtFinish, null, ctx)).toBe(true);
    ctx.spawnZone({
      type: 'READ_ONLY',
      ownerEntityId: null,
      faction: 'NEUTRAL',
      center: { x: 800, y: 800 },
      radius: 300,
      expiresTick: -1,
      value: 1,
    });
    ctx.setTick(120);
    B01_REVIVE_GRUNT_BEHAVIOR.onTick?.(readOnlyAtFinish, ctx);
    expect(readOnlyAtFinish.lifecycle).toBe('DEAD');
    expect(readOnlyAtFinish.reviveCompleteTick).toBeNull();
  });
});

describe('C02 潮湿水鬼', () => {
  it('落地立即铺水，每 28 ticks 生成 1200 半径 PUDDLE，首次污染镜面触发反制横幅（带冷却）', () => {
    const ctx = createContext(0);
    const ghost = ctx.createUnit({ unitId: 'C02', faction: 'PLAYER', pos: { x: 4000, y: 8000 } });
    const enemyIn = ctx.createUnit({ unitId: 'A02', faction: 'ENEMY', pos: { x: 5000, y: 8000 } });
    const enemyOut = ctx.createUnit({ unitId: 'A02', faction: 'ENEMY', pos: { x: 8000, y: 1000 } });
    const ally = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 4100, y: 8000 } });

    C02_WET_GHOST_BEHAVIOR.onSpawn?.(ghost, ctx);
    expect(ctx.getZones('PUDDLE')).toHaveLength(1);

    // 即使水鬼离开原点积水区，原积水区内的敌人仍会被污染减速
    ghost.pos.x = 1200;
    ctx.setTick(1);
    C02_WET_GHOST_BEHAVIOR.onTick?.(ghost, ctx);

    const puddles = ctx.getZones('PUDDLE');
    expect(puddles).toHaveLength(1);
    expect(puddles[0].type).toBe('PUDDLE');
    expect(puddles[0].ownerEntityId).toBe(ghost.entityId);
    expect(puddles[0].faction).toBe('PLAYER');
    expect(puddles[0].center).toEqual({ x: 4000, y: 8000 });
    expect(puddles[0].radius).toBe(1200);
    expect(puddles[0].expiresTick).toBe(120);

    expect(ctx.hasStatus(enemyIn, 'SLOWED')).toBe(true);
    expect(ctx.hasStatus(enemyIn, 'POLLUTED')).toBe(true);
    expect(ctx.hasStatus(enemyOut, 'SLOWED')).toBe(false);
    expect(ctx.hasStatus(enemyOut, 'POLLUTED')).toBe(false);
    expect(ctx.hasStatus(ally, 'SLOWED')).toBe(false);
    expect(ctx.hasStatus(ally, 'POLLUTED')).toBe(false);
    expect(
      ctx.visualCues.filter(
        (cue) => cue.type === 'COUNTER_BANNER' && Boolean(cue.text?.includes('积水污镜')),
      ),
    ).toHaveLength(1);

    // 冷却期内再次污染新镜面不刷屏
    ctx.createUnit({ unitId: 'A02', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });
    ctx.setTick(20);
    C02_WET_GHOST_BEHAVIOR.onTick?.(ghost, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(1);

    // 到达下一个移动间隔（28 ticks）再次铺水，且水鬼位于新积水区获得 BUFF_HASTE
    ctx.setTick(28);
    C02_WET_GHOST_BEHAVIOR.onTick?.(ghost, ctx);
    expect(ctx.getZones('PUDDLE')).toHaveLength(2);
    expect(ctx.hasStatus(ghost, 'BUFF_HASTE')).toBe(true);

    // 60 ticks 冷却结束后再次首次污染镜面可再弹横幅
    ctx.createUnit({ unitId: 'A02', faction: 'ENEMY', pos: { x: 4600, y: 8000 } });
    ctx.setTick(65);
    C02_WET_GHOST_BEHAVIOR.onTick?.(ghost, ctx);
    expect(ctx.visualCues.filter((cue) => cue.type === 'COUNTER_BANNER')).toHaveLength(2);
  });

  it('积水区的 POLLUTED 会令 A02 镜面行者反伤失效（克制链）', () => {
    const ctx = createContext(0);
    const ghost = ctx.createUnit({ unitId: 'C02', faction: 'PLAYER', pos: { x: 4000, y: 8000 } });
    const mirror = ctx.createUnit({
      unitId: 'A02',
      faction: 'ENEMY',
      pos: { x: 4100, y: 8000 },
      hp: 1800,
      maxHp: 1800,
    });
    C02_WET_GHOST_BEHAVIOR.onTick?.(ghost, ctx);
    expect(ctx.hasStatus(mirror, 'POLLUTED')).toBe(true);

    const attacker = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 2000, y: 8000 } });
    const event = makeDamageEvent({
      sourceEntityId: attacker.entityId,
      targetEntityId: mirror.entityId,
      amount: 300,
      flags: ['DIRECT'],
    });
    A02_MIRROR_WALKER_BEHAVIOR.onDamageIntercept?.(mirror, event, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);
  });
});

describe('D01 老实泥头车', () => {
  it('首次致死伤害将血量锁在 1，施加 HP_LOCKED(40 ticks) 并召唤 2 只 D01_MINION', () => {
    const ctx = createContext(50);
    const truck = ctx.createUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: 3000, y: 6000 },
      hp: 100,
      maxHp: 2600,
    });
    const event = makeDamageEvent({
      sourceEntityId: 99,
      targetEntityId: truck.entityId,
      amount: 250,
      flags: ['DIRECT'],
    });

    D01_HONEST_TRUCK_BEHAVIOR.onDamageIntercept?.(truck, event, ctx);

    expect(event.amount).toBe(99);
    expect(truck.hp - event.amount).toBe(1);
    expect(truck.customCounters.hpLockTriggered).toBe(1);
    expect(ctx.hasStatus(truck, 'HP_LOCKED')).toBe(true);
    const hpLocked = truck.statuses.find((status) => status.type === 'HP_LOCKED');
    expect(hpLocked?.expiresTick).toBe(90);

    const minions = ctx.getAliveEntities('PLAYER').filter((unit) => unit.unitId === 'D01_MINION');
    expect(minions).toHaveLength(2);
    expect(truck.customCounters.summonedMinionCount).toBe(2);
    for (const minion of minions) {
      expect(minion.pos.x).toBeGreaterThanOrEqual(0);
      expect(minion.pos.x).toBeLessThanOrEqual(9000);
      expect(Math.abs(minion.pos.x - truck.pos.x)).toBeLessThanOrEqual(320);
    }
  });

  it('锁血期间再次致死仍钳制在 1 血且不重复召唤；清光存活小怪提前破除 HP_LOCKED', () => {
    const ctx = createContext(0);
    const truck = ctx.createUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: 4500, y: 8000 },
      hp: 50,
      maxHp: 2600,
    });

    const firstLethal = makeDamageEvent({
      sourceEntityId: 99,
      targetEntityId: truck.entityId,
      amount: 500,
      flags: ['DIRECT'],
    });
    D01_HONEST_TRUCK_BEHAVIOR.onDamageIntercept?.(truck, firstLethal, ctx);
    truck.hp = 1; // 模拟核心按钳制后的 amount 结算
    expect(firstLethal.amount).toBe(49);
    const minions = ctx.spawnedUnitStates.slice();
    expect(minions).toHaveLength(2);

    const secondLethal = makeDamageEvent({
      sourceEntityId: 99,
      targetEntityId: truck.entityId,
      amount: 500,
      flags: ['DIRECT'],
    });
    D01_HONEST_TRUCK_BEHAVIOR.onDamageIntercept?.(truck, secondLethal, ctx);
    expect(secondLethal.amount).toBe(0);
    expect(ctx.spawnedUnitStates).toHaveLength(2);

    ctx.setTick(10);
    D01_HONEST_TRUCK_BEHAVIOR.onTick?.(truck, ctx);
    expect(ctx.hasStatus(truck, 'HP_LOCKED')).toBe(true);

    for (const minion of minions) minion.lifecycle = 'DEAD';
    D01_HONEST_TRUCK_BEHAVIOR.onTick?.(truck, ctx);
    expect(ctx.hasStatus(truck, 'HP_LOCKED')).toBe(false);
  });

  it('即死红线绕过锁血，非致死伤害不触发锁血', () => {
    const ctx = createContext(0);
    const truck = ctx.createUnit({
      unitId: 'D01',
      faction: 'PLAYER',
      pos: { x: 4500, y: 8000 },
      hp: 50,
      maxHp: 2600,
    });

    const redline = makeDamageEvent({
      sourceEntityId: 99,
      targetEntityId: truck.entityId,
      amount: 500,
      flags: ['REDLINE'],
    });
    D01_HONEST_TRUCK_BEHAVIOR.onDamageIntercept?.(truck, redline, ctx);
    expect(redline.amount).toBe(500);
    expect(ctx.hasStatus(truck, 'HP_LOCKED')).toBe(false);
    expect(ctx.spawnedUnitStates).toHaveLength(0);
    expect(truck.customCounters.hpLockTriggered).toBeUndefined();

    const nonLethal = makeDamageEvent({
      sourceEntityId: 99,
      targetEntityId: truck.entityId,
      amount: 10,
      flags: ['DIRECT'],
    });
    D01_HONEST_TRUCK_BEHAVIOR.onDamageIntercept?.(truck, nonLethal, ctx);
    expect(nonLethal.amount).toBe(10);
    expect(truck.customCounters.hpLockTriggered).toBeUndefined();
  });
});

describe('D02 落地堵门怪', () => {
  it('onSpawn 瞬移至敌方出生点附近并施加 30 ticks INVINCIBLE', () => {
    const ctx = createContext(5);
    const camper = ctx.createUnit({
      unitId: 'D02',
      faction: 'PLAYER',
      pos: { x: 100, y: 100 },
    });
    const enemySpawn = ctx.getFactionSpawnPoint('ENEMY');

    D02_GATE_CAMPER_BEHAVIOR.onSpawn?.(camper, ctx);

    expect(camper.pos.x).toBe(enemySpawn.x + 180);
    expect(camper.pos.y).toBe(enemySpawn.y + 120);
    expect(camper.pos.y).toBeLessThan(16000 / 2);
    expect(camper.isMoving).toBe(false);
    expect(ctx.hasStatus(camper, 'INVINCIBLE')).toBe(true);
    const invincible = camper.statuses.find((status) => status.type === 'INVINCIBLE');
    expect(invincible?.expiresTick).toBe(35);

    // 敌方阵营的堵门怪则空降我方出生点附近
    const enemyCamper = ctx.createUnit({
      unitId: 'D02',
      faction: 'ENEMY',
      pos: { x: 0, y: 0 },
    });
    const playerSpawn = ctx.getFactionSpawnPoint('PLAYER');
    D02_GATE_CAMPER_BEHAVIOR.onSpawn?.(enemyCamper, ctx);
    expect(enemyCamper.pos.x).toBe(playerSpawn.x + 180);
    expect(enemyCamper.pos.y).toBe(playerSpawn.y - 120);
    expect(enemyCamper.pos.y).toBeGreaterThan(16000 / 2);
    expect(ctx.hasStatus(enemyCamper, 'INVINCIBLE')).toBe(true);
  });
});
