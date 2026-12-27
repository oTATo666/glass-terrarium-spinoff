import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';

const DEFAULT_INVERT_INTERVAL_TICKS = 100;
const DEFAULT_INVERT_DURATION_TICKS = 60;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function pickHighestCoordinatedEnemy(
  self: UnitRuntimeState,
  ctx: RuleContext,
): UnitRuntimeState | null {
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

/**
 * D05 因果倒置师：每 100 ticks 锁定敌方 powerScore 最高且非无坐标态的主力，
 * 施加 60 ticks 的 CAUSAL_INVERTED（目标造成的伤害倒置为治疗）。
 */
export const D05_CAUSAL_INVERTER_BEHAVIOR: UnitBehavior = {
  unitId: 'D05',
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    const intervalTicks = Math.max(
      1,
      readParam(ctx, self.unitId, 'invertIntervalTicks', DEFAULT_INVERT_INTERVAL_TICKS),
    );
    const elapsed = ctx.tick - self.spawnTick;
    if (elapsed < intervalTicks || elapsed % intervalTicks !== 0) return;
    if (self.customCounters.lastInvertTick === ctx.tick) return;

    const target = pickHighestCoordinatedEnemy(self, ctx);
    if (target === null) return;

    const durationTicks = readParam(
      ctx,
      self.unitId,
      'invertDurationTicks',
      DEFAULT_INVERT_DURATION_TICKS,
    );
    ctx.applyStatus(target.entityId, {
      type: 'CAUSAL_INVERTED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + durationTicks,
      value: 1,
      stacks: 1,
    });
    self.customCounters.lastInvertTick = ctx.tick;
    self.customCounters.invertCount = (self.customCounters.invertCount ?? 0) + 1;
  },
};
