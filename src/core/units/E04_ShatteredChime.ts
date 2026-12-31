import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_CHIME_THRESHOLD = 5;
const DEFAULT_ERASE_RATIO_BPS = 5000;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isSilenced(entity: UnitRuntimeState, ctx: RuleContext): boolean {
  if (ctx.hasStatus(entity, 'SILENCED')) return true;
  return ctx.getZonesAt(entity.pos, 'SILENCE').length > 0;
}

/**
 * E04 碎裂的风铃：监听暴击与概念大反制横幅充能（由 RulePipeline / BattleEngine 回调）。
 */
export const E04_SHATTERED_CHIME_BEHAVIOR: UnitBehavior = {
  unitId: 'E04',
};

/**
 * 向场上所有存活且未被消音的 E04 碎裂的风铃发送 1 次响铃充能；
 * 充能满 5 次时清零计数，并按 entityId 升序确定性抹除存活数最多一方（平局取敌方）一半非 Boss 单位。
 */
export function notifyShatteredChimes(ctx: RuleContext): number {
  let triggeredCount = 0;

  for (const chime of ctx.getAliveEntities()) {
    if (chime.unitId !== 'E04') continue;
    if (isSilenced(chime, ctx)) continue;

    const threshold = Math.max(
      1,
      readParam(ctx, chime.unitId, 'chimeThreshold', DEFAULT_CHIME_THRESHOLD),
    );
    const eraseRatioBps = readParam(ctx, chime.unitId, 'eraseRatioBps', DEFAULT_ERASE_RATIO_BPS);

    const nextCount = (chime.customCounters.chimeCount ?? 0) + 1;
    chime.customCounters.chimeCount = nextCount;
    if (nextCount < threshold) continue;

    chime.customCounters.chimeCount = 0;
    const playerUnits = ctx
      .getAliveEntities('PLAYER')
      .filter((e) => e.tier !== 'BOSS' && e.tier !== 'STRUCTURE' && e.tier !== 'AVATAR')
      .slice()
      .sort((a, b) => a.entityId - b.entityId);
    const enemyUnits = ctx
      .getAliveEntities()
      .filter(
        (e) =>
          (e.faction === 'ENEMY' || e.faction === 'BOSS') &&
          e.tier !== 'BOSS' &&
          e.tier !== 'STRUCTURE' &&
          e.tier !== 'AVATAR',
      )
      .slice()
      .sort((a, b) => a.entityId - b.entityId);

    const targetList =
      playerUnits.length > enemyUnits.length ? playerUnits : enemyUnits;
    const eraseCount =
      targetList.length === 0
        ? 0
        : Math.max(1, Math.floor((targetList.length * eraseRatioBps) / BPS_BASE));

    let erased = 0;
    for (let i = 0; i < eraseCount && i < targetList.length; i += 1) {
      if (ctx.eraseEntity(targetList[i].entityId, '碎裂风铃五响')) {
        erased += 1;
      }
    }
    triggeredCount += 1;

    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: chime.pos.x, y: chime.pos.y },
      entityId: chime.entityId,
      text: `【风铃五响！抹除 ${erased} 名单位！】`,
      durationTicks: 38,
    });
  }

  return triggeredCount;
}
