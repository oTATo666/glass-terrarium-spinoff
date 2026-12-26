import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_MOVING_CRIT_BPS = 24000;
const DEFAULT_SPLASH_RADIUS = 700;
const DEFAULT_SPLASH_RATIO_BPS = 6500;
const CRIT_BANNER_COOLDOWN_TICKS = 50;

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
 * A01 红绿灯猎手：只锁定并攻击正在移动的敌人，打出 300% 暴击并触发小范围溅射，对站桩单位完全无视。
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
    const splashRadius = readParam(ctx, self.unitId, 'splashRadius', DEFAULT_SPLASH_RADIUS);
    const splashRatioBps = readParam(ctx, self.unitId, 'splashRatioBps', DEFAULT_SPLASH_RATIO_BPS);
    const amount = Math.floor((self.attack * critBps) / BPS_BASE);
    if (amount > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, amount, ['DIRECT', 'CRITICAL'], 0);
      let hitCount = 1;
      let kills = 0;
      const latestTarget = ctx.getEntity(target.entityId) ?? target;
      if (
        latestTarget.lifecycle === 'DEAD' ||
        latestTarget.lifecycle === 'ERASED' ||
        latestTarget.hp <= 0
      ) {
        kills += 1;
      }
      const splashAmount = Math.floor((amount * splashRatioBps) / BPS_BASE);
      if (splashAmount > 0 && splashRadius > 0) {
        const radiusSq = splashRadius * splashRadius;
        for (const other of ctx.getAliveEntities()) {
          if (other.entityId === target.entityId) continue;
          if (other.entityId === self.entityId) continue;
          if (other.faction === self.faction) continue;
          if (other.lifecycle !== 'ALIVE') continue;
          if (distanceSq(other.pos, target.pos) <= radiusSq) {
            ctx.dispatchDamage(
              self.entityId,
              other.entityId,
              splashAmount,
              ['AOE', 'NON_DIRECT', 'CRITICAL'],
              0,
            );
            hitCount += 1;
            const latestOther = ctx.getEntity(other.entityId) ?? other;
            if (
              latestOther.lifecycle === 'DEAD' ||
              latestOther.lifecycle === 'ERASED' ||
              latestOther.hp <= 0
            ) {
              kills += 1;
            }
          }
        }
      }
      if (kills >= 1 || hitCount >= 3) {
        const lastBannerTick = self.customCounters.lastCritBannerTick ?? -999;
        if (ctx.tick >= lastBannerTick + CRIT_BANNER_COOLDOWN_TICKS) {
          self.customCounters.lastCritBannerTick = ctx.tick;
          ctx.emitVisualCue({
            type: 'COUNTER_BANNER',
            pos: { x: target.pos.x, y: target.pos.y },
            entityId: target.entityId,
            text:
              kills >= 1
                ? `【红灯违章处刑！击杀 ${kills} 名冲锋敌军！】`
                : `【红灯违章处刑！暴击溅射 ${hitCount} 目标！】`,
            durationTicks: 34,
          });
        }
      } else if (hitCount >= 2) {
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: target.pos.x, y: target.pos.y },
          entityId: target.entityId,
          text: '移动暴击溅射！',
          durationTicks: 18,
        });
      }
    }
    // 已由本钩子派发带 CRITICAL 的伤害，返回 false 阻止核心再走默认普攻
    return false;
  },
};
