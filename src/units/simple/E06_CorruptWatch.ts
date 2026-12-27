import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int, ZoneState } from '@/types';

const DEFAULT_READ_ONLY_RADIUS = 1800;
const DEFAULT_READ_ONLY_INTERVAL_TICKS = 10;
const DEFAULT_READ_ONLY_ZONE_LIFETIME_TICKS = 14;
const DEFAULT_READ_ONLY_STATUS_TICKS = 16;
const STATUS_REFRESH_THRESHOLD_TICKS = 2;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isInsideZone(pos: Vec2Int, zone: ZoneState): boolean {
  const dx = pos.x - zone.center.x;
  const dy = pos.y - zone.center.y;
  return dx * dx + dy * dy <= zone.radius * zone.radius;
}

function ensureReadOnly(
  self: UnitRuntimeState,
  target: UnitRuntimeState,
  ctx: RuleContext,
  durationTicks: number,
): void {
  const existing = target.statuses.find((status) => status.type === 'READ_ONLY');
  if (
    existing &&
    (existing.expiresTick < 0 || existing.expiresTick - ctx.tick > STATUS_REFRESH_THRESHOLD_TICKS)
  ) {
    return;
  }
  ctx.applyStatus(target.entityId, {
    type: 'READ_ONLY',
    sourceEntityId: self.entityId,
    expiresTick: ctx.tick + durationTicks,
    value: 1,
    stacks: 1,
  });
}

function applyReadOnlyInRadius(self: UnitRuntimeState, ctx: RuleContext, radius: number): void {
  const statusTicks = readParam(ctx, self.unitId, 'readOnlyStatusTicks', DEFAULT_READ_ONLY_STATUS_TICKS);
  for (const entity of ctx.getAliveEntities()) {
    const dx = entity.pos.x - self.pos.x;
    const dy = entity.pos.y - self.pos.y;
    if (dx * dx + dy * dy > radius * radius) continue;
    ensureReadOnly(self, entity, ctx, statusTicks);
  }
}

function pulseReadOnlyZone(self: UnitRuntimeState, ctx: RuleContext): void {
  const radius = readParam(ctx, self.unitId, 'readOnlyRadius', DEFAULT_READ_ONLY_RADIUS);
  const lifetimeTicks = readParam(
    ctx,
    self.unitId,
    'readOnlyZoneLifetimeTicks',
    DEFAULT_READ_ONLY_ZONE_LIFETIME_TICKS,
  );
  ctx.spawnZone({
    type: 'READ_ONLY',
    ownerEntityId: self.entityId,
    faction: self.faction,
    center: { x: self.pos.x, y: self.pos.y },
    radius,
    expiresTick: ctx.tick + lifetimeTicks,
    value: 1,
  });
  applyReadOnlyInRadius(self, ctx, radius);
}

/**
 * E06 坏档怀表：周期性维护局部 READ_ONLY 只读区并给区内单位挂 READ_ONLY（16 ticks），
 * 区内单位无法回血、复活或读档；非铺设 tick 仍会补挂区内单位的 READ_ONLY。
 */
export const E06_CORRUPT_WATCH_BEHAVIOR: UnitBehavior = {
  unitId: 'E06',
  onSpawn(self, ctx) {
    pulseReadOnlyZone(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    const intervalTicks = Math.max(
      1,
      readParam(ctx, self.unitId, 'readOnlyIntervalTicks', DEFAULT_READ_ONLY_INTERVAL_TICKS),
    );
    const delta = ctx.tick - self.spawnTick;
    if (delta >= 0 && delta % intervalTicks === 0) {
      pulseReadOnlyZone(self, ctx);
      return;
    }
    const ownZones = ctx
      .getZones('READ_ONLY')
      .filter((zone) => zone.ownerEntityId === self.entityId);
    if (ownZones.length === 0) return;
    const statusTicks = readParam(ctx, self.unitId, 'readOnlyStatusTicks', DEFAULT_READ_ONLY_STATUS_TICKS);
    for (const entity of ctx.getAliveEntities()) {
      if (!ownZones.some((zone) => isInsideZone(entity.pos, zone))) continue;
      ensureReadOnly(self, entity, ctx, statusTicks);
    }
  },
};
