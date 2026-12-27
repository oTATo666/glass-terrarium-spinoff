import { describe, expect, it } from 'vitest';
import type { DamageEvent, DamageFlag, PlayableFaction } from '@/types';
import { LOGICAL_HEIGHT } from '@/types';
import { UNIT_CONFIG_MAP } from '@/data';
import {
  A03_SYSTEM_HOUND_BEHAVIOR,
  A04_SILENCE_ARBITER_BEHAVIOR,
  A06_BORDER_EXECUTIONER_BEHAVIOR,
  B02_SAVE_LOAD_SOLDIER_BEHAVIOR,
  B03_TIME_CREDITOR_BEHAVIOR,
  C06_SCARECROW_BEHAVIOR,
  D03_MIMIC_GIFT_BOX_BEHAVIOR,
  D04_DIMENSION_SNIPER_BEHAVIOR,
  D05_CAUSAL_INVERTER_BEHAVIOR,
  D06_CONCEPT_HAMMER_BEHAVIOR,
  E03_WEST_CLIFF_DOOR_BEHAVIOR,
  E06_CORRUPT_WATCH_BEHAVIOR,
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

/** 额外提供 getActiveSystemCount 的测试上下文（供 A03 系统猎犬验证系统数量叠加） */
class SystemCountContext extends MockRuleContext {
  private readonly systemCounts: Partial<Record<PlayableFaction, number>>;

  constructor(systemCounts: Partial<Record<PlayableFaction, number>>, tick = 0) {
    super({ unitConfigs: UNIT_CONFIG_MAP, tick });
    this.systemCounts = systemCounts;
  }

  getActiveSystemCount(faction: PlayableFaction): number {
    return this.systemCounts[faction] ?? 0;
  }
}

describe('A03 系统猎犬', () => {
  it('按敌方激活系统数 + 目标状态层数叠加 25% 倍率并派发 DIRECT + CRITICAL', () => {
    const ctx = new SystemCountContext({ ENEMY: 2 }, 0);
    const hound = ctx.createUnit({
      unitId: 'A03',
      faction: 'PLAYER',
      pos: { x: 1000, y: 8000 },
      attack: 100,
    });
    const target = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2000, y: 8000 },
      hp: 5000,
      maxHp: 5000,
    });
    ctx.applyStatus(target.entityId, {
      type: 'SLOWED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 5000,
      stacks: 1,
    });
    ctx.applyStatus(target.entityId, {
      type: 'POLLUTED',
      sourceEntityId: null,
      expiresTick: 10,
      value: 1,
      stacks: 1,
    });
    // 已过期状态不计入层数
    ctx.applyStatus(target.entityId, {
      type: 'SILENCED',
      sourceEntityId: null,
      expiresTick: 0,
      value: 1,
      stacks: 1,
    });

    const proceed = A03_SYSTEM_HOUND_BEHAVIOR.onBeforeAttack?.(hound, target, ctx);
    expect(proceed).toBe(false);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const event = ctx.dispatchedDamageEvents[0];
    expect(event.sourceEntityId).toBe(hound.entityId);
    expect(event.targetEntityId).toBe(target.entityId);
    // 2 个系统 + 2 层有效状态 = 4 层 -> 10000 + 4 * 2500 = 20000 bps
    expect(event.amount).toBe(200);
    expect(event.flags.has('DIRECT')).toBe(true);
    expect(event.flags.has('CRITICAL')).toBe(true);
    expect(event.propagationDepth).toBe(0);
  });

  it('叠加层数受 maxBonusStacks = 8 封顶，且按自身阵营解析敌方系统数量', () => {
    const heavyCtx = new SystemCountContext({ ENEMY: 20 }, 0);
    const hound = heavyCtx.createUnit({
      unitId: 'A03',
      faction: 'PLAYER',
      pos: { x: 1000, y: 8000 },
      attack: 100,
    });
    const target = heavyCtx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2000, y: 8000 },
    });
    A03_SYSTEM_HOUND_BEHAVIOR.onBeforeAttack?.(hound, target, heavyCtx);
    expect(heavyCtx.dispatchedDamageEvents[0].amount).toBe(300);

    const enemyHoundCtx = new SystemCountContext({ PLAYER: 1 }, 0);
    const enemyHound = enemyHoundCtx.createUnit({
      unitId: 'A03',
      faction: 'ENEMY',
      pos: { x: 1000, y: 8000 },
      attack: 100,
    });
    const playerTarget = enemyHoundCtx.createUnit({
      unitId: 'A01',
      faction: 'PLAYER',
      pos: { x: 2000, y: 8000 },
    });
    A03_SYSTEM_HOUND_BEHAVIOR.onBeforeAttack?.(enemyHound, playerTarget, enemyHoundCtx);
    expect(enemyHoundCtx.dispatchedDamageEvents[0].amount).toBe(125);
  });
});

