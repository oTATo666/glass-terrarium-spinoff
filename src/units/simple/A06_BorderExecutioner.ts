import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { LOGICAL_HEIGHT } from '@/types';

const DEFAULT_EXECUTE_DAMAGE = 320;
const DEFAULT_EXECUTION_COOLDOWN_TICKS = 80;
const DEFAULT_BORDER_DEPTH_BPS = 6500;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isDeepInOwnHalf(self: UnitRuntimeState, enemy: UnitRuntimeState, depthBps: number): boolean {
  if (self.faction === 'ENEMY') {
    const threshold = Math.floor((LOGICAL_HEIGHT * (10000 - depthBps)) / 10000);
    return enemy.pos.y <= threshold;
  }
  const threshold = Math.floor((LOGICAL_HEIGHT * depthBps) / 10000);
  return enemy.pos.y >= threshold;
}

function pickExecutionTarget(
  self: UnitRuntimeState,
  ctx: RuleContext,
  depthBps: number,
): UnitRuntimeState | null {
  let best: UnitRuntimeState | null = null;
  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.faction === self.faction) continue;
    if (entity.tier === 'BOSS') continue;
    if (!isDeepInOwnHalf(self, entity, depthBps)) continue;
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

/**
 * A06 越界处刑官：周期性扫描深入己方半场的非 BOSS 敌方单位（我方 y ≥ 65% 战场高度 / 敌方 y ≤ 35%），
 * 冷却结束后瞬移至目标位置并派发 DIRECT + TRUE_DAMAGE 处刑结算。
 */
export const A06_BORDER_EXECUTIONER_BEHAVIOR: UnitBehavior = {
  unitId: 'A06',
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    const cooldownTicks = Math.max(
      1,
      readParam(ctx, self.unitId, 'executionCooldownTicks', DEFAULT_EXECUTION_COOLDOWN_TICKS),
    );
    const lastExecuteTick = self.customCounters.lastExecuteTick ?? -cooldownTicks;
    if (ctx.tick < lastExecuteTick + cooldownTicks) return;

    const depthBps = readParam(ctx, self.unitId, 'borderDepthBps', DEFAULT_BORDER_DEPTH_BPS);
    const target = pickExecutionTarget(self, ctx, depthBps);
    if (target === null) return;

    const executeDamage = readParam(ctx, self.unitId, 'executeDamage', DEFAULT_EXECUTE_DAMAGE);

    // 瞬移至越界目标所在位置并终止当前移动
    self.pos.x = target.pos.x;
    self.pos.y = target.pos.y;
    self.vel.x = 0;
    self.vel.y = 0;
    self.isMoving = false;
    self.customCounters.lastExecuteTick = ctx.tick;
    self.customCounters.executionCount = (self.customCounters.executionCount ?? 0) + 1;

    if (executeDamage > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, executeDamage, ['DIRECT', 'TRUE_DAMAGE'], 0);
    }
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: target.pos.x, y: target.pos.y },
      entityId: target.entityId,
      text: '【越界处刑！】',
      durationTicks: 28,
    });
  },
};
