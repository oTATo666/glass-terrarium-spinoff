import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';

const DEFAULT_BLACKOUT_RADIUS = 1500;
const DEFAULT_ZONE_LIFETIME_TICKS = 80;
const DEFAULT_PULSE_INTERVAL_TICKS = 20;
const DEFAULT_IFF_DURATION_TICKS = 24;

export interface InkBlobHook {
  onInkPaintArea(
    source: UnitRuntimeState,
    center: Vec2Int,
    radius: number,
    ctx: RuleContext,
  ): void;
}

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function paintInkZone(self: UnitRuntimeState, hook: InkBlobHook, ctx: RuleContext): void {
  const radius = readParam(ctx, self.unitId, 'blackoutRadius', DEFAULT_BLACKOUT_RADIUS);
  const lifetime = readParam(ctx, self.unitId, 'zoneLifetimeTicks', DEFAULT_ZONE_LIFETIME_TICKS);

  ctx.spawnZone({
    type: 'INK_BLACKOUT',
    ownerEntityId: self.entityId,
    faction: self.faction,
    center: { x: self.pos.x, y: self.pos.y },
    radius,
    expiresTick: ctx.tick + lifetime,
    value: 1,
  });

  const radiusSq = radius * radius;
  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.tier === 'BOSS' || entity.tier === 'STRUCTURE') continue;
    const dx = entity.pos.x - self.pos.x;
    const dy = entity.pos.y - self.pos.y;
    if (dx * dx + dy * dy > radiusSq) continue;
    ctx.applyStatus(entity.entityId, {
      type: 'IFF_DISABLED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + DEFAULT_IFF_DURATION_TICKS,
      value: 1,
      stacks: 1,
    });
  }

  hook.onInkPaintArea(self, self.pos, radius, ctx);
}

/**
 * E01 失控的改写墨水团：
 * 落地与每 20 ticks 在地面铺设敌我不分墨水区（IFF_DISABLED），
 * 并回调核心层以支持涂抹【嵌套悖论箱】房间隔断与切断【绝对数值体】底层供能桩。
 */
export function createRunawayInkBlobBehavior(hook: InkBlobHook): UnitBehavior {
  return {
    unitId: 'E01',
    onSpawn(self, ctx) {
      paintInkZone(self, hook, ctx);
    },
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      if (ctx.tick > self.spawnTick && (ctx.tick - self.spawnTick) % DEFAULT_PULSE_INTERVAL_TICKS === 0) {
        paintInkZone(self, hook, ctx);
      }
    },
  };
}
