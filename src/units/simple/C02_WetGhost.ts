import type {
  RuleContext,
  StatusEffectType,
  UnitBehavior,
  UnitRuntimeState,
  Vec2Int,
  ZoneState,
} from '@/types';

const DEFAULT_PUDDLE_INTERVAL_TICKS = 28;
const DEFAULT_PUDDLE_LIFETIME_TICKS = 120;
const DEFAULT_PUDDLE_RADIUS = 1200;
const DEFAULT_PUDDLE_SLOW_BPS = 3000;
const DEFAULT_PUDDLE_HASTE_BPS = 3000;
const DEFAULT_PUDDLE_STATUS_TICKS = 40;
/** 反制横幅冷却时间（防刷屏） */
const MIRROR_BREAK_BANNER_COOLDOWN_TICKS = 60;
/** 状态剩余不足该 tick 数时刷新，避免每 tick 重复 applyStatus */
const STATUS_REFRESH_THRESHOLD_TICKS = 2;

function readParam(ctx: RuleContext, unitId: string, key: string, fallback: number): number {
  const value = ctx.getUnitConfig(unitId)?.params[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function isInsideZone(pos: Vec2Int, zone: ZoneState): boolean {
  const dx = pos.x - zone.center.x;
  const dy = pos.y - zone.center.y;
  return dx * dx + dy * dy <= zone.radius * zone.radius;
}

function ensureStatus(
  self: UnitRuntimeState,
  target: UnitRuntimeState,
  ctx: RuleContext,
  type: StatusEffectType,
  value: number,
  durationTicks: number,
): void {
  const existing = target.statuses.find((status) => status.type === type);
  if (existing && (existing.expiresTick < 0 || existing.expiresTick - ctx.tick > STATUS_REFRESH_THRESHOLD_TICKS)) {
    return;
  }
  ctx.applyStatus(target.entityId, {
    type,
    sourceEntityId: self.entityId,
    expiresTick: ctx.tick + durationTicks,
    value,
    stacks: 1,
  });
}

function spawnPuddle(self: UnitRuntimeState, ctx: RuleContext): void {
  const lifetimeTicks = readParam(
    ctx,
    self.unitId,
    'puddleLifetimeTicks',
    DEFAULT_PUDDLE_LIFETIME_TICKS,
  );
  const radius = readParam(ctx, self.unitId, 'puddleRadius', DEFAULT_PUDDLE_RADIUS);
  const slowBps = readParam(ctx, self.unitId, 'puddleSlowBps', DEFAULT_PUDDLE_SLOW_BPS);
  ctx.spawnZone({
    type: 'PUDDLE',
    ownerEntityId: self.entityId,
    faction: self.faction,
    center: { x: self.pos.x, y: self.pos.y },
    radius,
    expiresTick: ctx.tick + lifetimeTicks,
    value: slowBps,
  });
}

/**
 * C02 潮湿水鬼：落地立即铺设大范围积水，此后每 16 ticks 在脚下生成 PUDDLE 积水区；
 * 自身位于己方积水区获得 BUFF_HASTE，任意己方积水区内敌人被施加 SLOWED 与 POLLUTED（克制 A02 镜面行者）。
 */
export const C02_WET_GHOST_BEHAVIOR: UnitBehavior = {
  unitId: 'C02',
  onSpawn(self, ctx) {
    spawnPuddle(self, ctx);
  },
  onTick(self, ctx) {
    if (self.lifecycle !== 'ALIVE') return;

    const intervalTicks = Math.max(
      1,
      readParam(ctx, self.unitId, 'puddleIntervalTicks', DEFAULT_PUDDLE_INTERVAL_TICKS),
    );
    const slowBps = readParam(ctx, self.unitId, 'puddleSlowBps', DEFAULT_PUDDLE_SLOW_BPS);
    const hasteBps = readParam(ctx, self.unitId, 'puddleHasteBps', DEFAULT_PUDDLE_HASTE_BPS);
    const statusTicks = readParam(ctx, self.unitId, 'puddleStatusTicks', DEFAULT_PUDDLE_STATUS_TICKS);

    // 在移动间隔（默认每 16 ticks）于脚下铺设积水区
    if (ctx.tick >= self.spawnTick && (ctx.tick - self.spawnTick) % intervalTicks === 0) {
      spawnPuddle(self, ctx);
    }

    // 检查所有己方阵营有效积水区，1 只即可大范围污染敌排
    const ownPuddles = ctx
      .getZones('PUDDLE')
      .filter((zone) => zone.faction === self.faction);
    if (ownPuddles.length === 0) return;

    // 自身位于己方积水区：获得攻速/攻防加成标记 BUFF_HASTE
    if (ownPuddles.some((zone) => isInsideZone(self.pos, zone))) {
      ensureStatus(self, self, ctx, 'BUFF_HASTE', hasteBps, statusTicks);
    }

    // 任意己方积水区内敌人：减速 + 污染（污染使镜面行者反伤失效）
    let newlyPollutedMirrors = 0;
    for (const enemy of ctx.getAliveEntities()) {
      if (enemy.entityId === self.entityId) continue;
      if (enemy.faction === self.faction) continue;
      if (enemy.lifecycle !== 'ALIVE') continue;
      if (!ownPuddles.some((zone) => isInsideZone(enemy.pos, zone))) continue;
      const wasPolluted = ctx.hasStatus(enemy, 'POLLUTED');
      const isMirror =
        enemy.unitId === 'A02' || Boolean(ctx.getUnitConfig(enemy.unitId)?.tags.includes('REFLECT'));
      if (!wasPolluted && isMirror) {
        newlyPollutedMirrors += 1;
      }
      ensureStatus(self, enemy, ctx, 'SLOWED', slowBps, statusTicks);
      ensureStatus(self, enemy, ctx, 'POLLUTED', 1, statusTicks);
    }

    if (newlyPollutedMirrors >= 1) {
      const lastBannerTick = self.customCounters.lastMirrorBreakBannerTick ?? -999;
      if (ctx.tick >= lastBannerTick + MIRROR_BREAK_BANNER_COOLDOWN_TICKS) {
        self.customCounters.lastMirrorBreakBannerTick = ctx.tick;
        ctx.emitVisualCue({
          type: 'COUNTER_BANNER',
          pos: { x: self.pos.x, y: self.pos.y },
          entityId: self.entityId,
          text: `【积水污镜！破除 ${newlyPollutedMirrors} 名镜面反伤！】`,
          durationTicks: 38,
        });
      }
    }
  },
};
