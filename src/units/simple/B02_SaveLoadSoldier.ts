import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';

const DEFAULT_MAX_REVIVE_COUNT = 3;
const DEFAULT_HASTE_PER_REVIVE_BPS = 800;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isReadOnlyBlocked(self: UnitRuntimeState, ctx: RuleContext): boolean {
  if (ctx.hasStatus(self, 'READ_ONLY')) return true;
  return ctx.getZonesAt(self.pos, 'READ_ONLY').length > 0;
}

/**
 * B02 SL 死士：死亡时原地读档满血复活，最多 3 次（params.maxReviveCount）。
 * 每次复活永久叠加 BUFF_HASTE（不可驱散，expiresTick = -1）；处于 READ_ONLY 状态/区域或已被抹除则无法读档。
 */
export const B02_SAVE_LOAD_SOLDIER_BEHAVIOR: UnitBehavior = {
  unitId: 'B02',
  onBeforeDeath(self, _killer, ctx) {
    if (self.lifecycle === 'ERASED') return false;
    const maxReviveCount = readParam(ctx, self.unitId, 'maxReviveCount', DEFAULT_MAX_REVIVE_COUNT);
    if (self.reviveCount >= maxReviveCount) return false;
    if (isReadOnlyBlocked(self, ctx)) return false;

    self.reviveCount += 1;
    self.reviveCompleteTick = null;
    self.hp = self.maxHp;
    self.lifecycle = 'ALIVE';
    self.vel.x = 0;
    self.vel.y = 0;
    self.isMoving = false;

    const hastePerReviveBps = readParam(
      ctx,
      self.unitId,
      'hastePerReviveBps',
      DEFAULT_HASTE_PER_REVIVE_BPS,
    );
    ctx.applyStatus(self.entityId, {
      type: 'BUFF_HASTE',
      sourceEntityId: self.entityId,
      expiresTick: -1,
      value: hastePerReviveBps * self.reviveCount,
      stacks: self.reviveCount,
    });
    return true;
  },
};
