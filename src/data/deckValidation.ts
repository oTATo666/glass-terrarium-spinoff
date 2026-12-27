import type { UnitConfig, UnitId } from '@/types';
import { MAX_DECK_SIZE, MIN_DECK_SIZE } from '@/types';

/** 卡组校验结果（供备战界面与核心开局校验共用） */
export interface DeckValidationResult {
  readonly valid: boolean;
  readonly reason: string | null;
  readonly count: number;
}

/**
 * 校验出战卡组（纯函数，无副作用）：
 * 1. 数量必须落在 [MIN_DECK_SIZE, MAX_DECK_SIZE] 即 4 ~ 6 张；
 * 2. 不允许重复兵种；
 * 3. 每个兵种必须存在于配置表且 draftWeight > 0（排除 D01_MINION 等衍生物）；
 * 4. 每个兵种必须位于已解锁列表 unlockedUnitIds 中。
 */
export function validateDeck(
  selectedUnitIds: readonly UnitId[],
  unlockedUnitIds: readonly UnitId[],
  unitMap: ReadonlyMap<UnitId, UnitConfig>,
): DeckValidationResult {
  const count = selectedUnitIds.length;
  if (count < MIN_DECK_SIZE || count > MAX_DECK_SIZE) {
    return {
      valid: false,
      reason: `出战卡组需为 ${MIN_DECK_SIZE}~${MAX_DECK_SIZE} 张（当前 ${count} 张）。`,
      count,
    };
  }

  const seen = new Set<UnitId>();
  for (const unitId of selectedUnitIds) {
    if (seen.has(unitId)) {
      return {
        valid: false,
        reason: `卡组存在重复兵种「${unitId}」，每个兵种最多携带 1 张。`,
        count,
      };
    }
    seen.add(unitId);
  }

  for (const unitId of selectedUnitIds) {
    const config = unitMap.get(unitId);
    if (!config || config.draftWeight <= 0) {
      return {
        valid: false,
        reason: `兵种「${unitId}」不可编入卡组（不存在或为不可收集衍生物）。`,
        count,
      };
    }
  }

  const unlocked = new Set<UnitId>(unlockedUnitIds);
  for (const unitId of selectedUnitIds) {
    if (!unlocked.has(unitId)) {
      return {
        valid: false,
        reason: `兵种「${unitId}」尚未解锁，无法编入卡组。`,
        count,
      };
    }
  }

  return { valid: true, reason: null, count };
}
