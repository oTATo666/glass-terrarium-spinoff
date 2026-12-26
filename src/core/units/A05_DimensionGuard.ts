import type { RuleContext, UnitBehavior } from '@/types';

const DEFAULT_FIELD_RADIUS = 1400;
const REFRESH_INTERVAL_TICKS = 10;
const ZONE_TTL_TICKS = 14;

/**
 * A05 维度保安：展开「禁止花活」领域（ANTI_GIMMICK），
 * 区内敌人的无敌、闪避、分身全部失效（由 RulePipeline Stage 2 裁决）。
 */
export const A05_DIMENSION_GUARD_BEHAVIOR: UnitBehavior = {
  unitId: 'A05',
  onSpawn(self, ctx) {
    spawnGuardField(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    if ((ctx.tick - self.spawnTick) % REFRESH_INTERVAL_TICKS === 0) {
      spawnGuardField(self, ctx);
    }
  },
};

function spawnGuardField(
  self: Parameters<NonNullable<UnitBehavior['onSpawn']>>[0],
  ctx: RuleContext,
): void {
  const radius = ctx.getUnitConfig(self.unitId)?.params.fieldRadius ?? DEFAULT_FIELD_RADIUS;
  ctx.spawnZone({
    type: 'ANTI_GIMMICK',
    ownerEntityId: self.entityId,
    faction: self.faction,
    center: { x: self.pos.x, y: self.pos.y },
    radius,
    expiresTick: ctx.tick + ZONE_TTL_TICKS,
    value: 1,
  });
}