describe('A04 静音仲裁者', () => {
  it('落地铺 SILENCE 区并施加 40 ticks SILENCED，此后每 20 ticks 周期刷新', () => {
    const ctx = createContext(0);
    const arbiter = ctx.createUnit({ unitId: 'A04', faction: 'PLAYER', pos: { x: 4000, y: 8000 } });
    const inside = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4500, y: 8000 } });
    const outside = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 8000, y: 1000 } });
    const ally = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 4100, y: 8000 } });

    A04_SILENCE_ARBITER_BEHAVIOR.onSpawn?.(arbiter, ctx);
    let zones = ctx.getZones('SILENCE');
    expect(zones).toHaveLength(1);
    expect(zones[0].ownerEntityId).toBe(arbiter.entityId);
    expect(zones[0].faction).toBe('PLAYER');
    expect(zones[0].center).toEqual({ x: 4000, y: 8000 });
    expect(zones[0].radius).toBe(1800);
    expect(zones[0].expiresTick).toBe(24);

    expect(ctx.hasStatus(inside, 'SILENCED')).toBe(true);
    expect(inside.statuses.find((status) => status.type === 'SILENCED')?.expiresTick).toBe(40);
    expect(ctx.hasStatus(outside, 'SILENCED')).toBe(false);
    expect(ctx.hasStatus(ally, 'SILENCED')).toBe(false);

    // 非周期 tick 不铺新区
    ctx.setTick(1);
    A04_SILENCE_ARBITER_BEHAVIOR.onTick?.(arbiter, ctx);
    expect(ctx.getZones('SILENCE')).toHaveLength(1);

    // 20 ticks 周期铺新区：旧状态未低于刷新阈值则保留原到期时间，新进入敌人立即被静音
    ctx.setTick(20);
    const latecomer = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4200, y: 8000 } });
    A04_SILENCE_ARBITER_BEHAVIOR.onTick?.(arbiter, ctx);
    zones = ctx.getZones('SILENCE');
    expect(zones).toHaveLength(2);
    expect(zones[1].expiresTick).toBe(44);
    expect(inside.statuses.find((status) => status.type === 'SILENCED')?.expiresTick).toBe(40);
    expect(latecomer.statuses.find((status) => status.type === 'SILENCED')?.expiresTick).toBe(60);
  });
});

describe('A06 越界处刑官', () => {
  it('检测深入己方半场（y >= 65%）的非 BOSS 敌人，瞬移到处刑目标并派发 320 TRUE_DAMAGE，受 80 ticks 冷却限制', () => {
    const ctx = createContext(0);
    const executor = ctx.createUnit({
      unitId: 'A06',
      faction: 'PLAYER',
      pos: { x: 4500, y: 12000 },
    });
    executor.vel.x = 12;
    executor.isMoving = true;

    const shallow = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2000, y: 3000 } });
    shallow.powerScore = 999;
    const deep = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2500, y: 15000 } });
    deep.powerScore = 260;
    const boss = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2500, y: 15600 },
      tier: 'BOSS',
    });
    boss.powerScore = 5000;

    A06_BORDER_EXECUTIONER_BEHAVIOR.onTick?.(executor, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const first = ctx.dispatchedDamageEvents[0];
    expect(first.sourceEntityId).toBe(executor.entityId);
    expect(first.targetEntityId).toBe(deep.entityId);
    expect(first.amount).toBe(320);
    expect(first.flags.has('DIRECT')).toBe(true);
    expect(first.flags.has('TRUE_DAMAGE')).toBe(true);
    expect(first.propagationDepth).toBe(0);

    expect(executor.pos).toEqual({ x: deep.pos.x, y: deep.pos.y });
    expect(executor.vel.x).toBe(0);
    expect(executor.vel.y).toBe(0);
    expect(executor.isMoving).toBe(false);
    expect(executor.customCounters.lastExecuteTick).toBe(0);
    expect(executor.customCounters.executionCount).toBe(1);
    expect(
      ctx.visualCues.some((cue) => cue.type === 'COUNTER_BANNER' && cue.text === '【越界处刑！】'),
    ).toBe(true);

    // 冷却期内（40 ticks < 80）不再处刑
    ctx.setTick(40);
    A06_BORDER_EXECUTIONER_BEHAVIOR.onTick?.(executor, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);

    // 冷却结束（80 ticks）后再次处刑
    ctx.setTick(80);
    A06_BORDER_EXECUTIONER_BEHAVIOR.onTick?.(executor, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(2);
    expect(executor.customCounters.executionCount).toBe(2);
  });

  it('ENEMY 阵营处刑官反向扫描 y <= 35% 的我方越界单位；无越界目标时不触发', () => {
    const ctx = createContext(10);
    const executor = ctx.createUnit({
      unitId: 'A06',
      faction: 'ENEMY',
      pos: { x: 4500, y: 4000 },
    });
    const shallowPlayer = ctx.createUnit({
      unitId: 'A01',
      faction: 'PLAYER',
      pos: { x: 3000, y: 12000 },
    });
    shallowPlayer.powerScore = 999;
    const deepPlayer = ctx.createUnit({
      unitId: 'A01',
      faction: 'PLAYER',
      pos: { x: 3000, y: 4000 },
    });
    deepPlayer.powerScore = 200;

    A06_BORDER_EXECUTIONER_BEHAVIOR.onTick?.(executor, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    expect(ctx.dispatchedDamageEvents[0].targetEntityId).toBe(deepPlayer.entityId);

    const quietCtx = createContext(0);
    const quietExecutor = quietCtx.createUnit({
      unitId: 'A06',
      faction: 'PLAYER',
      pos: { x: 4500, y: 5000 },
    });
    quietCtx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 3000, y: 3000 } });
    A06_BORDER_EXECUTIONER_BEHAVIOR.onTick?.(quietExecutor, quietCtx);
    expect(quietCtx.dispatchedDamageEvents).toHaveLength(0);
    expect(quietExecutor.customCounters.lastExecuteTick).toBeUndefined();
  });
});

