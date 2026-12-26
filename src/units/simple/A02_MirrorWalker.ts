import type { RuleContext, UnitBehavior } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_REFLECT_BPS = 13500;
const REFLECT_BANNER_COOLDOWN_TICKS = 50;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

/**
 * A02 镜面行者：反弹 120%~150%（默认 135%）直接伤害为真实伤害给攻击者。
 * 反伤派生事件强制 propagationDepth = 1，形成单跳 DAG，严防两只镜面行者无限反伤；
 * 自身被 POLLUTED 污染时反伤失效（克制链）。
 */
export const A02_MIRROR_WALKER_BEHAVIOR: UnitBehavior = {
  unitId: 'A02',
  onDamageIntercept(self, event, ctx) {
    if (!event.flags.has('DIRECT')) return;
    if (event.propagationDepth !== 0) return;
    if (event.cancelled || event.convertedToHeal) return;
    if (ctx.hasStatus(self, 'POLLUTED')) return;
    if (event.targetEntityId !== self.entityId) return;
    if (event.sourceEntityId === null || event.sourceEntityId === self.entityId) return;
    if (event.amount <= 0) return;

    const reflectBps = readParam(ctx, self.unitId, 'reflectBps', DEFAULT_REFLECT_BPS);
    const reflectedAmount = Math.floor((event.amount * reflectBps) / BPS_BASE);
    if (reflectedAmount <= 0) return;

    ctx.dispatchDamage(
      self.entityId,
      event.sourceEntityId,
      reflectedAmount,
      ['REFLECTED', 'TRUE_DAMAGE'],
      1,
    );

    const attacker = ctx.getEntity(event.sourceEntityId);
    if (
      attacker &&
      (attacker.lifecycle === 'DEAD' || attacker.lifecycle === 'ERASED' || attacker.hp <= 0)
    ) {
      const lastBannerTick = self.customCounters.lastReflectBannerTick ?? -999;
      if (ctx.tick >= lastBannerTick + REFLECT_BANNER_COOLDOWN_TICKS) {
        self.customCounters.lastReflectBannerTick = ctx.tick;
        ctx.emitVisualCue({
          type: 'COUNTER_BANNER',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: '【镜面处刑！反伤弹杀敌军！】',
          durationTicks: 34,
        });
      }
    }
  },
};
