import type { RuleContext, UnitBehavior, UnitRuntimeState } from '@/types';

export interface PossessionGuard {
  isInEnemyAntiGimmickField(entity: UnitRuntimeState): boolean;
  onPossessed(victim: UnitRuntimeState, killer: UnitRuntimeState, ctx: RuleContext): void;
}

const POSSESSED_ATTACK_BPS = 13500;
const POSSESSED_HASTE_VALUE = 18000;
const POSSESSED_HASTE_TICKS = 400;

/**
 * C04 夺舍史莱姆：被谁击杀就直接夺舍策反谁为我方单位，
 * 瞬间回满至 100% 血量并附加狂暴攻速与攻击加成。
 * 严格防死锁权限边界：
 * - BOSS / STRUCTURE / AVATAR 天然免疫夺舍；
 * - 无坐标态目标与处于禁花活领域内的目标免疫夺舍；
 * - 击杀者必须 ALIVE、非 C04（防链式互夺）、单生命 possessedCount < 1。
 */
export function createPossessSlimeBehavior(guard: PossessionGuard): UnitBehavior {
  return {
    unitId: 'C04',
    onAfterDeath(self, killer, ctx) {
      if (self.lifecycle === 'ERASED') return;
      if (!killer) return;
      if (killer.lifecycle !== 'ALIVE') return;
      const sameSide =
        killer.faction === self.faction ||
        (killer.faction === 'ENEMY' && self.faction === 'BOSS') ||
        (killer.faction === 'BOSS' && self.faction === 'ENEMY');
      if (sameSide) return;
      if (killer.unitId === 'C04') return;
      if (killer.tier === 'BOSS' || killer.tier === 'STRUCTURE' || killer.tier === 'AVATAR') {
        return;
      }
      if (killer.possessedCount >= 1) return;
      if (ctx.hasStatus(killer, 'UNCOORDINATED')) return;
      // 仅当 C04 自身身处敌方 A05 禁花活领域时才封禁夺舍，避免己方 A05 误封友军 C04
      if (guard.isInEnemyAntiGimmickField(self)) return;

      killer.faction = self.faction;
      killer.possessedCount += 1;
      killer.targetEntityId = null;
      killer.hp = killer.maxHp;
      killer.attack = Math.floor((killer.attack * POSSESSED_ATTACK_BPS) / 10000);
      ctx.applyStatus(killer.entityId, {
        type: 'BUFF_HASTE',
        sourceEntityId: self.entityId,
        expiresTick: ctx.tick + POSSESSED_HASTE_TICKS,
        value: POSSESSED_HASTE_VALUE,
        stacks: 1,
      });

      const killerName = ctx.getUnitConfig(killer.unitId)?.name ?? killer.unitId;
      guard.onPossessed(self, killer, ctx);
      ctx.emitVisualCue({
        type: 'POSSESSION_SWAP',
        pos: { x: killer.pos.x, y: killer.pos.y },
        entityId: killer.entityId,
        text: '满血夺舍反水！',
        durationTicks: 28,
      });
      ctx.emitVisualCue({
        type: 'COUNTER_BANNER',
        pos: { x: killer.pos.x, y: killer.pos.y },
        entityId: killer.entityId,
        text: `【夺舍成功！${killerName} 满血狂暴反水！】`,
        durationTicks: 44,
      });
    },
  };
}