describe('B02 SL 死士', () => {
  it('最多原地满血读档复活 3 次，每次永久叠加 BUFF_HASTE，第 4 次死亡不再复活', () => {
    const ctx = createContext(100);
    const soldier = ctx.createUnit({
      unitId: 'B02',
      faction: 'PLAYER',
      pos: { x: 1000, y: 1000 },
      hp: 0,
      maxHp: 700,
    });

    for (let i = 1; i <= 3; i += 1) {
      const blocked = B02_SAVE_LOAD_SOLDIER_BEHAVIOR.onBeforeDeath?.(soldier, null, ctx);
      expect(blocked, `第 ${i} 次读档`).toBe(true);
      expect(soldier.lifecycle).toBe('ALIVE');
      expect(soldier.hp).toBe(700);
      expect(soldier.reviveCount).toBe(i);
      const haste = soldier.statuses.find((status) => status.type === 'BUFF_HASTE');
      expect(haste?.expiresTick).toBe(-1);
      expect(haste?.stacks).toBe(i);
      expect(haste?.value).toBe(800 * i);
      soldier.hp = 0;
    }

    soldier.lifecycle = 'DEAD';
    const fourth = B02_SAVE_LOAD_SOLDIER_BEHAVIOR.onBeforeDeath?.(soldier, null, ctx);
    expect(fourth).toBe(false);
    expect(soldier.lifecycle).toBe('DEAD');
    expect(soldier.reviveCount).toBe(3);
  });

  it('READ_ONLY 状态 / READ_ONLY 区域 / ERASED 均阻断读档复活', () => {
    const ctx = createContext(10);

    const withStatus = ctx.createUnit({
      unitId: 'B02',
      faction: 'PLAYER',
      pos: { x: 500, y: 500 },
      hp: 0,
    });
    ctx.applyStatus(withStatus.entityId, {
      type: 'READ_ONLY',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    expect(B02_SAVE_LOAD_SOLDIER_BEHAVIOR.onBeforeDeath?.(withStatus, null, ctx)).toBe(false);
    expect(withStatus.reviveCount).toBe(0);
    expect(withStatus.hp).toBe(0);

    const inZone = ctx.createUnit({
      unitId: 'B02',
      faction: 'PLAYER',
      pos: { x: 2000, y: 2000 },
      hp: 0,
    });
    ctx.spawnZone({
      type: 'READ_ONLY',
      ownerEntityId: null,
      faction: 'NEUTRAL',
      center: { x: 2000, y: 2000 },
      radius: 400,
      expiresTick: -1,
      value: 1,
    });
    expect(B02_SAVE_LOAD_SOLDIER_BEHAVIOR.onBeforeDeath?.(inZone, null, ctx)).toBe(false);
    expect(inZone.reviveCount).toBe(0);

    const erased = ctx.createUnit({
      unitId: 'B02',
      faction: 'PLAYER',
      pos: { x: 100, y: 100 },
      lifecycle: 'ERASED',
      hp: 0,
    });
    expect(B02_SAVE_LOAD_SOLDIER_BEHAVIOR.onBeforeDeath?.(erased, null, ctx)).toBe(false);
    expect(erased.reviveCount).toBe(0);
  });
});

describe('B03 时间债主', () => {
  it('onBeforeAttack 给存活目标挂 15000 因果债（120 ticks）并返回 true 放行普攻', () => {
    const ctx = createContext(10);
    const creditor = ctx.createUnit({ unitId: 'B03', faction: 'PLAYER', pos: { x: 1000, y: 1000 } });
    const victim = ctx.createUnit({ unitId: 'A01', faction: 'ENEMY', pos: { x: 2000, y: 1000 } });

    const proceed = B03_TIME_CREDITOR_BEHAVIOR.onBeforeAttack?.(creditor, victim, ctx);
    expect(proceed).toBe(true);
    const debt = victim.statuses.find((status) => status.type === 'CAUSAL_DEBT');
    expect(debt?.value).toBe(15000);
    expect(debt?.expiresTick).toBe(130);
    expect(debt?.sourceEntityId).toBe(creditor.entityId);
    expect(ctx.hasStatus(victim, 'CAUSAL_DEBT')).toBe(true);

    ctx.setTick(130);
    expect(ctx.hasStatus(victim, 'CAUSAL_DEBT')).toBe(false);

    const deadTarget = ctx.createUnit({
      unitId: 'A01',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
      lifecycle: 'DEAD',
      hp: 0,
    });
    expect(B03_TIME_CREDITOR_BEHAVIOR.onBeforeAttack?.(creditor, deadTarget, ctx)).toBe(true);
    expect(deadTarget.statuses).toHaveLength(0);
  });
});

describe('C06 替身稻草人', () => {
  it('onSpawn 绑定敌方战力最高且非无坐标态单位；受击转移 50% 并以 depth = 1 派发 TRANSFERRED，杜绝递归', () => {
    const ctx = createContext(0);
    const scarecrow = ctx.createUnit({ unitId: 'C06', faction: 'PLAYER', pos: { x: 1000, y: 8000 } });
    const highUncoordinated = ctx.createUnit({
      unitId: 'A05',
      faction: 'ENEMY',
      pos: { x: 2000, y: 8000 },
    });
    highUncoordinated.powerScore = 999;
    ctx.applyStatus(highUncoordinated.entityId, {
      type: 'UNCOORDINATED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const mid = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2200, y: 8000 } });
    mid.powerScore = 600;
    const low = ctx.createUnit({ unitId: 'D01', faction: 'ENEMY', pos: { x: 2400, y: 8000 } });
    low.powerScore = 300;

    C06_SCARECROW_BEHAVIOR.onSpawn?.(scarecrow, ctx);
    expect(scarecrow.customCounters.boundTargetId).toBe(mid.entityId);

    const hit = makeDamageEvent({
      sourceEntityId: low.entityId,
      targetEntityId: scarecrow.entityId,
      amount: 300,
      flags: ['DIRECT'],
    });
    C06_SCARECROW_BEHAVIOR.onDamageIntercept?.(scarecrow, hit, ctx);
    expect(hit.amount).toBe(150);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const transferred = ctx.dispatchedDamageEvents[0];
    expect(transferred.sourceEntityId).toBe(scarecrow.entityId);
    expect(transferred.targetEntityId).toBe(mid.entityId);
    expect(transferred.amount).toBe(150);
    expect(transferred.flags.has('TRANSFERRED')).toBe(true);
    expect(transferred.flags.has('DIRECT')).toBe(false);
    expect(transferred.propagationDepth).toBe(1);

    // depth = 1 的衍生事件不会再次触发转移
    const followUp = makeDamageEvent({
      sourceEntityId: mid.entityId,
      targetEntityId: scarecrow.entityId,
      amount: 150,
      flags: ['TRANSFERRED'],
      propagationDepth: 1,
    });
    C06_SCARECROW_BEHAVIOR.onDamageIntercept?.(scarecrow, followUp, ctx);
    expect(followUp.amount).toBe(150);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
  });

  it('已取消 / 转治疗 / 非本目标 / 被静音 / 绑定目标已阵亡时均不转移', () => {
    const ctx = createContext(0);
    const scarecrow = ctx.createUnit({ unitId: 'C06', faction: 'PLAYER', pos: { x: 1000, y: 8000 } });
    const bound = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2200, y: 8000 } });
    C06_SCARECROW_BEHAVIOR.onSpawn?.(scarecrow, ctx);
    expect(scarecrow.customCounters.boundTargetId).toBe(bound.entityId);

    const ignoredCases: DamageEvent[] = [
      makeDamageEvent({
        sourceEntityId: bound.entityId,
        targetEntityId: scarecrow.entityId,
        amount: 200,
        flags: ['DIRECT'],
        cancelled: true,
      }),
      makeDamageEvent({
        sourceEntityId: bound.entityId,
        targetEntityId: scarecrow.entityId,
        amount: 200,
        flags: ['DIRECT'],
        convertedToHeal: true,
      }),
      makeDamageEvent({
        sourceEntityId: bound.entityId,
        targetEntityId: scarecrow.entityId,
        amount: 200,
        flags: ['DIRECT'],
        propagationDepth: 1,
      }),
      makeDamageEvent({
        sourceEntityId: bound.entityId,
        targetEntityId: scarecrow.entityId,
        amount: 0,
        flags: ['DIRECT'],
      }),
      makeDamageEvent({
        sourceEntityId: bound.entityId,
        targetEntityId: bound.entityId,
        amount: 200,
        flags: ['DIRECT'],
      }),
    ];
    for (const event of ignoredCases) {
      C06_SCARECROW_BEHAVIOR.onDamageIntercept?.(scarecrow, event, ctx);
      expect(event.amount).toBe(event.originalAmount);
    }
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);

    ctx.applyStatus(scarecrow.entityId, {
      type: 'SILENCED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const silencedEvent = makeDamageEvent({
      sourceEntityId: bound.entityId,
      targetEntityId: scarecrow.entityId,
      amount: 200,
      flags: ['DIRECT'],
    });
    C06_SCARECROW_BEHAVIOR.onDamageIntercept?.(scarecrow, silencedEvent, ctx);
    expect(silencedEvent.amount).toBe(200);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);

    ctx.removeStatus(scarecrow.entityId, 'SILENCED');
    bound.lifecycle = 'DEAD';
    const orphanEvent = makeDamageEvent({
      sourceEntityId: bound.entityId,
      targetEntityId: scarecrow.entityId,
      amount: 200,
      flags: ['DIRECT'],
    });
    C06_SCARECROW_BEHAVIOR.onDamageIntercept?.(scarecrow, orphanEvent, ctx);
    expect(orphanEvent.amount).toBe(200);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);
  });
});

