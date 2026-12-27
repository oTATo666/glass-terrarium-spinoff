import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';

const DEFAULT_IMPRISON_TICKS = 80;
const DEFAULT_SUMMON_COUNT = 2;
const DEFAULT_TRIGGER_RADIUS = 520;
const DEFAULT_SUMMON_OFFSET_X = 260;
const MINION_UNIT_ID = 'D01_MINION';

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

function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function pickFirstContactEnemy(
  self: UnitRuntimeState,
  ctx: RuleContext,
  triggerRadius: number,
): UnitRuntimeState | null {
  const radiusSq = triggerRadius * triggerRadius;
  let best: UnitRuntimeState | null = null;
  let bestDistSq = Number.MAX_SAFE_INTEGER;
  for (const entity of ctx.getAliveEntities()) {
    if (entity.entityId === self.entityId) continue;
    if (entity.faction === self.faction) continue;
    const distSq = distanceSq(entity.pos.x, entity.pos.y, self.pos.x, self.pos.y);
    if (distSq > radiusSq) continue;
    if (
      best === null ||
      distSq < bestDistSq ||
      (distSq === bestDistSq && entity.entityId < best.entityId)
    ) {
      best = entity;
      bestDistSq = distSq;
    }
  }
  return best;
}

/**
 * D03 人皮礼盒：落地瞬移到战场中线附近伪装诱饵；
 * 首个进入触发半径的敌人被 IMPRISONED 禁锢 80 ticks，随后原地召出 2 只 D01_MINION，
 * customCounters.triggered = 1 保证每条命只触发一次。
 */
export const D03_MIMIC_GIFT_BOX_BEHAVIOR: UnitBehavior = {
  unitId: 'D03',
  onSpawn(self, _ctx) {
    self.pos.y = Math.floor(LOGICAL_HEIGHT / 2);
    self.pos.x = clampInt(self.pos.x, 0, LOGICAL_WIDTH);
    self.vel.x = 0;
    self.vel.y = 0;
    self.isMoving = false;
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    if (self.customCounters.triggered === 1) return;

    const triggerRadius = readParam(ctx, self.unitId, 'triggerRadius', DEFAULT_TRIGGER_RADIUS);
    const target = pickFirstContactEnemy(self, ctx, triggerRadius);
    if (target === null) return;

    const imprisonTicks = readParam(ctx, self.unitId, 'imprisonTicks', DEFAULT_IMPRISON_TICKS);
    ctx.applyStatus(target.entityId, {
      type: 'IMPRISONED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + imprisonTicks,
      value: 1,
      stacks: 1,
    });

    const summonCount = readParam(ctx, self.unitId, 'summonCount', DEFAULT_SUMMON_COUNT);
    const offsetX = readParam(ctx, self.unitId, 'summonOffsetX', DEFAULT_SUMMON_OFFSET_X);
    const spawnPos = {
      x: clampInt(self.pos.x + offsetX, 0, LOGICAL_WIDTH),
      y: clampInt(self.pos.y, 0, LOGICAL_HEIGHT),
    };
    ctx.spawnUnit({
      unitId: MINION_UNIT_ID,
      faction: self.faction,
      pos: spawnPos,
      count: summonCount,
    });
    self.customCounters.triggered = 1;
    ctx.emitVisualCue({
      type: 'TEXT_POP',
      pos: { x: self.pos.x, y: self.pos.y },
      entityId: self.entityId,
      text: '人皮礼盒撕开！',
      durationTicks: 26,
    });
  },
};
