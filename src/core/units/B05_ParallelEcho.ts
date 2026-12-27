import type { EntityId, RuleContext, UnitBehavior, Vec2Int } from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';

const DEFAULT_ECHO_EVERY_ATTACKS = 3;
const DEFAULT_ECHO_DELAY_TICKS = 40;
const DEFAULT_ECHO_LIFETIME_TICKS = 100;
const MAX_ALIVE_ECHOES_PER_OWNER = 3;

export interface ParallelEchoHook {
  getHistoricalPos(entityId: EntityId, targetTick: number): Vec2Int | null;
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

/**
 * B05 平行宇宙投影：
 * 非残影本体每普攻 3 次，在 2 秒前（40 ticks）历史坐标拉出 1 个平行残影协同攻击；
 * 每个本体最多同时存在 3 个存活残影（防内存/实体爆炸），残影到期自动消散。
 */
export function createParallelEchoBehavior(hook: ParallelEchoHook): UnitBehavior {
  return {
    unitId: 'B05',
    onTick(self, ctx) {
      if (self.lifecycle !== 'ALIVE') return;
      if (self.customCounters.isEcho !== 1) return;
      const expireTick = self.customCounters.echoExpireTick ?? -1;
      if (expireTick > 0 && ctx.tick >= expireTick) {
        self.hp = 0;
        self.lifecycle = 'DEAD';
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: '残影消散',
          durationTicks: 14,
        });
      }
    },
    onBeforeAttack(self, _target, ctx) {
      if (self.lifecycle !== 'ALIVE') return true;
      if (self.customCounters.isEcho === 1) return true;

      const every = Math.max(1, readParam(ctx, self.unitId, 'echoEveryAttacks', DEFAULT_ECHO_EVERY_ATTACKS));
      const delayTicks = Math.max(1, readParam(ctx, self.unitId, 'echoDelayTicks', DEFAULT_ECHO_DELAY_TICKS));

      const count = (self.customCounters.attackCount ?? 0) + 1;
      self.customCounters.attackCount = count;
      if (count % every !== 0) return true;

      const aliveEchoes = ctx
        .getAliveEntities(self.faction)
        .filter(
          (entity) =>
            entity.unitId === 'B05' &&
            entity.customCounters.isEcho === 1 &&
            entity.customCounters.echoOwnerId === self.entityId,
        );
      if (aliveEchoes.length >= MAX_ALIVE_ECHOES_PER_OWNER) return true;

      const historyPos = hook.getHistoricalPos(self.entityId, Math.max(0, ctx.tick - delayTicks));
      const fallbackOffsetY = self.faction === 'PLAYER' ? 280 : -280;
      const spawnPos: Vec2Int = historyPos
        ? {
            x: clampInt(historyPos.x, 360, LOGICAL_WIDTH - 360),
            y: clampInt(historyPos.y, 2400, LOGICAL_HEIGHT - 2000),
          }
        : {
            x: clampInt(self.pos.x, 360, LOGICAL_WIDTH - 360),
            y: clampInt(self.pos.y + fallbackOffsetY, 2400, LOGICAL_HEIGHT - 2000),
          };

      const spawned = ctx.spawnUnit({
        unitId: 'B05',
        faction: self.faction,
        pos: spawnPos,
        count: 1,
        tierOverride: 'MINION',
      });
      for (const echo of spawned) {
        echo.customCounters.isEcho = 1;
        echo.customCounters.echoOwnerId = self.entityId;
        echo.customCounters.echoExpireTick = ctx.tick + DEFAULT_ECHO_LIFETIME_TICKS;
        echo.maxHp = Math.max(1, Math.floor((self.maxHp * 45) / 100));
        echo.hp = echo.maxHp;
        echo.attack = Math.max(1, Math.floor((self.attack * 70) / 100));
        echo.powerScore = Math.max(1, Math.floor((self.powerScore * 45) / 100));
        ctx.emitVisualCue({
          type: 'REWIND_RIPPLE',
          pos: { x: echo.pos.x, y: echo.pos.y },
          entityId: echo.entityId,
          text: '平行残影降临！',
          durationTicks: 20,
        });
      }
      return true;
    },
  };
}
