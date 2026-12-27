import type { SystemId, SystemSlotEvaluation } from '@/types';
import { BPS_BASE } from '@/types';
import { SYSTEM_CONFIG_MAP } from '@/data';

const DEFAULT_CONFLICT_WEAKEN_BPS = 5000;

/**
 * 评估指定阵营已装备残缺系统的对称冲突与 Boss 免疫削弱状态（纯函数、全整数）。
 * - 若系统处于 immuneSystemIds（如废案母巢 P2 免疫），effectivenessBps = 0、disabledByBoss = true；
 * - 若与同时携带的任意其他系统存在 conflictsWith 关系（如 S01↔S04、S05↔S08），按 conflictWeakenBps（默认 5000）衰减；
 * - 否则 effectivenessBps = 10000（满效）。
 */
export function evaluateSystemSlots(
  ownedSystemIds: readonly SystemId[],
  immuneSystemIds: readonly SystemId[] = [],
): SystemSlotEvaluation[] {
  const ownedSet = new Set<SystemId>(ownedSystemIds);
  const immuneSet = new Set<SystemId>(immuneSystemIds);
  const evaluations: SystemSlotEvaluation[] = [];

  for (const systemId of ownedSystemIds) {
    const config = SYSTEM_CONFIG_MAP.get(systemId);
    const disabledByBoss = immuneSet.has(systemId);
    const conflictedSet = new Set<SystemId>();

    if (config) {
      for (const otherId of config.conflictsWith) {
        if (otherId !== systemId && ownedSet.has(otherId)) {
          conflictedSet.add(otherId);
        }
      }
    }
    // 兜底检查反向对称声明（保证单边声明也能被正确识别）
    for (const otherId of ownedSystemIds) {
      if (otherId === systemId) continue;
      const otherConfig = SYSTEM_CONFIG_MAP.get(otherId);
      if (otherConfig?.conflictsWith.includes(systemId)) {
        conflictedSet.add(otherId);
      }
    }

    const conflictedWith = Array.from(conflictedSet);
    let effectivenessBps = BPS_BASE;
    if (disabledByBoss) {
      effectivenessBps = 0;
    } else if (conflictedWith.length > 0) {
      const configuredWeaken = config?.params.conflictWeakenBps;
      effectivenessBps =
        typeof configuredWeaken === 'number' && Number.isFinite(configuredWeaken)
          ? Math.max(0, Math.min(BPS_BASE, Math.floor(configuredWeaken)))
          : DEFAULT_CONFLICT_WEAKEN_BPS;
    }

    evaluations.push({
      systemId,
      effectivenessBps,
      conflictedWith,
      disabledByBoss,
    });
  }

  return evaluations;
}

/**
 * 统计指定阵营当前有效（未被 Boss 免疫且 effectivenessBps > 0）的残缺系统数量。
 */
export function getActiveSystemCount(
  ownedSystemIds: readonly SystemId[],
  immuneSystemIds: readonly SystemId[] = [],
): number {
  const evals = evaluateSystemSlots(ownedSystemIds, immuneSystemIds);
  let active = 0;
  for (const item of evals) {
    if (!item.disabledByBoss && item.effectivenessBps > 0) {
      active += 1;
    }
  }
  return active;
}
