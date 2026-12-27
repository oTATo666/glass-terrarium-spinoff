import type { PlayableFaction, RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_BONUS_PER_STACK_BPS = 2500;
const DEFAULT_MAX_BONUS_STACKS = 8;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function resolveEnemyFaction(faction: UnitRuntimeState['faction']): PlayableFaction {
  return faction === 'ENEMY' ? 'PLAYER' : 'ENEMY';
}

function countActiveStatuses(target: UnitRuntimeState, ctx: RuleContext): number {
  let count = 0;
  for (const status of target.statuses) {
    if (status.expiresTick < 0 || status.expiresTick > ctx.tick) count += 1;
  }
  return count;
}

/**
 * A03 系统猎犬：每有 1 个敌方激活的残缺系统、目标每挂 1 层状态，
 * 撕咬倍率叠加 params.bonusPerStackBps（默认 2500 基点），派发 DIRECT + CRITICAL 直伤并阻断常规普攻。
 */
export const A03_SYSTEM_HOUND_BEHAVIOR: UnitBehavior = {
  unitId: 'A03',
  onBeforeAttack(self, target, ctx) {
    if (self.lifecycle !== 'ALIVE' || target.lifecycle !== 'ALIVE') return false;

    const enemyFaction = resolveEnemyFaction(self.faction);
    const activeSystemCount = ctx.getActiveSystemCount?.(enemyFaction) ?? 0;
    const statusCount = countActiveStatuses(target, ctx);
    const bonusPerStackBps = readParam(
      ctx,
      self.unitId,
      'bonusPerStackBps',
      DEFAULT_BONUS_PER_STACK_BPS,
    );
    const maxStacks = Math.max(0, readParam(ctx, self.unitId, 'maxBonusStacks', DEFAULT_MAX_BONUS_STACKS));
    const stacks = Math.min(maxStacks, Math.max(0, activeSystemCount) + statusCount);
    const multiplierBps = BPS_BASE + stacks * bonusPerStackBps;
    const amount = Math.floor((self.attack * multiplierBps) / BPS_BASE);

    if (amount > 0) {
      ctx.dispatchDamage(self.entityId, target.entityId, amount, ['DIRECT', 'CRITICAL'], 0);
      ctx.emitVisualCue({
        type: 'TEXT_POP',
        pos: { x: target.pos.x, y: target.pos.y },
        entityId: target.entityId,
        text: `系统猎犬撕咬 ×${stacks}层`,
        durationTicks: 20,
      });
    }
    return false;
  },
};
