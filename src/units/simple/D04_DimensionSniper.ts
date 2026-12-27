import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_SNIPE_RATIO_BPS = BPS_BASE;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

/**
 * D04 高维狙击手：完全无视距离与站位，永远锁定敌方 powerScore 最高单位；
 * 攻击前跳过常规弹道，直接派发 DIRECT + CONCEPT_SNIPE 概念狙击伤害并阻断常规普攻。
 */
export const D04_DIMENSION_SNIPER_BEHAVIOR: UnitBehavior = {
  unitId: 'D04',
  selectTarget(self, candidates, _ctx) {
    let best: UnitRuntimeState | null = null;
    for (const candidate of candidates) {
      if (candidate.entityId === self.entityId) continue;
      if (candidate.faction === self.faction) continue;
      if (candidate.lifecycle !== 'ALIVE') continue;
      if (best === null) {
        best = candidate;
        continue;
      }
      if (candidate.powerScore > best.powerScore) {
        best = candidate;
      } else if (candidate.powerScore === best.powerScore && candidate.entityId < best.entityId) {
        best = candidate;
      }
    }
    return best;
  },
  onBeforeAttack(self, target, ctx) {
    if (self.lifecycle !== 'ALIVE' || target.lifecycle !== 'ALIVE') return false;
    const ratioBps = readParam(ctx, self.unitId, 'snipeRatioBps', DEFAULT_SNIPE_RATIO_BPS);
    const amount = Math.floor((self.attack * ratioBps) / BPS_BASE);
    if (amount > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, amount, ['DIRECT', 'CONCEPT_SNIPE'], 0);
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: '概念狙击！',
        durationTicks: 20,
      });
    }
    return false;
  },
};
