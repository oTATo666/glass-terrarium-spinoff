import type { UnitBehavior, UnitId } from '@/types';
import { A01_TRAFFIC_HUNTER_BEHAVIOR } from './A01_TrafficHunter';
import { A02_MIRROR_WALKER_BEHAVIOR } from './A02_MirrorWalker';
import { A03_SYSTEM_HOUND_BEHAVIOR } from './A03_SystemHound';
import { A04_SILENCE_ARBITER_BEHAVIOR } from './A04_SilenceArbiter';
import { A06_BORDER_EXECUTIONER_BEHAVIOR } from './A06_BorderExecutioner';
import { B01_REVIVE_GRUNT_BEHAVIOR } from './B01_ReviveGrunt';
import { B02_SAVE_LOAD_SOLDIER_BEHAVIOR } from './B02_SaveLoadSoldier';
import { B03_TIME_CREDITOR_BEHAVIOR } from './B03_TimeCreditor';
import { C02_WET_GHOST_BEHAVIOR } from './C02_WetGhost';
import { C06_SCARECROW_BEHAVIOR } from './C06_Scarecrow';
import { D01_HONEST_TRUCK_BEHAVIOR } from './D01_HonestTruck';
import { D02_GATE_CAMPER_BEHAVIOR } from './D02_GateCamper';
import { D03_MIMIC_GIFT_BOX_BEHAVIOR } from './D03_MimicGiftBox';
import { D04_DIMENSION_SNIPER_BEHAVIOR } from './D04_DimensionSniper';
import { D05_CAUSAL_INVERTER_BEHAVIOR } from './D05_CausalInverter';
import { D06_CONCEPT_HAMMER_BEHAVIOR } from './D06_ConceptHammer';
import { E03_WEST_CLIFF_DOOR_BEHAVIOR } from './E03_WestCliffDoor';
import { E06_CORRUPT_WATCH_BEHAVIOR } from './E06_CorruptWatch';

export { A01_TRAFFIC_HUNTER_BEHAVIOR } from './A01_TrafficHunter';
export { A02_MIRROR_WALKER_BEHAVIOR } from './A02_MirrorWalker';
export { A03_SYSTEM_HOUND_BEHAVIOR } from './A03_SystemHound';
export { A04_SILENCE_ARBITER_BEHAVIOR } from './A04_SilenceArbiter';
export { A06_BORDER_EXECUTIONER_BEHAVIOR } from './A06_BorderExecutioner';
export { B01_REVIVE_GRUNT_BEHAVIOR } from './B01_ReviveGrunt';
export { B02_SAVE_LOAD_SOLDIER_BEHAVIOR } from './B02_SaveLoadSoldier';
export { B03_TIME_CREDITOR_BEHAVIOR } from './B03_TimeCreditor';
export { C02_WET_GHOST_BEHAVIOR } from './C02_WetGhost';
export { C06_SCARECROW_BEHAVIOR } from './C06_Scarecrow';
export { D01_HONEST_TRUCK_BEHAVIOR } from './D01_HonestTruck';
export { D02_GATE_CAMPER_BEHAVIOR } from './D02_GateCamper';
export { D03_MIMIC_GIFT_BOX_BEHAVIOR } from './D03_MimicGiftBox';
export { D04_DIMENSION_SNIPER_BEHAVIOR } from './D04_DimensionSniper';
export { D05_CAUSAL_INVERTER_BEHAVIOR } from './D05_CausalInverter';
export { D06_CONCEPT_HAMMER_BEHAVIOR } from './D06_ConceptHammer';
export { E03_WEST_CLIFF_DOOR_BEHAVIOR } from './E03_WestCliffDoor';
export { E06_CORRUPT_WATCH_BEHAVIOR } from './E06_CorruptWatch';

/** Phase 1 首批 6 个简单机制兵种行为（按兵种 ID 固定顺序） */
export const PHASE1_SIMPLE_UNIT_BEHAVIORS: readonly UnitBehavior[] = [
  A01_TRAFFIC_HUNTER_BEHAVIOR,
  A02_MIRROR_WALKER_BEHAVIOR,
  B01_REVIVE_GRUNT_BEHAVIOR,
  C02_WET_GHOST_BEHAVIOR,
  D01_HONEST_TRUCK_BEHAVIOR,
  D02_GATE_CAMPER_BEHAVIOR,
];

/** Phase 2 新增 12 个简单机制兵种行为（按兵种 ID 固定顺序） */
export const PHASE2_SIMPLE_UNIT_BEHAVIORS: readonly UnitBehavior[] = [
  A03_SYSTEM_HOUND_BEHAVIOR,
  A04_SILENCE_ARBITER_BEHAVIOR,
  A06_BORDER_EXECUTIONER_BEHAVIOR,
  B02_SAVE_LOAD_SOLDIER_BEHAVIOR,
  B03_TIME_CREDITOR_BEHAVIOR,
  C06_SCARECROW_BEHAVIOR,
  D03_MIMIC_GIFT_BOX_BEHAVIOR,
  D04_DIMENSION_SNIPER_BEHAVIOR,
  D05_CAUSAL_INVERTER_BEHAVIOR,
  D06_CONCEPT_HAMMER_BEHAVIOR,
  E03_WEST_CLIFF_DOOR_BEHAVIOR,
  E06_CORRUPT_WATCH_BEHAVIOR,
];

/** 全部 18 个简单机制兵种行为（Phase 1 6 个 + Phase 2 12 个） */
export const SIMPLE_UNIT_BEHAVIORS: readonly UnitBehavior[] = [
  ...PHASE1_SIMPLE_UNIT_BEHAVIORS,
  ...PHASE2_SIMPLE_UNIT_BEHAVIORS,
];

/** 兵种 ID → 行为实现只读索引表（索引全部 18 个简单兵种） */
export const SIMPLE_UNIT_BEHAVIOR_MAP: ReadonlyMap<UnitId, UnitBehavior> = new Map<
  UnitId,
  UnitBehavior
>(SIMPLE_UNIT_BEHAVIORS.map((behavior): [UnitId, UnitBehavior] => [behavior.unitId, behavior]));
