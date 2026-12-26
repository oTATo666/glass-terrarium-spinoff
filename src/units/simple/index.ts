import type { UnitBehavior, UnitId } from '@/types';
import { A01_TRAFFIC_HUNTER_BEHAVIOR } from './A01_TrafficHunter';
import { A02_MIRROR_WALKER_BEHAVIOR } from './A02_MirrorWalker';
import { B01_REVIVE_GRUNT_BEHAVIOR } from './B01_ReviveGrunt';
import { C02_WET_GHOST_BEHAVIOR } from './C02_WetGhost';
import { D01_HONEST_TRUCK_BEHAVIOR } from './D01_HonestTruck';
import { D02_GATE_CAMPER_BEHAVIOR } from './D02_GateCamper';

export { A01_TRAFFIC_HUNTER_BEHAVIOR } from './A01_TrafficHunter';
export { A02_MIRROR_WALKER_BEHAVIOR } from './A02_MirrorWalker';
export { B01_REVIVE_GRUNT_BEHAVIOR } from './B01_ReviveGrunt';
export { C02_WET_GHOST_BEHAVIOR } from './C02_WetGhost';
export { D01_HONEST_TRUCK_BEHAVIOR } from './D01_HonestTruck';
export { D02_GATE_CAMPER_BEHAVIOR } from './D02_GateCamper';

/** 首批 6 个简单机制兵种行为（按兵种 ID 固定顺序） */
export const SIMPLE_UNIT_BEHAVIORS: readonly UnitBehavior[] = [
  A01_TRAFFIC_HUNTER_BEHAVIOR,
  A02_MIRROR_WALKER_BEHAVIOR,
  B01_REVIVE_GRUNT_BEHAVIOR,
  C02_WET_GHOST_BEHAVIOR,
  D01_HONEST_TRUCK_BEHAVIOR,
  D02_GATE_CAMPER_BEHAVIOR,
];

/** 兵种 ID → 行为实现只读索引表 */
export const SIMPLE_UNIT_BEHAVIOR_MAP: ReadonlyMap<UnitId, UnitBehavior> = new Map<
  UnitId,
  UnitBehavior
>(SIMPLE_UNIT_BEHAVIORS.map((behavior): [UnitId, UnitBehavior] => [behavior.unitId, behavior]));
