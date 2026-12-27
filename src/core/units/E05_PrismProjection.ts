import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_SWAP_INTERVAL_TICKS = 60; // 3s
const DEFAULT_REFLECT_BPS = 10000;
const FORM_RAGE = 0; // 暴躁冲锋
const FORM_APATHY = 1; // 冷漠无敌
const FORM_GRUDGE = 2; // 记仇反伤

function isReadOnlyBlocked(entity: UnitRuntimeState, ctx: RuleContext): boolean {
  if (ctx.hasStatus(entity, 'READ_ONLY')) return true;
  return ctx.getZonesAt(entity.pos, 'READ_ONLY').length > 0;
}

function applyPrismFormStats(self: UnitRuntimeState, form: number, ctx: RuleContext): void {
  const baseAttack = ctx.getUnitConfig(self.unitId)?.stats.attack ?? self.attack;
  if (form === FORM_RAGE) {
    self.attack = Math.floor((baseAttack * 135) / 100);
    ctx.applyStatus(self.entityId, {
      type: 'BUFF_HASTE',
      sourceEntityId: self.entityId,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });
  } else {
    self.attack = baseAttack;
    ctx.removeStatus(self.entityId, 'BUFF_HASTE');
  }
}

/**
 * E05 切面投影（失控版）：
 * 同 tick 同阵营生成的 3 个实例按顺序分配 3 种形态：
 * - 0 暴躁冲锋：常驻 BUFF_HASTE + 135% 攻击力；
 * - 1 冷漠无敌：每 60 ticks 前 36 ticks 挂 INVINCIBLE；
 * - 2 记仇反伤：受 depth === 0 伤害时反弹 100% REFLECTED + NON_DIRECT（depth = 1）。
 * 每 60 ticks（3 秒）由组内存活且 entityId 最小的实例将组内 pos 与 hp（遵守只读区禁增血）循环轮换 1 位。
 */
export const E05_PRISM_PROJECTION_BEHAVIOR: UnitBehavior = {
  unitId: 'E05',
  onSpawn(self, ctx) {
    const siblings = ctx
      .getAliveEntities(self.faction)
      .filter((e) => e.unitId === 'E05' && e.spawnTick === ctx.tick)
      .sort((a, b) => a.entityId - b.entityId);

    const groupId = siblings.length > 0 ? siblings[0].entityId : self.entityId;
    const idx = Math.max(0, siblings.findIndex((e) => e.entityId === self.entityId));
    const form = idx % 3;

    self.customCounters.prismGroupId = groupId;
    self.customCounters.prismForm = form;
    self.customCounters.lastSwapTick = ctx.tick;
    applyPrismFormStats(self, form, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;

    const form = self.customCounters.prismForm ?? FORM_RAGE;
    if (form === FORM_APATHY) {
      const phase = Math.max(0, ctx.tick - self.spawnTick) % DEFAULT_SWAP_INTERVAL_TICKS;
      if (phase < 36) {
        if (!ctx.hasStatus(self, 'INVINCIBLE')) {
          ctx.applyStatus(self.entityId, {
            type: 'INVINCIBLE',
            sourceEntityId: self.entityId,
            expiresTick: ctx.tick + (36 - phase),
            value: 1,
            stacks: 1,
          });
        }
      } else if (ctx.hasStatus(self, 'INVINCIBLE')) {
        ctx.removeStatus(self.entityId, 'INVINCIBLE');
      }
    }

    const groupId = self.customCounters.prismGroupId ?? self.entityId;
    const groupMembers = ctx
      .getAliveEntities(self.faction)
      .filter((e) => e.unitId === 'E05' && e.customCounters.prismGroupId === groupId)
      .sort((a, b) => a.entityId - b.entityId);

    if (groupMembers.length < 2) return;
    if (groupMembers[0].entityId !== self.entityId) return;

    const interval =
      ctx.getUnitConfig(self.unitId)?.params.swapIntervalTicks ?? DEFAULT_SWAP_INTERVAL_TICKS;
    const safeInterval = Math.max(10, Math.floor(interval));
    const lastSwapTick = self.customCounters.lastSwapTick ?? self.spawnTick;
    if (ctx.tick < lastSwapTick + safeInterval) return;
    self.customCounters.lastSwapTick = ctx.tick;

    const prevStates = groupMembers.map((m) => ({
      x: m.pos.x,
      y: m.pos.y,
      hp: m.hp,
    }));
    const len = groupMembers.length;
    for (let i = 0; i < len; i += 1) {
      const target = groupMembers[i];
      const donor = prevStates[(i + len - 1) % len];
      target.pos.x = donor.x;
      target.pos.y = donor.y;
      if (isReadOnlyBlocked(target, ctx)) {
        target.hp = Math.min(target.hp, Math.max(1, Math.min(target.maxHp, donor.hp)));
      } else {
        target.hp = Math.max(1, Math.min(target.maxHp, donor.hp));
      }
    }
    ctx.emitVisualCue({
      type: 'TEXT_POP',
      pos: { x: self.pos.x, y: self.pos.y },
      entityId: self.entityId,
      text: '切面换位！',
      durationTicks: 22,
    });
  },
  onDamageIntercept(self, event, ctx) {
    if (event.targetEntityId !== self.entityId) return;
    if (event.propagationDepth !== 0) return;
    if (event.cancelled || event.convertedToHeal || event.amount <= 0) return;
    if (ctx.hasStatus(self, 'SILENCED')) return;
    if ((self.customCounters.prismForm ?? FORM_RAGE) !== FORM_GRUDGE) return;
    if (event.sourceEntityId === null) return;

    const source = ctx.getEntity(event.sourceEntityId);
    if (!source || source.lifecycle !== 'ALIVE' || source.faction === self.faction) return;

    const reflected = Math.floor((event.amount * DEFAULT_REFLECT_BPS) / BPS_BASE);
    if (reflected <= 0) return;
    ctx.dispatchDamage(self.entityId, source.entityId, reflected, ['REFLECTED', 'NON_DIRECT'], 1);
  },
};