describe('D03 人皮礼盒', () => {
  it('onSpawn 贴中线；首个靠近敌人被 IMPRISONED 80 ticks 并召出 2 只 D01_MINION，只触发一次', () => {
    const ctx = createContext(0);
    const box = ctx.createUnit({ unitId: 'D03', faction: 'PLAYER', pos: { x: 4500, y: 1200 } });
    box.vel.x = 10;
    box.isMoving = true;

    D03_MIMIC_GIFT_BOX_BEHAVIOR.onSpawn?.(box, ctx);
    expect(box.pos.x).toBe(4500);
    expect(box.pos.y).toBe(LOGICAL_HEIGHT / 2);
    expect(box.vel.x).toBe(0);
    expect(box.vel.y).toBe(0);
    expect(box.isMoving).toBe(false);

    // 附近无敌人时不触发
    ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 1000, y: 1000 } });
    D03_MIMIC_GIFT_BOX_BEHAVIOR.onTick?.(box, ctx);
    expect(ctx.spawnedUnitStates).toHaveLength(0);
    expect(box.customCounters.triggered).toBeUndefined();

    const victim = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4800, y: 8000 } });
    D03_MIMIC_GIFT_BOX_BEHAVIOR.onTick?.(box, ctx);
    const imprison = victim.statuses.find((status) => status.type === 'IMPRISONED');
    expect(imprison?.expiresTick).toBe(80);
    expect(imprison?.sourceEntityId).toBe(box.entityId);
    expect(box.customCounters.triggered).toBe(1);

    expect(ctx.spawnedRequests).toHaveLength(1);
    expect(ctx.spawnedRequests[0].unitId).toBe('D01_MINION');
    expect(ctx.spawnedRequests[0].faction).toBe('PLAYER');
    expect(ctx.spawnedRequests[0].count).toBe(2);
    expect(ctx.spawnedUnitStates).toHaveLength(2);
    for (const minion of ctx.spawnedUnitStates) {
      expect(minion.unitId).toBe('D01_MINION');
      expect(minion.faction).toBe('PLAYER');
      expect(minion.pos).toEqual({ x: 4500 + 260, y: 8000 });
    }

    // 再次靠近新敌人不重复触发
    const secondVictim = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4700, y: 8000 } });
    D03_MIMIC_GIFT_BOX_BEHAVIOR.onTick?.(box, ctx);
    expect(ctx.spawnedUnitStates).toHaveLength(2);
    expect(ctx.hasStatus(secondVictim, 'IMPRISONED')).toBe(false);
    expect(
      ctx.visualCues.some((cue) => cue.type === 'TEXT_POP' && cue.text === '人皮礼盒撕开！'),
    ).toBe(true);
  });
});

