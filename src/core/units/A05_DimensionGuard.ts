import type { RuleContext, UnitBehavior } from '@/types';

const DEFAULT_FIELD_RADIUS = 2600;
const REFRESH_INTERVAL_TICKS = 10;
const ZONE_TTL_TICKS = 14;

/**
 * A05 维度保安：展开大范围「禁止花活」领域（ANTI_GIMMICK），
 * 进场与脉冲瞬间剥除敌人无敌/闪避，并直接震碎抹除区内所有分身单位（如 C03 薛定谔的鹅）。
 */
export const A05_DIMENSION_GUARD_BEHAVIOR: UnitBehavior = {
  unitId: 'A05',
  onSpawn(self, ctx) {
    spawnGuardFieldAndPurge(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    if ((ctx.tick - self.spawnTick) % REFRESH_INTERVAL_TICKS === 0) {
      spawnGuardFieldAndPurge(self, ctx);
    }
  },
};

function spawnGuardFieldAndPurge(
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

  const radiusSq = radius * radius;
  let shattered = 0;
  let stripped = 0;

  for (const enemy of ctx.getAllEntities()) {
    if (enemy.entityId === self.entityId) continue;
    const sameSide =
      enemy.faction === self.faction ||
      (enemy.faction === 'ENEMY' && self.faction === 'BOSS') ||
      (enemy.faction === 'BOSS' && self.faction === 'ENEMY');
    if (sameSide) continue;
    if (enemy.layer !== 'BATTLEFIELD') continue;
    if (enemy.tier === 'BOSS' || enemy.tier === 'STRUCTURE') continue;
    if (enemy.lifecycle !== 'ALIVE' && enemy.lifecycle !== 'REVIVING') continue;

    const dx = enemy.pos.x - self.pos.x;
    const dy = enemy.pos.y - self.pos.y;
    if (dx * dx + dy * dy > radiusSq) continue;

    if (ctx.hasStatus(enemy, 'INVINCIBLE')) {
      ctx.removeStatus(enemy.entityId, 'INVINCIBLE');
      stripped += 1;
    }
    if (ctx.hasStatus(enemy, 'DISGUISED')) {
      ctx.removeStatus(enemy.entityId, 'DISGUISED');
      stripped += 1;
    }

    const cfg = ctx.getUnitConfig(enemy.unitId);
    const isClone = enemy.unitId === 'C03' || Boolean(cfg?.tags.includes('CLONE_SPLIT'));
    if (isClone) {
      const count = Math.max(1, enemy.stackCount);
      if (ctx.eraseEntity(enemy.entityId, '维度封禁·碎分身')) {
        shattered += count;
      }
    }
  }

  if (shattered >= 1) {
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: self.pos.x, y: self.pos.y },
      entityId: self.entityId,
      text: `【维度封禁！抹除 ${shattered} 只分身！】`,
      durationTicks: 40,
    });
  } else if (stripped >= 2) {
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: self.pos.x, y: self.pos.y },
      entityId: self.entityId,
      text: `【维度封禁！剥除 ${stripped} 层花活！】`,
      durationTicks: 34,
    });
  }
}
