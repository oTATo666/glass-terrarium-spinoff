import type {
  BossConfig,
  BossContract,
  BossRuntimeState,
  DamageEvent,
  NarrativeLogSummary,
  RuleContext,
  Vec2Int,
} from '@/types';
import { BPS_BASE, LOGICAL_HEIGHT, LOGICAL_WIDTH, REDLINE_WARNING_TICKS } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

const FALLBACK_LANDLADY_CONFIG: BossConfig = {
  id: 'BOSS_LANDLADY',
  name: '记仇老板娘',
  subtitle: '废案裁缝',
  tier: 'SURFACE',
  inPhase1: true,
  maxHp: 6000,
  attack: 180,
  attackRange: 420,
  attackIntervalTicks: 24,
  moveSpeed: 60,
  collisionRadius: 360,
  startsUncoordinated: false,
  cosmicPenaltyRateBps: 0,
  phases: ['P1', 'P2'],
  mechanismSummary: '破框吞牌 + 禁用上回合 MVP + P2 半血锁血划即死封锁区 + 假空血。',
  counterSummary: '识破假空血，红线预警期间撤出封锁区。',
  params: {
    devourTopCardCount: 1,
    banMvpUnitCount: 1,
    p2TriggerHpBps: 5000,
    fakeEmptyHpBps: 1500,
    redlineLockRadius: 1800,
    redlineLockDurationTicks: 120,
    redlineWarningTicks: 30,
  },
};

export interface LandladyHooks {
  readonly getLastRoundMvpUnitId: () => string | null;
  readonly devourTopDraftCard: () => string | null;
  readonly banUnitForRound: (unitId: string) => void;
  readonly onFakeEmptyHpTriggered: (bossId: string, durationTicks: number) => void;
  readonly onFakeEmptyHpCleared: () => void;
}

const REDLINE_CORNER_POS: Vec2Int = {
  x: Math.floor(LOGICAL_WIDTH * 0.72),
  y: Math.floor(LOGICAL_HEIGHT * 0.62),
};

const REDLINE_PULSE_INTERVAL_TICKS = 20;

/**
 * 【记仇老板娘 · 废案裁缝】（表层阴间 Boss）
 * - P1：破框吞掉三选一战力最高牌 + 禁用上回合 MVP 兵种；
 * - P2：半血锁血，触发 FAKE_EMPTY_BOSS_HP 假空血诈骗，
 *       30 ticks 强制红线预警后划出即死封锁区，抹除滞留单位。
 */
export function createBossLandladyContract(hooks: LandladyHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_LANDLADY') ?? FALLBACK_LANDLADY_CONFIG;

  return {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      state.phase = 'P1';
      state.fakeEmptyHpActive = false;
      state.pendingRedlineTick = null;
      state.pendingRedlineReason = null;

      // 1) 禁用上回合 MVP（若无则读取历史日志最常用主力）
      const mvpId = hooks.getLastRoundMvpUnitId() ?? narrativeLog.mostUsedUnit;
      if (mvpId !== null && !state.bannedUnitIds.includes(mvpId)) {
        state.bannedUnitIds.push(mvpId);
        hooks.banUnitForRound(mvpId);
      }

      // 2) 破框吞掉当前战力最高选牌
      const devouredTitle = hooks.devourTopDraftCard();

      const banner =
        mvpId !== null
          ? `《账本清算：老板娘记住了你的 ${mvpId}》`
          : '《账本清算：老板娘破框来量体裁衣》';
      state.chapterBannerText = banner;

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 80,
      });

      ctx.emitScamEvent({
        scamId: `landlady-devour-${ctx.tick}`,
        type: 'FAKE_SYSTEM_ANNOUNCEMENT',
        startTick: ctx.tick,
        durationTicks: 80,
        text:
          devouredTitle !== null
            ? `记仇老板娘破框吞掉了你的【${devouredTitle}】${mvpId !== null ? `并封禁 ${mvpId}` : ''}！`
            : `记仇老板娘破框入场${mvpId !== null ? `，封禁了你的主力 ${mvpId}` : ''}！`,
      });
    },

    onDamageIntercept(state: BossRuntimeState, event: DamageEvent, ctx: RuleContext): void {
      if (event.cancelled || event.convertedToHeal) return;
      if (event.flags.has('REDLINE')) return;
      if (state.phase !== 'P1') return;

      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return;

      const thresholdBps = config.params.p2TriggerHpBps ?? 5000;
      const thresholdHp = Math.floor((bossEntity.maxHp * thresholdBps) / BPS_BASE);

      if (bossEntity.hp - event.amount <= thresholdHp) {
        // 半血锁血进入 P2
        event.amount = Math.max(0, bossEntity.hp - thresholdHp);
        state.phase = 'P2';
        state.fakeEmptyHpActive = true;

        const warningTicks = config.params.redlineWarningTicks ?? REDLINE_WARNING_TICKS;
        state.pendingRedlineTick = ctx.tick + warningTicks;
        state.pendingRedlineReason = '右下封锁区将在红线后抹除滞留单位';

        hooks.onFakeEmptyHpTriggered(config.id, 120);

        ctx.emitVisualCue({
          type: 'REDLINE_WARNING',
          pos: { x: REDLINE_CORNER_POS.x, y: REDLINE_CORNER_POS.y },
          text: state.pendingRedlineReason,
          durationTicks: warningTicks,
        });
      }
    },

    onTick(state: BossRuntimeState, ctx: RuleContext): void {
      if (state.phase !== 'P2') return;

      // 预警期满：展开即死封锁区
      if (state.pendingRedlineTick !== null && ctx.tick >= state.pendingRedlineTick) {
        const radius = config.params.redlineLockRadius ?? 1800;
        const duration = config.params.redlineLockDurationTicks ?? 120;
        ctx.spawnZone({
          type: 'REDLINE_LOCK',
          ownerEntityId: state.entityId,
          faction: 'BOSS',
          center: { x: REDLINE_CORNER_POS.x, y: REDLINE_CORNER_POS.y },
          radius,
          expiresTick: ctx.tick + duration,
          value: 1,
        });
        state.pendingRedlineTick = null;
        state.pendingRedlineReason = null;

        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: REDLINE_CORNER_POS.x, y: REDLINE_CORNER_POS.y },
          text: '即死封锁区已降临！',
          durationTicks: 30,
        });
      }

      // 假空血诈骗持续 120 ticks 后解除
      if (state.fakeEmptyHpActive && state.hp < Math.floor(state.maxHp * 0.25)) {
        state.fakeEmptyHpActive = false;
        hooks.onFakeEmptyHpCleared();
      }

      // 封锁区周期执行即死抹除
      if (ctx.tick % REDLINE_PULSE_INTERVAL_TICKS === 0) {
        const lockZones = ctx.getZones('REDLINE_LOCK');
        if (lockZones.length === 0) return;
        for (const entity of ctx.getAliveEntities('PLAYER')) {
          if (entity.layer !== 'BATTLEFIELD') continue;
          const inside = ctx.getZonesAt(entity.pos, 'REDLINE_LOCK').length > 0;
          if (inside) {
            ctx.dispatchDamage(state.entityId, entity.entityId, entity.maxHp + 1, ['REDLINE'], 0);
          }
        }
      }
    },
  };
}