describe('D04 高维狙击手', () => {
  it('selectTarget 无视距离锁定敌方战力最高单位；onBeforeAttack 派发 CONCEPT_SNIPE 并阻断常规普攻', () => {
    const ctx = createContext(0);
    const sniper = ctx.createUnit({
      unitId: 'D04',
      faction: 'PLAYER',
      pos: { x: 150, y: 15800 },
      attack: 140,
    });
    const nearWeak = ctx.createUnit({
      unitId: 'D01',
      faction: 'ENEMY',
      pos: { x: 200, y: 15800 },
    });
    nearWeak.powerScore = 100;
    const farStrong = ctx.createUnit({
      unitId: 'A05',
      faction: 'ENEMY',
      pos: { x: 8800, y: 200 },
    });
    farStrong.powerScore = 900;
    const ally = ctx.createUnit({
      unitId: 'A01',
      faction: 'PLAYER',
      pos: { x: 100, y: 15700 },
    });
    ally.powerScore = 9999;

    const selected =
      D04_DIMENSION_SNIPER_BEHAVIOR.selectTarget?.(sniper, ctx.getAliveEntities(), ctx) ?? null;
    expect(selected?.entityId).toBe(farStrong.entityId);

    const proceed = D04_DIMENSION_SNIPER_BEHAVIOR.onBeforeAttack?.(sniper, farStrong, ctx);
    expect(proceed).toBe(false);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const event = ctx.dispatchedDamageEvents[0];
    expect(event.sourceEntityId).toBe(sniper.entityId);
    expect(event.targetEntityId).toBe(farStrong.entityId);
    expect(event.amount).toBe(140);
    expect(event.flags.has('DIRECT')).toBe(true);
    expect(event.flags.has('CONCEPT_SNIPE')).toBe(true);
    expect(event.propagationDepth).toBe(0);
    expect(
      ctx.visualCues.some((cue) => cue.type === 'TEXT_POP' && cue.text === '概念狙击！'),
    ).toBe(true);

    // 同战力按 entityId 小者优先，且排除阵亡目标
    const tieA = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 4000, y: 8000 },
      lifecycle: 'DEAD',
      hp: 0,
    });
    tieA.powerScore = 900;
    farStrong.lifecycle = 'DEAD';
    farStrong.hp = 0;
    const tieB = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 4100, y: 8000 },
    });
    tieB.powerScore = 800;
    const selectedAfterDeath =
      D04_DIMENSION_SNIPER_BEHAVIOR.selectTarget?.(sniper, ctx.getAliveEntities(), ctx) ?? null;
    expect(selectedAfterDeath?.entityId).toBe(tieB.entityId);

    const proceedOnDead = D04_DIMENSION_SNIPER_BEHAVIOR.onBeforeAttack?.(sniper, tieA, ctx);
    expect(proceedOnDead).toBe(false);
    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
  });
});

