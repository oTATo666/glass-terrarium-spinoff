import type { StatusEffectType, UnitBehavior } from '@/types';

const STRIPPED_POSITIVE_STATUSES: readonly StatusEffectType[] = [
  'INVINCIBLE',
  'HP_LOCKED',
  'BUFF_HASTE',
  'DISGUISED',
];
const REVIVE_LOCK_FLOOR = 99;

/**
 * D06 概念重锤手：蓄力重锤命中瞬间清空目标全部正面状态与护盾，
 * 并把 reviveCount 永久抬到至少 99（彻底剥夺复活资格），随后派发 DIRECT + TRUE_DAMAGE 直伤并阻断常规普攻。
 */
export const D06_CONCEPT_HAMMER_BEHAVIOR: UnitBehavior = {
  unitId: 'D06',
  onBeforeAttack(self, target, ctx) {
    if (self.lifecycle !== 'ALIVE' || target.lifecycle !== 'ALIVE') return false;

    for (const statusType of STRIPPED_POSITIVE_STATUSES) {
      if (ctx.hasStatus(target, statusType)) {
        ctx.removeStatus(target.entityId, statusType);
      }
    }
    target.shield = 0;
    target.reviveCount = Math.max(target.reviveCount, REVIVE_LOCK_FLOOR);

    if (self.attack > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, self.attack, ['DIRECT', 'TRUE_DAMAGE'], 0);
    }
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: target.pos.x, y: target.pos.y },
      entityId: target.entityId,
      text: '【概念重锤！复活资格粉碎！】',
      durationTicks: 30,
    });
    return false;
  },
};
