import type { PlayableFaction, RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';

const DEFAULT_OPEN_TICKS = 80;
const DEFAULT_DOOR_RADIUS = 780;
const DEFAULT_DOOR_AOE_RADIUS = 1500;
const DEFAULT_AOE_DAMAGE = 260;
const DEFAULT_IMPRISON_REFRESH_TICKS = 12;
const STATUS_REFRESH_THRESHOLD_TICKS = 2;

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

function resolveEnemyFaction(faction: UnitRuntimeState['faction']): PlayableFaction {
  return faction === 'PLAYER' ? 'ENEMY' : 'PLAYER';
}

function isWithinRadius(a: Vec2Int, b: Vec2Int, radius: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= radius * radius;
}

function ensureDoorLock(
  self: UnitRuntimeState,
  target: UnitRuntimeState,
  ctx: RuleContext,
  durationTicks: number,
): void {
  const imprison = target.statuses.find((status) => status.type === 'IMPRISONED');
  if (
    !imprison ||
    (imprison.expiresTick >= 0 && imprison.expiresTick - ctx.tick <= STATUS_REFRESH_THRESHOLD_TICKS)
  ) {
    ctx.applyStatus(target.entityId, {
      type: 'IMPRISONED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + durationTicks,
      value: 1,
      stacks: 1,
    });
  }
  const slowed = target.statuses.find((status) => status.type === 'SLOWED');
  if (
    !slowed ||
    (slowed.expiresTick >= 0 && slowed.expiresTick - ctx.tick <= STATUS_REFRESH_THRESHOLD_TICKS)
  ) {
    ctx.applyStatus(target.entityId, {
      type: 'SLOWED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + durationTicks,
      value: 5000,
      stacks: 1,
    });
  }
}

function lockNearbyEnemies(self: UnitRuntimeState, ctx: RuleContext): void {
  const doorRadius = readParam(ctx, self.unitId, 'doorRadius', DEFAULT_DOOR_RADIUS);
  const refreshTicks = readParam(
    ctx,
    self.unitId,
    'imprisonRefreshTicks',
    DEFAULT_IMPRISON_REFRESH_TICKS,
  );
  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.faction === self.faction) continue;
    if (!isWithinRadius(entity.pos, self.pos, doorRadius)) continue;
    ensureDoorLock(self, entity, ctx, refreshTicks);
  }
}

/**
 * E03 西崖木门·堵门本体：onSpawn 瞬移至敌方出生点正中并记录 openTick = ctx.tick + 80；
 * 开门前持续禁锢/减速门口敌人，到期瞬间对周围敌方释放一次 AOE + NON_DIRECT 蓄力伤害并置 opened = 1。
 */
export const E03_WEST_CLIFF_DOOR_BEHAVIOR: UnitBehavior = {
  unitId: 'E03',
  onSpawn(self, ctx) {
    const enemyFaction = resolveEnemyFaction(self.faction);
    const spawnPoint = ctx.getFactionSpawnPoint(enemyFaction);
    self.pos.x = clampInt(spawnPoint.x, 0, LOGICAL_WIDTH);
    self.pos.y = clampInt(spawnPoint.y, 0, LOGICAL_HEIGHT);
    self.vel.x = 0;
    self.vel.y = 0;
    self.isMoving = false;

    const openTicks = readParam(ctx, self.unitId, 'openTicks', DEFAULT_OPEN_TICKS);
    self.customCounters.openTick = ctx.tick + openTicks;
    self.customCounters.opened = 0;
    lockNearbyEnemies(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    const openTicks = readParam(ctx, self.unitId, 'openTicks', DEFAULT_OPEN_TICKS);
    const openTick = self.customCounters.openTick ?? self.spawnTick + openTicks;

    if (self.customCounters.opened === 1) return;

    if (ctx.tick < openTick) {
      lockNearbyEnemies(self, ctx);
      return;
    }

    self.customCounters.opened = 1;
    const aoeRadius = readParam(ctx, self.unitId, 'doorAoeRadius', DEFAULT_DOOR_AOE_RADIUS);
    const aoeDamage = readParam(ctx, self.unitId, 'aoeDamage', DEFAULT_AOE_DAMAGE);
    for (const entity of ctx.getAliveEntities()) {
      if (entity.entityId === self.entityId) continue;
      if (entity.faction === self.faction) continue;
      if (!isWithinRadius(entity.pos, self.pos, aoeRadius)) continue;
      if (aoeDamage > 0) {
        ctx.dispatchDamage(self.entityId, entity.entityId, aoeDamage, ['AOE', 'NON_DIRECT'], 0);
      }
    }
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: self.pos.x, y: self.pos.y },
      entityId: self.entityId,
      text: '【西崖木门洞开！】',
      durationTicks: 34,
    });
  },
};
