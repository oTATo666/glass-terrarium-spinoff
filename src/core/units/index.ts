import type { UnitBehavior, UnitId } from '@/types';
import { SIMPLE_UNIT_BEHAVIORS } from '@/units/simple';
import { A05_DIMENSION_GUARD_BEHAVIOR } from './A05_DimensionGuard';
import { createTimeCatBehavior, type TimeCatRewindHook } from './B04_TimeCat';
import { C03_SCHRODINGER_GOOSE_BEHAVIOR } from './C03_SchrodingerGoose';
import { createPossessSlimeBehavior, type PossessionGuard } from './C04_PossessSlime';
import { createOverloadRadarBehavior, type OverloadRadarHook } from './E02_OverloadRadar';

export interface CoreBehaviorHooks {
  readonly timeCat: TimeCatRewindHook;
  readonly possession: PossessionGuard;
  readonly radar: OverloadRadarHook;
}

/**
 * 合并 DeepSeek 的 6 个简单兵种与 Antigravity 的 5 个高难兵种，构成 Phase 1 完整行为注册表。
 */
export function createAllUnitBehaviorMap(
  hooks: CoreBehaviorHooks,
): ReadonlyMap<UnitId, UnitBehavior> {
  const map = new Map<UnitId, UnitBehavior>();
  for (const behavior of SIMPLE_UNIT_BEHAVIORS) {
    map.set(behavior.unitId, behavior);
  }
  const coreBehaviors: readonly UnitBehavior[] = [
    A05_DIMENSION_GUARD_BEHAVIOR,
    createTimeCatBehavior(hooks.timeCat),
    C03_SCHRODINGER_GOOSE_BEHAVIOR,
    createPossessSlimeBehavior(hooks.possession),
    createOverloadRadarBehavior(hooks.radar),
  ];
  for (const behavior of coreBehaviors) {
    map.set(behavior.unitId, behavior);
  }
  return map;
}
