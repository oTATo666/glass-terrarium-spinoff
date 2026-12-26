import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { TICK_RATE } from '@/types';

const DEFAULT_REVIVE_TICKS = 3 * TICK_RATE;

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
 * B01 复活甲杂兵：首次死亡进入 3 秒（60 ticks）复活读条并阻止死亡；
 * 读条完成且未被外部打断（未进入 DEAD/ERASED、未落入只读区/只读状态）则满血起立。
 */
export const B01_REVIVE_GRUNT_BEHAVIOR: UnitBehavior = {
  unitId: 'B01',
  onBeforeDeath(self, _killer, ctx) {
    if (self.lifecycle === 'ERASED') return false;
    if (self.reviveCount !== 0) return false;
    if (isReadOnlyBlocked(self, ctx)) return false;

    const reviveTicks = readParam(ctx, self.unitId, 'reviveTicks', DEFAULT_REVIVE_TICKS);
    self.lifecycle = 'REVIVING';
    self.reviveCount = 1;
    self.reviveCompleteTick = ctx.tick + reviveTicks;
    return true;
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'REVIVING') return;
    if (self.reviveCompleteTick === null) return;
    if (ctx.tick < self.reviveCompleteTick) return;

    if (isReadOnlyBlocked(self, ctx)) {
      // 读条完成瞬间仍处于只读区/只读状态：复活被打断，判定死亡
      self.reviveCompleteTick = null;
      self.lifecycle = 'DEAD';
      return;
    }

    self.reviveCompleteTick = null;
    self.lifecycle = 'ALIVE';
    self.hp = self.maxHp;
  },
};
