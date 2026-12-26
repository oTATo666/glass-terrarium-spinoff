import type { UnitBehavior } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';

const DEFAULT_SPLIT_CHANCE_BPS = 5000;
const SPLIT_OFFSET = 220;

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * C03 薛定谔的鹅（在 RulePipeline Stage 4 裁决，受 A05 维度保安禁花活领域压制）：
 * 每次受击 50% 免疫伤害并分裂 1 只新鹅，50% 当场暴毙。
 */
export const C03_SCHRODINGER_GOOSE_BEHAVIOR: UnitBehavior = {
  unitId: 'C03',
  onDamageIntercept(self, event, ctx) {
    if (event.cancelled || event.convertedToHeal) return;
    if (event.flags.has('REDLINE')) return;
    if (event.flags.has('SELF_DESTRUCT')) return;
    if (event.targetEntityId !== self.entityId) return;
    if (self.lifecycle !== 'ALIVE') return;
    if (event.amount <= 0) return;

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