describe('D05 因果倒置师', () => {
  it('每 100 ticks 对敌方战力最高且非无坐标态主力施加 60 ticks CAUSAL_INVERTED', () => {
    const ctx = createContext(0);
    const inverter = ctx.createUnit({
      unitId: 'D05',
      faction: 'PLAYER',
      pos: { x: 1000, y: 8000 },
    });
    const highUncoordinated = ctx.createUnit({
      unitId: 'A05',
      faction: 'ENEMY',
      pos: { x: 2000, y: 8000 },
    });
    highUncoordinated.powerScore = 900;
    ctx.applyStatus(highUncoordinated.entityId, {
      type: 'UNCOORDINATED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const main = ctx.createUnit({
      unitId: 'A01',
      faction: 'ENEMY',
      pos: { x: 2100, y: 8000 },
    });
    main.powerScore = 700;
    const low = ctx.createUnit({
      unitId: 'D01',
      faction: 'ENEMY',
      pos: { x: 2200, y: 8000 },
    });
    low.powerScore = 300;

    ctx.setTick(50);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(inverter, ctx);
    expect(ctx.hasStatus(main, 'CAUSAL_INVERTED')).toBe(false);

    ctx.setTick(99);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(inverter, ctx);
    expect(ctx.hasStatus(main, 'CAUSAL_INVERTED')).toBe(false);
    expect(inverter.customCounters.invertCount).toBeUndefined();

    ctx.setTick(100);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(inverter, ctx);
    const inverted = main.statuses.find((status) => status.type === 'CAUSAL_INVERTED');
    expect(inverted?.expiresTick).toBe(160);
    expect(inverted?.sourceEntityId).toBe(inverter.entityId);
    expect(ctx.hasStatus(highUncoordinated, 'CAUSAL_INVERTED')).toBe(false);
    expect(ctx.hasStatus(low, 'CAUSAL_INVERTED')).toBe(false);
    expect(inverter.customCounters.lastInvertTick).toBe(100);
    expect(inverter.customCounters.invertCount).toBe(1);

    // 同一 tick 重复调用不重复叠加
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(inverter, ctx);
    expect(inverter.customCounters.invertCount).toBe(1);

    ctx.setTick(200);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(inverter, ctx);
    expect(main.statuses.find((status) => status.type === 'CAUSAL_INVERTED')?.expiresTick).toBe(260);
    expect(inverter.customCounters.invertCount).toBe(2);

    // 判定基准为 spawnTick + 100 的整数倍
    const lateCtx = createContext(30);
    const lateInverter = lateCtx.createUnit({
      unitId: 'D05',
      faction: 'PLAYER',
      pos: { x: 1000, y: 8000 },
    });
    const target = lateCtx.createUnit({ unitId: 'A01', faction: 'ENEMY', pos: { x: 2000, y: 8000 } });
    lateCtx.setTick(129);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(lateInverter, lateCtx);
    expect(lateCtx.hasStatus(target, 'CAUSAL_INVERTED')).toBe(false);
    lateCtx.setTick(130);
    D05_CAUSAL_INVERTER_BEHAVIOR.onTick?.(lateInverter, lateCtx);
    expect(lateCtx.hasStatus(target, 'CAUSAL_INVERTED')).toBe(true);
  });
});

