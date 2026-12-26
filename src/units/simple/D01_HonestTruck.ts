import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, TICK_RATE } from '@/types';

const DEFAULT_HP_LOCK_TICKS = 2 * TICK_RATE;
const DEFAULT_SUMMON_COUNT = 2;
const DEFAULT_SUMMON_OFFSET_X = 320;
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

function countAliveSummonedMinions(self: UnitRuntimeState, ctx: RuleContext): number {
  const total = self.customCounters.summonedMinionCount ?? 0;
  let alive = 0;
  for (let i = 0; i < total; i += 1) {
    const minionEntityId = self.customCounters[`summonedMinion_${i}`];
    if (minionEntityId === undefined) continue;
    const minion = ctx.getEntity(minionEntityId);
    if (minion && minion.lifecycle === 'ALIVE') alive += 1;
  }
  return alive;
}

/**
 * D01 老实泥头车：首次受到致死伤害时把血量锁在 1，施加 HP_LOCKED（40 ticks = 2 秒）
 * 并在自身附近召唤 2 只 D01_MINION；2 秒内存活小怪被清光则提前移除 HP_LOCKED。
 */
export const D01_HONEST_TRUCK_BEHAVIOR: UnitBehavior = {
  unitId: 'D01',
  onDamageIntercept(self, event, ctx) {
    if (event.cancelled || event.convertedToHeal) return;
    if (event.flags.has('REDLINE')) return; // 即死红线绕过一切锁血
    if (event.targetEntityId !== self.entityId) return;
    if (event.amount <= 0) return;
    if (self.lifecycle !== 'ALIVE') return;
    if (self.hp <= 0) return;
    if (self.hp - event.amount > 0) return; // 非致死伤害不触发锁血

    // 锁血生效期间（HP_LOCKED）持续把血量钳制在 1
    if (ctx.hasStatus(self, 'HP_LOCKED')) {
      event.amount = Math.max(0, self.hp - 1);
      return;
    }
    if (self.customCounters.hpLockTriggered === 1) return; // 每条命只触发一次

    // 首次致死：钳制伤害使 hp 保持为 1，并标记锁血已触发
    event.amount = Math.max(0, self.hp - 1);
    self.customCounters.hpLockTriggered = 1;

    const lockTicks = readParam(ctx, self.unitId, 'hpLockTicks', DEFAULT_HP_LOCK_TICKS);
    ctx.applyStatus(self.entityId, {
      type: 'HP_LOCKED',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + lockTicks,
      value: 1,
      stacks: 1,
    });

    // 在自身附近召唤 2 只泥头小车仔，并用 customCounters 记录实体 ID 供 onTick 检查
    const summonCount = readParam(ctx, self.unitId, 'summonCount', DEFAULT_SUMMON_COUNT);
    const offsetX = readParam(ctx, self.unitId, 'summonOffsetX', DEFAULT_SUMMON_OFFSET_X);
    const spawnPos = {
      x: clampInt(self.pos.x + offsetX, 0, LOGICAL_WIDTH),
      y: clampInt(self.pos.y, 0, LOGICAL_HEIGHT),
    };
    const summoned = ctx.spawnUnit({
      unitId: MINION_UNIT_ID,
      faction: self.faction,
      pos: spawnPos,
      count: summonCount,
    });
    self.customCounters.summonedMinionCount = summoned.length;
    for (let i = 0; i < summoned.length; i += 1) {
      self.customCounters[`summonedMinion_${i}`] = summoned[i].entityId;
    }
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;
    if (self.customCounters.hpLockTriggered !== 1) return;
    if (!ctx.hasStatus(self, 'HP_LOCKED')) return;
    const totalSummoned = self.customCounters.summonedMinionCount ?? 0;
    if (totalSummoned <= 0) return;
    // 2 秒锁血窗口内若存活的小怪被清光，提前破除 HP_LOCKED
    if (countAliveSummonedMinions(self, ctx) === 0) {
      ctx.removeStatus(self.entityId, 'HP_LOCKED');
    }
  },
};
