import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';
import { BPS_BASE } from '@/types';

const DEFAULT_DISGUISE_DURATION_TICKS = 80; // 4s
const DEFAULT_BACKSTAB_BONUS_BPS = 1800;

export interface MimicHumanHook {
  isInEnemyAntiGimmickField(entity: UnitRuntimeState): boolean;
}

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function revealMimic(self: UnitRuntimeState, ctx: RuleContext, reason: string): void {
  if (!ctx.hasStatus(self, 'DISGUISED')) return;
  ctx.removeStatus(self.entityId, 'DISGUISED');
  ctx.emitVisualCue({
    type: 'TEXT_POP',
    pos: { x: self.pos.x, y: self.pos.y },
    entityId: self.entityId,
    text: reason,
    durationTicks: 22,
  });
}

/**
 * C01 伪人：
 * - 开局挂 DISGUISED（80 ticks / 4 秒），常规锁敌跳过伪装态敌军；
 * - 优先潜行贴近敌方后排（RANGED 标签或最深处单位）；
 * - 可被 A05 禁花活领域、AOE / NON_DIRECT / CONCEPT_SNIPE 提前逼出原形；
 * - 现形后首次攻击打出 118%（BPS_BASE + backstabBonusBps）DIRECT + CRITICAL 背刺。
 */
export function createMimicHumanBehavior(hook: MimicHumanHook): UnitBehavior {
  return {
    unitId: 'C01',
    onSpawn(self, ctx) {
      const duration = Math.max(
        1,
        readParam(ctx, self.unitId, 'disguiseDurationTicks', DEFAULT_DISGUISE_DURATION_TICKS),
      );
      self.customCounters.backstabReady = 1;
      ctx.applyStatus(self.entityId, {
        type: 'DISGUISED',
        sourceEntityId: self.entityId,
        expiresTick: ctx.tick + duration,
        value: 1,
        stacks: 1,
      });
    },
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      if (ctx.hasStatus(self, 'DISGUISED') && hook.isInEnemyAntiGimmickField(self)) {
        revealMimic(self, ctx, '维度领域识破伪人！');
      }
    },
    selectTarget(self, candidates, ctx) {
      let bestRanged: UnitRuntimeState | null = null;
      let bestBackline: UnitRuntimeState | null = null;
      for (const candidate of candidates) {
        if (candidate.entityId === self.entityId || candidate.lifecycle !== 'ALIVE') continue;
        const cfg = ctx.getUnitConfig(candidate.unitId);
        const isRanged = cfg?.tags.includes('RANGED') ?? false;
        const deeperThan = (a: UnitRuntimeState, b: UnitRuntimeState): boolean =>
          self.faction === 'PLAYER' ? a.pos.y < b.pos.y : a.pos.y > b.pos.y;

        if (isRanged) {
          if (
            !bestRanged ||
            deeperThan(candidate, bestRanged) ||
            (candidate.pos.y === bestRanged.pos.y && candidate.entityId < bestRanged.entityId)
          ) {
            bestRanged = candidate;
          }
        }
        if (
          !bestBackline ||
          deeperThan(candidate, bestBackline) ||
          (candidate.pos.y === bestBackline.pos.y && candidate.entityId < bestBackline.entityId)
        ) {
          bestBackline = candidate;
        }
      }
      return bestRanged ?? bestBackline;
    },
    onDamageIntercept(self, event, ctx) {
      if (event.targetEntityId !== self.entityId || event.cancelled || event.amount <= 0) return;
      if (!ctx.hasStatus(self, 'DISGUISED')) return;
      if (
        event.flags.has('AOE') ||
        event.flags.has('NON_DIRECT') ||
        event.flags.has('CONCEPT_SNIPE')
      ) {
        revealMimic(self, ctx, '伪人原形暴露！');
      }
    },
    onBeforeAttack(self, target, ctx) {
      if (self.lifecycle !== 'ALIVE' || target.lifecycle !== 'ALIVE') return false;
      // 伪装潜行期内不主动出手暴露
      if (ctx.hasStatus(self, 'DISGUISED')) {
        return false;
      }
      if (self.customCounters.backstabReady === 1) {
        self.customCounters.backstabReady = 0;
        const bonusBps = readParam(ctx, self.unitId, 'backstabBonusBps', DEFAULT_BACKSTAB_BONUS_BPS);
        const amount = Math.floor((self.attack * (BPS_BASE + bonusBps)) / BPS_BASE);
        if (amount > 0) {
          ctx.dispatchDamage(self.entityId, target.entityId, amount, ['DIRECT', 'CRITICAL'], 0);
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: target.pos.x, y: target.pos.y },
            entityId: target.entityId,
            text: '伪人背刺！',
            durationTicks: 22,
          });
        }
        return false;
      }
      return true;
    },
  };
}