describe('D06 概念重锤手', () => {
  it('清空目标全部正面状态与护盾、把 reviveCount 抬到至少 99，并派发 TRUE_DAMAGE', () => {
    const ctx = createContext(0);
    const hammer = ctx.createUnit({
      unitId: 'D06',
      faction: 'PLAYER',
      pos: { x: 1000, y: 1000 },
      attack: 150,
    });
    const target = ctx.createUnit({
      unitId: 'A05',
      faction: 'ENEMY',
      pos: { x: 2000, y: 1000 },
      hp: 1000,
      maxHp: 1000,
    });
    target.shield = 400;
    target.reviveCount = 2;
    const positiveStatuses = ['INVINCIBLE', 'HP_LOCKED', 'BUFF_HASTE', 'DISGUISED'] as const;
    for (const type of positiveStatuses) {
      ctx.applyStatus(target.entityId, {
        type,
        sourceEntityId: null,
        expiresTick: -1,
        value: 1,
        stacks: 1,
      });
    }
    ctx.applyStatus(target.entityId, {
      type: 'SLOWED',
      sourceEntityId: null,
      expiresTick: -1,
      value: 5000,
      stacks: 1,
    });

    const proceed = D06_CONCEPT_HAMMER_BEHAVIOR.onBeforeAttack?.(hammer, target, ctx);
    expect(proceed).toBe(false);
    for (const type of positiveStatuses) {
      expect(ctx.hasStatus(target, type), type).toBe(false);
    }
    expect(ctx.hasStatus(target, 'SLOWED')).toBe(true);
    expect(target.shield).toBe(0);
    expect(target.reviveCount).toBe(99);

    expect(ctx.dispatchedDamageEvents).toHaveLength(1);
    const event = ctx.dispatchedDamageEvents[0];
    expect(event.sourceEntityId).toBe(hammer.entityId);
    expect(event.targetEntityId).toBe(target.entityId);
    expect(event.amount).toBe(150);
    expect(event.flags.has('DIRECT')).toBe(true);
    expect(event.flags.has('TRUE_DAMAGE')).toBe(true);
    expect(
      ctx.visualCues.some(
        (cue) => cue.type === 'COUNTER_BANNER' && cue.text === '【概念重锤！复活资格粉碎！】',
      ),
    ).toBe(true);

    // 已有更高 reviveCount 不被回退
    const alreadyLocked = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2200, y: 1000 },
    });
    alreadyLocked.reviveCount = 120;
    D06_CONCEPT_HAMMER_BEHAVIOR.onBeforeAttack?.(hammer, alreadyLocked, ctx);
    expect(alreadyLocked.reviveCount).toBe(120);

    // 阵亡目标不触发剥离与伤害
    const dead = ctx.createUnit({
      unitId: 'B01',
      faction: 'ENEMY',
      pos: { x: 2300, y: 1000 },
      lifecycle: 'DEAD',
      hp: 0,
    });
    dead.shield = 500;
    dead.reviveCount = 0;
    ctx.applyStatus(dead.entityId, {
      type: 'INVINCIBLE',
      sourceEntityId: null,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
    const beforeCount = ctx.dispatchedDamageEvents.length;
    D06_CONCEPT_HAMMER_BEHAVIOR.onBeforeAttack?.(hammer, dead, ctx);
    expect(ctx.dispatchedDamageEvents.length).toBe(beforeCount);
    expect(dead.shield).toBe(500);
    expect(dead.reviveCount).toBe(0);
    expect(ctx.hasStatus(dead, 'INVINCIBLE')).toBe(true);
  });
});

describe('E03 西崖木门·堵门本体', () => {
  it('onSpawn 瞬移到敌方出生点并封锁门口；80 ticks 后一次性对 1500 半径内敌方派发 AOE 伤害', () => {
    const ctx = createContext(0);
    const door = ctx.createUnit({ unitId: 'E03', faction: 'PLAYER', pos: { x: 100, y: 100 } });
    door.vel.y = 9;
    door.isMoving = true;
    const doorNear = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 4900, y: 600 } });
    const aoeOnly = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 5500, y: 600 } });
    const far = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 7000, y: 600 } });
    const ally = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 4700, y: 600 } });

    E03_WEST_CLIFF_DOOR_BEHAVIOR.onSpawn?.(door, ctx);
    const spawnPoint = ctx.getFactionSpawnPoint('ENEMY');
    expect(door.pos).toEqual(spawnPoint);
    expect(door.vel.x).toBe(0);
    expect(door.vel.y).toBe(0);
    expect(door.isMoving).toBe(false);
    expect(door.customCounters.openTick).toBe(80);
    expect(door.customCounters.opened).toBe(0);

    const nearImprison = doorNear.statuses.find((status) => status.type === 'IMPRISONED');
    expect(nearImprison?.expiresTick).toBe(12);
    expect(nearImprison?.sourceEntityId).toBe(door.entityId);
    expect(doorNear.statuses.find((status) => status.type === 'SLOWED')?.expiresTick).toBe(12);
    expect(doorNear.statuses.find((status) => status.type === 'SLOWED')?.value).toBe(5000);
    expect(ctx.hasStatus(aoeOnly, 'IMPRISONED')).toBe(false);
    expect(ctx.hasStatus(far, 'IMPRISONED')).toBe(false);
    expect(ctx.hasStatus(ally, 'IMPRISONED')).toBe(false);

    // 开门前周期续禁锢
    ctx.setTick(40);
    E03_WEST_CLIFF_DOOR_BEHAVIOR.onTick?.(door, ctx);
    expect(doorNear.statuses.find((status) => status.type === 'IMPRISONED')?.expiresTick).toBe(52);
    expect(door.customCounters.opened).toBe(0);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);

    ctx.setTick(79);
    E03_WEST_CLIFF_DOOR_BEHAVIOR.onTick?.(door, ctx);
    expect(door.customCounters.opened).toBe(0);
    expect(ctx.dispatchedDamageEvents).toHaveLength(0);

    // 到达 openTick：只结算一次 AOE，门口近敌与 1500 半径内的中距敌均受击
    ctx.setTick(80);
    E03_WEST_CLIFF_DOOR_BEHAVIOR.onTick?.(door, ctx);
    expect(door.customCounters.opened).toBe(1);
    expect(ctx.dispatchedDamageEvents).toHaveLength(2);
    const hitTargets = ctx.dispatchedDamageEvents.map((event) => event.targetEntityId).sort((a, b) => a - b);
    expect(hitTargets).toEqual([doorNear.entityId, aoeOnly.entityId].sort((a, b) => a - b));
    for (const event of ctx.dispatchedDamageEvents) {
      expect(event.sourceEntityId).toBe(door.entityId);
      expect(event.amount).toBe(260);
      expect(event.flags.has('AOE')).toBe(true);
      expect(event.flags.has('NON_DIRECT')).toBe(true);
      expect(event.propagationDepth).toBe(0);
    }
    expect(ctx.hasStatus(far, 'IMPRISONED')).toBe(false);
    expect(far.statuses).toHaveLength(0);
    expect(
      ctx.visualCues.some((cue) => cue.type === 'COUNTER_BANNER' && cue.text === '【西崖木门洞开！】'),
    ).toBe(true);

    // opened = 1 之后不再重复结算
    ctx.setTick(81);
    E03_WEST_CLIFF_DOOR_BEHAVIOR.onTick?.(door, ctx);
    expect(ctx.dispatchedDamageEvents).toHaveLength(2);

    // ENEMY 阵营木门反向瞬移到我方出生点
    const enemyCtx = createContext(0);
    const enemyDoor = enemyCtx.createUnit({
      unitId: 'E03',
      faction: 'ENEMY',
      pos: { x: 8000, y: 15000 },
    });
    E03_WEST_CLIFF_DOOR_BEHAVIOR.onSpawn?.(enemyDoor, enemyCtx);
    expect(enemyDoor.pos).toEqual(enemyCtx.getFactionSpawnPoint('PLAYER'));
  });
});

