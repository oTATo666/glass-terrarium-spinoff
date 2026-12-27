import type { Faction, RuleContext, UnitBehavior, UnitRuntimeState, Vec2Int } from '@/types';

const DEFAULT_REVIVE_DELAY_TICKS = 100; // 5s
const DEFAULT_REVIVE_TARGET_COUNT = 3;
const DEFAULT_SAVE_POINT_HP = 600;
const DEFAULT_SAVE_POINT_RADIUS = 900;

export interface SavePointHook {
  reviveDeadAllies(
    faction: Faction,
    pos: Vec2Int,
    maxCount: number,
    ctx: RuleContext,
  ): number;
}

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isReadOnlyBlocked(entity: UnitRuntimeState, ctx: RuleContext): boolean {
  if (ctx.hasStatus(entity, 'READ_ONLY')) return true;
  return ctx.getZonesAt(entity.pos, 'READ_ONLY').length > 0;
}

/**
 * B06 存档点寄生物：
 * 本体死亡后（非 ERASED / 非 READ_ONLY）在原地留下可被集火打爆的地上存档点 STRUCTURE；
 * 5 秒后若存档点仍存活且未处于只读区，则从墓地拉回最多 3 名非 ERASED 阵亡友军（70% 血量）。
 */
export function createSavePointParasiteBehavior(hook: SavePointHook): UnitBehavior {
  return {
    unitId: 'B06',
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      if (self.customCounters.isSavePoint !== 1) return;

      const triggerTick = self.customCounters.triggerTick ?? -1;
      if (triggerTick <= 0 || ctx.tick < triggerTick) return;

      if (self.customCounters.triggered === 1) return;
      self.customCounters.triggered = 1;

      if (!isReadOnlyBlocked(self, ctx)) {
        const maxCount = Math.max(
          1,
          readParam(ctx, self.unitId, 'reviveTargetCount', DEFAULT_REVIVE_TARGET_COUNT),
        );
        const revived = hook.reviveDeadAllies(self.faction, self.pos, maxCount, ctx);
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: revived > 0 ? `存档点拉回 ${revived} 名友军！` : '存档点空转消散',
          durationTicks: 28,
        });
      } else {
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: '只读区阻断存档点！',
          durationTicks: 26,
        });
      }

      self.hp = 0;
      self.lifecycle = 'DEAD';
    },
    onAfterDeath(self, _killer, ctx) {
      if (self.lifecycle === 'ERASED') return;
      if (self.customCounters.isSavePoint === 1) return;
      if (isReadOnlyBlocked(self, ctx)) return;

      const delayTicks = Math.max(
        1,
        readParam(ctx, self.unitId, 'reviveDelayTicks', DEFAULT_REVIVE_DELAY_TICKS),
      );
      const savePointHp = Math.max(
        100,
        readParam(ctx, self.unitId, 'savePointHp', DEFAULT_SAVE_POINT_HP),
      );

      ctx.spawnZone({
        type: 'SAVE_POINT',
        ownerEntityId: self.entityId,
        faction: self.faction,
        center: { x: self.pos.x, y: self.pos.y },
        radius: DEFAULT_SAVE_POINT_RADIUS,
        expiresTick: ctx.tick + delayTicks,
        value: 1,
      });

      const created = ctx.spawnUnit({
        unitId: 'B06',
        faction: self.faction,
        pos: { x: self.pos.x, y: self.pos.y },
        count: 1,
        tierOverride: 'STRUCTURE',
      });
      for (const node of created) {
        node.customCounters.isSavePoint = 1;
        node.customCounters.triggerTick = ctx.tick + delayTicks;
        node.customCounters.triggered = 0;
        node.maxHp = savePointHp;
        node.hp = savePointHp;
        node.attack = 0;
        node.moveSpeed = 0;
        node.powerScore = 80;
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: node.pos.x, y: node.pos.y },
          entityId: node.entityId,
          text: '留下临时存档点（5s）',
          durationTicks: 30,
        });
      }
    },
  };
}
