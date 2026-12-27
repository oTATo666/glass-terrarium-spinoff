import type { RuleContext, UnitBehavior } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';

const DEFAULT_SPLIT_CHANCE_BPS = 5000;
const SPLIT_OFFSET = 220;
const PSEUDO_GOD_BACKLASH_DAMAGE = 1200;

export interface SchrodingerGooseHook {
  /** 检查当前是否存在激活「必成加护」的伪神 Boss，并返回其 entityId */
  getGuaranteedProcBossEntityId(): number | null;
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function triggerPseudoGodBacklash(
  selfFaction: string,
  bossEntityId: number,
  ctx: RuleContext,
): void {
  const bossEntity = ctx.getEntity(bossEntityId);
  if (!bossEntity || bossEntity.lifecycle !== 'ALIVE') return;
  if (selfFaction === bossEntity.faction) return;
  ctx.dispatchDamage(
    null,
    bossEntity.entityId,
    PSEUDO_GOD_BACKLASH_DAMAGE,
    ['TRUE_DAMAGE', 'SELF_DESTRUCT'],
    1,
  );
  ctx.emitVisualCue({
    type: 'COUNTER_BANNER',
    pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
    entityId: bossEntity.entityId,
    text: '【必成反噬！薛定谔暴毙穿透 Lv.9999 位阶压制！】',
    durationTicks: 46,
  });
}

/**
 * 创建带「Lv.9999 伪神 · 必成加护」破局联动的 C03 薛定谔的鹅行为。
 * 常规战斗：每次受击 50% 免疫伤害并分裂 1 只新鹅，50% 当场暴毙。
 * 伪神战：在 guaranteedProcActive 必成加护下，受击或攻击伪神 100% 触发必成暴毙反噬，
 * 以 TRUE_DAMAGE + SELF_DESTRUCT 穿透位阶压制伤害上限。
 */
export function createSchrodingerGooseBehavior(hook?: SchrodingerGooseHook): UnitBehavior {
  return {
    unitId: 'C03',
    onBeforeAttack(self, target, ctx) {
      if (self.lifecycle !== 'ALIVE' || target.lifecycle !== 'ALIVE') return true;
      const bossEntityId = hook?.getGuaranteedProcBossEntityId() ?? null;
      if (bossEntityId !== null && target.entityId === bossEntityId && self.faction === 'PLAYER') {
        triggerPseudoGodBacklash(self.faction, bossEntityId, ctx);
        ctx.dispatchDamage(null, self.entityId, self.hp + self.shield + 1, ['SELF_DESTRUCT'], 1);
        return false;
      }
      return true;
    },
    onDamageIntercept(self, event, ctx) {
      if (event.cancelled || event.convertedToHeal) return;
      if (event.flags.has('REDLINE')) return;
      if (event.flags.has('SELF_DESTRUCT')) return;
      if (event.targetEntityId !== self.entityId) return;
      if (self.lifecycle !== 'ALIVE') return;
      if (event.amount <= 0) return;

      const bossEntityId = hook?.getGuaranteedProcBossEntityId() ?? null;
      if (bossEntityId !== null && self.faction === 'PLAYER') {
        event.amount = self.hp + self.shield + 1;
        event.flags.add('SELF_DESTRUCT');
        triggerPseudoGodBacklash(self.faction, bossEntityId, ctx);
        return;
      }

      const splitChanceBps =
        ctx.getUnitConfig(self.unitId)?.params.immuneSplitChanceBps ?? DEFAULT_SPLIT_CHANCE_BPS;

      if (ctx.rng.chanceBps(splitChanceBps)) {
        // 免疫伤害并分裂 1 只新鹅（超限由 EntityPool.mergeOverflowUnits 确定性 10 合 1）
        event.cancelled = true;
        event.cancelReason = 'GOOSE_IMMUNE_SPLIT';
        const dx = ctx.rng.nextInt(-SPLIT_OFFSET, SPLIT_OFFSET);
        const dy = ctx.rng.nextInt(-SPLIT_OFFSET, SPLIT_OFFSET);
        ctx.spawnUnit({
          unitId: 'C03',
          faction: self.faction,
          pos: {
            x: clampInt(self.pos.x + dx, 200, LOGICAL_WIDTH - 200),
            y: clampInt(self.pos.y + dy, 300, LOGICAL_HEIGHT - 300),
          },
          count: 1,
        });
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: '分裂！',
          durationTicks: 14,
        });
      } else {
        // 50% 概率当场暴毙
        event.amount = self.hp + self.shield + 1;
        event.flags.add('SELF_DESTRUCT');
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: '暴毙！',
          durationTicks: 16,
        });
      }
    },
  };
}

/** 兼容 Phase 1 旧导入的无 Hook 默认 C03 薛定谔的鹅行为 */
export const C03_SCHRODINGER_GOOSE_BEHAVIOR: UnitBehavior = createSchrodingerGooseBehavior();
