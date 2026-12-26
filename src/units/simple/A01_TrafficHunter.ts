import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_MOVING_CRIT_BPS = 20000;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function distanceSq(a: Vec2Int, b: Vec2Int): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * A01 红绿灯猎手：只锁定并攻击正在移动的敌人，对站桩单位完全无视。
 */
export const A01_TRAFFIC_HUNTER_BEHAVIOR: UnitBehavior = {
  unitId: 'A01',
  selectTarget(self, candidates) {
    let best: UnitRuntimeState | null = null;
    let bestDist = Number.MAX_SAFE_INTEGER;
    for (const candidate of candidates) {
      if (candidate.entityId === self.entityId) continue;
      if (candidate.faction === self.faction) continue;
      if (candidate.lifecycle !== 'ALIVE') continue;
      if (!candidate.isMoving) continue;
      const dist = distanceSq(self.pos, candidate.pos);
      const isCloser = dist < bestDist;
      const isTieBreak = dist === bestDist && best !== null && candidate.entityId < best.entityId;
      if (isCloser || isTieBreak) {
        best = candidate;
        bestDist = dist;
      }
    }
    return best;
  },
  onBeforeAttack(self, target, ctx) {
    if (target.lifecycle !== 'ALIVE' || !target.isMoving) {
      // 站桩目标完全无视：不派发任何伤害，并阻止默认普攻
      return false;
    }
    const critBps = readParam(ctx, self.unitId, 'movingCritBps', DEFAULT_MOVING_CRIT_BPS);
    const amount = Math.floor((self.attack * critBps) / BPS_BASE);
    if (amount > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, amount, ['DIRECT', 'CRITICAL'], 0);
    }
    // 已由本钩子派发带 CRITICAL 的伤害，返回 false 阻止核心再走默认普攻
    return false;
  },
};
