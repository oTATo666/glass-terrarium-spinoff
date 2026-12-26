import type { RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';

const DEFAULT_INTERVAL_TICKS = 60; // 3s
const DEFAULT_REWIND_TICKS = 40; // 2s
const DEFAULT_RADIUS = 2600;

export interface TimeCatRewindHook {
  onRewindPulse(
    source: UnitRuntimeState,
    center: Vec2Int,
    radius: number,
    rewindTicks: number,
    ctx: RuleContext,
  ): void;
}

function triggerPulse(
  self: UnitRuntimeState,
  ctx: RuleContext,
  hook: TimeCatRewindHook,
): void {
  const cfg = ctx.getUnitConfig(self.unitId);
  const rewindTicks = cfg?.params.rewindWindowTicks ?? DEFAULT_REWIND_TICKS;
  const radius = cfg?.params.rewindRadius ?? DEFAULT_RADIUS;
  hook.onRewindPulse(self, self.pos, radius, rewindTicks, ctx);
}

/**
 * B04 流浪时间猫：不主动攻击；落地立刻脉冲，此后每 3 秒（60 ticks）回拨大范围 2 秒时间，
 * 直接抹除复活读条（REVIVING）中的敌人、还原被夺舍单位阵营。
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
    onSpawn(self, ctx) {
      triggerPulse(self, ctx, hook);
    },
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      const cfg = ctx.getUnitConfig(self.unitId);
      const interval = Math.max(1, cfg?.params.rewindIntervalTicks ?? DEFAULT_INTERVAL_TICKS);
      if (ctx.tick <= self.spawnTick || (ctx.tick - self.spawnTick) % interval !== 0) {
        return;
      }
      triggerPulse(self, ctx, hook);
    },
  };
}
