import type { UnitBehavior, UnitId } from '@/types';
import { SIMPLE_UNIT_BEHAVIORS } from '@/units/simple';
import { A05_DIMENSION_GUARD_BEHAVIOR } from './A05_DimensionGuard';
import { createTimeCatBehavior, type TimeCatRewindHook } from './B04_TimeCat';
import { createParallelEchoBehavior, type ParallelEchoHook } from './B05_ParallelEcho';
import { createSavePointParasiteBehavior, type SavePointHook } from './B06_SavePointParasite';
import { createMimicHumanBehavior, type MimicHumanHook } from './C01_MimicHuman';
import {
  createSchrodingerGooseBehavior,
  type SchrodingerGooseHook,
} from './C03_SchrodingerGoose';
import { createPossessSlimeBehavior, type PossessionGuard } from './C04_PossessSlime';
import { C05_TWISTED_NURSE_BEHAVIOR } from './C05_TwistedNurse';
import { createRunawayInkBlobBehavior, type InkBlobHook } from './E01_RunawayInkBlob';
import { createOverloadRadarBehavior, type OverloadRadarHook } from './E02_OverloadRadar';
import { E04_SHATTERED_CHIME_BEHAVIOR } from './E04_ShatteredChime';
import { E05_PRISM_PROJECTION_BEHAVIOR } from './E05_PrismProjection';

export { triggerTwistedNurseConversion } from './C05_TwistedNurse';
export { notifyShatteredChimes } from './E04_ShatteredChime';

export interface CoreBehaviorHooks {
  readonly timeCat: TimeCatRewindHook;
  readonly possession: PossessionGuard;
  readonly radar: OverloadRadarHook;
  readonly goose?: SchrodingerGooseHook;
  readonly parallelEcho?: ParallelEchoHook;
  readonly savePoint?: SavePointHook;
  readonly mimicHuman?: MimicHumanHook;
  readonly inkBlob?: InkBlobHook;
}

/**
 * 合并 DeepSeek 的 18 个简单兵种与 Antigravity 的 12 个核心高难兵种，构成全量 30 兵种完整行为注册表。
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
    createParallelEchoBehavior(
      hooks.parallelEcho ?? { getHistoricalPos: () => null },
    ),
    createSavePointParasiteBehavior(
      hooks.savePoint ?? { reviveDeadAllies: () => 0 },
    ),
    createMimicHumanBehavior(
      hooks.mimicHuman ?? { isInEnemyAntiGimmickField: () => false },
    ),
    createSchrodingerGooseBehavior(hooks.goose),
    createPossessSlimeBehavior(hooks.possession),
    C05_TWISTED_NURSE_BEHAVIOR,
    createRunawayInkBlobBehavior(
      hooks.inkBlob ?? { onInkPaintArea: () => undefined },
    ),
    createOverloadRadarBehavior(hooks.radar),
    E04_SHATTERED_CHIME_BEHAVIOR,
    E05_PRISM_PROJECTION_BEHAVIOR,
  ];
  for (const behavior of coreBehaviors) {
    map.set(behavior.unitId, behavior);
  }
  return map;
}
