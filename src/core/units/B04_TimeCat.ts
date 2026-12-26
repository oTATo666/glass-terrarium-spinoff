import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';

const DEFAULT_INTERVAL_TICKS = 80; // 4s
const DEFAULT_REWIND_TICKS = 40; // 2s
const DEFAULT_RADIUS = 1200;

export interface TimeCatRewindHook {
  onRewindPulse(
    source: UnitRuntimeState,
    center: Vec2Int,
    radius: number,
    rewindTicks: number,
    ctx: RuleContext,
  ): void;
}

/**
 * B04 流浪时间猫：不主动攻击；每 4 秒（80 ticks）回拨周围 2 秒（40 ticks）时间，
 * 打断敌人复活读条、还原被夺舍单位阵营。
 */
export function createTimeCatBehavior(hook: TimeCatRewindHook): UnitBehavior {
  return {
    unitId: 'B04',
    selectTarget() {
      return null;
    },
    onBeforeAttack() {
      return false;
    },
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      const cfg = ctx.getUnitConfig(self.unitId);
      const interval = Math.max(1, cfg?.params.rewindIntervalTicks ?? DEFAULT_INTERVAL_TICKS);
      if (ctx.tick <= self.spawnTick || (ctx.tick - self.spawnTick) % interval !== 0) {
        return;
      }
      const rewindTicks = cfg?.params.rewindWindowTicks ?? DEFAULT_REWIND_TICKS;
      const radius = cfg?.params.rewindRadius ?? DEFAULT_RADIUS;
      hook.onRewindPulse(self, self.pos, radius, rewindTicks, ctx);
    },
  };
}
