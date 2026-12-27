import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_TRANSFER_BPS = 5000;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function pickHighestEnemy(self: UnitRuntimeState, ctx: RuleContext): UnitRuntimeState | null {
  let best: UnitRuntimeState | null = null;
  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.faction === self.faction) continue;
    if (ctx.hasStatus(entity, 'UNCOORDINATED')) continue;
    if (best === null) {
      best = entity;
      continue;
    }
    if (entity.powerScore > best.powerScore) {
      best = entity;
    } else if (entity.powerScore === best.powerScore && entity.entityId < best.entityId) {
      best = entity;
    }
  }
  return best;
}

function resolveBoundTarget(self: UnitRuntimeState, ctx: RuleContext): UnitRuntimeState | null {
  const boundId = self.customCounters.boundTargetId;
  if (boundId !== undefined) {
    const bound = ctx.getEntity(boundId);
    if (
      bound &&
      bound.entityId !== self.entityId &&
      bound.faction !== self.faction &&
      bound.lifecycle === 'ALIVE' &&
      !ctx.hasStatus(bound, 'UNCOORDINATED')
    ) {
      return bound;
    }
    return null;
  }
  return pickHighestEnemy(self, ctx);
}

/**
 * C06 替身稻草人：落地绑定敌方战力最高且非无坐标态的单位；
 * 自身受到原始伤害（depth 0、未取消、未转治疗、未静音）时把 50% 伤害以 TRANSFERRED 子事件转移给对方（depth = 1）。
 */
export const C06_SCARECROW_BEHAVIOR: UnitBehavior = {
  unitId: 'C06',
  onSpawn(self, ctx) {
    const bound = pickHighestEnemy(self, ctx);
    if (bound !== null) {
      self.customCounters.boundTargetId = bound.entityId;
    }
  },
  onDamageIntercept(self, event, ctx) {
    if (event.targetEntityId !== self.entityId) return;
    if (event.propagationDepth !== 0) return;
    if (event.cancelled || event.convertedToHeal) return;
    if (event.amount <= 0) return;
    if (ctx.hasStatus(self, 'SILENCED')) return;
    if (self.lifecycle !== 'ALIVE') return;

    const bound = resolveBoundTarget(self, ctx);
    if (bound === null) return;

    const transferBps = readParam(ctx, self.unitId, 'transferBps', DEFAULT_TRANSFER_BPS);
    const transferredAmount = Math.floor((event.amount * transferBps) / BPS_BASE);
    if (transferredAmount <= 0) return;

    // 先派发 depth = 1 的转移子事件（子事件不会再次触发稻草人拦截，杜绝递归）
    ctx.dispatchDamage(self.entityId, bound.entityId, transferredAmount, ['TRANSFERRED'], 1);
    event.amount = Math.max(0, event.amount - transferredAmount);
  },
};
