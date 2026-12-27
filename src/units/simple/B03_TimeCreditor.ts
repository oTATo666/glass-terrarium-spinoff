import type { RuleContext, UnitBehavior } from '@/types';

const DEFAULT_DEBT_VALUE_BPS = 15000;
const DEFAULT_DEBT_DURATION_TICKS = 120;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

/**
 * B03 时间债主：每次普攻前给目标挂上 150% 因果债账单（value = 15000，持续 120 ticks），
 * 随后返回 true 允许常规普攻照常结算；目标复活/读档时由核心按账单倍率追讨生前伤害。
 */
export const B03_TIME_CREDITOR_BEHAVIOR: UnitBehavior = {
  unitId: 'B03',
  onBeforeAttack(self, target, ctx) {
    if (target.lifecycle !== 'ALIVE') return true;
    const debtValueBps = readParam(ctx, self.unitId, 'debtValueBps', DEFAULT_DEBT_VALUE_BPS);
    const debtDurationTicks = readParam(
      ctx,
      self.unitId,
      'debtDurationTicks',
      DEFAULT_DEBT_DURATION_TICKS,
    );
    ctx.applyStatus(target.entityId, {
      type: 'CAUSAL_DEBT',
      sourceEntityId: self.entityId,
      expiresTick: ctx.tick + debtDurationTicks,
      value: debtValueBps,
      stacks: 1,
    });
    return true;
  },
};