describe('E06 坏档怀表', () => {
  it('周期铺设 READ_ONLY 区并给区内全部存活单位（含自身）挂 16 ticks READ_ONLY，非铺设 tick 补挂进入区内的单位', () => {
    const ctx = createContext(0);
    const watch = ctx.createUnit({ unitId: 'E06', faction: 'PLAYER', pos: { x: 1500, y: 8000 } });
    const ally = ctx.createUnit({ unitId: 'A01', faction: 'PLAYER', pos: { x: 1800, y: 8000 } });
    const enemyNear = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 2500, y: 8000 } });
    const enemyFar = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 8000, y: 1000 } });

    E06_CORRUPT_WATCH_BEHAVIOR.onSpawn?.(watch, ctx);
    let zones = ctx.getZones('READ_ONLY');
    expect(zones).toHaveLength(1);
    expect(zones[0].ownerEntityId).toBe(watch.entityId);
    expect(zones[0].faction).toBe('PLAYER');
    expect(zones[0].center).toEqual({ x: 1500, y: 8000 });
    expect(zones[0].radius).toBe(1800);
    expect(zones[0].expiresTick).toBe(14);

    for (const entity of [watch, ally, enemyNear]) {
      expect(ctx.hasStatus(entity, 'READ_ONLY'), `entity ${entity.entityId}`).toBe(true);
      expect(entity.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(16);
    }
    expect(ctx.hasStatus(enemyFar, 'READ_ONLY')).toBe(false);

    // 非铺设 tick：新进入区内的单位被补挂 READ_ONLY（5 + 16 = 21），旧状态未到阈值不覆盖
    const latecomer = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 1900, y: 8200 } });
    ctx.setTick(5);
    E06_CORRUPT_WATCH_BEHAVIOR.onTick?.(watch, ctx);
    expect(latecomer.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(21);
    expect(enemyNear.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(16);
    expect(ctx.hasStatus(enemyFar, 'READ_ONLY')).toBe(false);
    expect(ctx.getZones('READ_ONLY')).toHaveLength(1);

    // 10 ticks 周期铺设第二层只读区
    ctx.setTick(10);
    const newcomer = ctx.createUnit({ unitId: 'B01', faction: 'ENEMY', pos: { x: 1600, y: 8000 } });
    E06_CORRUPT_WATCH_BEHAVIOR.onTick?.(watch, ctx);
    zones = ctx.getZones('READ_ONLY');
    expect(zones).toHaveLength(2);
    expect(zones[1].expiresTick).toBe(24);
    expect(newcomer.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(26);
    expect(latecomer.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(21);

    // 20 ticks：第一层只读区过期，旧 READ_ONLY 已过期的单位被重新挂上
    ctx.setTick(20);
    expect(ctx.hasStatus(ally, 'READ_ONLY')).toBe(false);
    E06_CORRUPT_WATCH_BEHAVIOR.onTick?.(watch, ctx);
    zones = ctx.getZones('READ_ONLY');
    expect(zones).toHaveLength(2);
    expect(zones.every((zone) => zone.expiresTick > 20)).toBe(true);
    expect(ally.statuses.find((status) => status.type === 'READ_ONLY')?.expiresTick).toBe(36);
  });
});

