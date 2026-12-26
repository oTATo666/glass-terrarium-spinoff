import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';

const DEFAULT_SCAN_BPS_PER_TICK = 250; // 40 ticks = 2s 破除无坐标态

export interface OverloadRadarHook {
  scanUncoordinatedBosses(source: UnitRuntimeState, progressBps: number, ctx: RuleContext): void;
}

/**
 * E02 调频过载雷达：持续照射破除高维 Boss「无坐标态」；
 * PvP 中对手点击刷新/加速触发全队回血加攻速（由 BattleEngine 响应 PlayerCommand）。
 */
export function createOverloadRadarBehavior(hook: OverloadRadarHook): UnitBehavior {
  return {
    unitId: 'E02',
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      const stepBps =
        ctx.getUnitConfig(self.unitId)?.params.coordinateScanBpsPerTick ??
        DEFAULT_SCAN_BPS_PER_TICK;
      hook.scanUncoordinatedBosses(self, stepBps, ctx);
    },
  };
}
