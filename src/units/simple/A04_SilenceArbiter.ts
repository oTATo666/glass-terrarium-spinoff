import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';

const DEFAULT_SILENCE_RADIUS = 1800;
const DEFAULT_SILENCE_INTERVAL_TICKS = 20;
const DEFAULT_SILENCE_ZONE_LIFETIME_TICKS = 24;
const DEFAULT_SILENCED_TICKS = 40;
const STATUS_REFRESH_THRESHOLD_TICKS = 2;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isWithinRadius(a: Vec2Int, b: Vec2Int, radius: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= radius * radius;
}

function ensureSilenced(
  self: UnitRuntimeState,
  target: UnitRuntimeState,
  ctx: RuleContext,
  durationTicks: number,
): void {
  const existing = target.statuses.find((status) => status.type === 'SILENCED');
  if (
    existing &&
    (existing.expiresTick < 0 || existing.expiresTick - ctx.tick > STATUS_REFRESH_THRESHOLD_TICKS)
  ) {
    return;
  }
  ctx.applyStatus(target.entityId, {
    type: 'SILENCED',
    sourceEntityId: self.entityId,
    expiresTick: ctx.tick + durationTicks,
    value: 1,
    stacks: 1,
  });
}

function pulseSilenceZone(self: UnitRuntimeState, ctx: RuleContext): void {
  const radius = readParam(ctx, self.unitId, 'silenceRadius', DEFAULT_SILENCE_RADIUS);
  const lifetimeTicks = readParam(
    ctx,
    self.unitId,
    'silenceZoneLifetimeTicks',
    DEFAULT_SILENCE_ZONE_LIFETIME_TICKS,
  );
  const silencedTicks = readParam(ctx, self.unitId, 'silencedTicks', DEFAULT_SILENCED_TICKS);

  ctx.spawnZone({
    type: 'SILENCE',
    ownerEntityId: self.entityId,
    faction: self.faction,
    center: { x: self.pos.x, y: self.pos.y },
    radius,
    expiresTick: ctx.tick + lifetimeTicks,
    value: 1,
  });

  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.faction === self.faction) continue;
    if (!isWithinRadius(entity.pos, self.pos, radius)) continue;
    ensureSilenced(self, entity, ctx, silencedTicks);
  }
}

/**
 * A04 静音仲裁者：落地立即展开 SILENCE 静音区，此后每 20 ticks 在脚下重新铺设静音区；
 * 区内所有敌方单位被施加 40 ticks 的 SILENCED，只能普攻无法触发主动技能。
 */
export const A04_SILENCE_ARBITER_BEHAVIOR: UnitBehavior = {
  unitId: 'A04',
  onSpawn(self, ctx) {
    pulseSilenceZone(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    const intervalTicks = Math.max(
      1,
      readParam(ctx, self.unitId, 'silenceIntervalTicks', DEFAULT_SILENCE_INTERVAL_TICKS),
    );
    if (ctx.tick >= self.spawnTick && (ctx.tick - self.spawnTick) % intervalTicks === 0) {
      pulseSilenceZone(self, ctx);
    }
  },
};
