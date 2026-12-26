import type { Faction, PlayableFaction, RuleContext, UnitBehavior } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TICK_RATE } from '@/types';

const DEFAULT_INVINCIBLE_TICKS = Math.floor((3 * TICK_RATE) / 2);
const DEFAULT_GATE_CAMP_OFFSET_X = 180;
const DEFAULT_GATE_CAMP_OFFSET_Y = 120;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function resolveEnemyFaction(faction: Faction): PlayableFaction {
  return faction === 'PLAYER' ? 'ENEMY' : 'PLAYER';
}

/**
 * D02 落地堵门怪：onSpawn 立即瞬移至敌方出生点附近，并自带 1.5 秒（30 ticks）INVINCIBLE。
 */
export const D02_GATE_CAMPER_BEHAVIOR: UnitBehavior = {
  unitId: 'D02',
  onSpawn(self, ctx) {
    const enemyFaction = resolveEnemyFaction(self.faction);
    const enemySpawnPoint = ctx.getFactionSpawnPoint(enemyFaction);
    const offsetX = readParam(ctx, self.unitId, 'gateCampOffsetX', DEFAULT_GATE_CAMP_OFFSET_X);
    const offsetY = readParam(ctx, self.unitId, 'gateCampOffsetY', DEFAULT_GATE_CAMP_OFFSET_Y);

    // 朝战场中心方向偏移，落在敌方出生点附近而非完全重叠
    const centerY = Math.floor(LOGICAL_HEIGHT / 2);
    const dirY = enemySpawnPoint.y <= centerY ? 1 : -1;
    self.pos.x = clampInt(enemySpawnPoint.x + offsetX, 0, LOGICAL_WIDTH);
    self.pos.y = clampInt(enemySpawnPoint.y + dirY * offsetY, 0, LOGICAL_HEIGHT);
    self.isMoving = false;
    self.vel.x = 0;
    self.vel.y = 0;

    const invincibleTicks = readParam(ctx, self.unitId, 'invincibleTicks', DEFAULT_INVINCIBLE_TICKS);
    ctx.applyStatus(self.entityId, {
      type: 'INVINCIBLE',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + invincibleTicks,
      value: 1,
      stacks: 1,
    });
  },
};
