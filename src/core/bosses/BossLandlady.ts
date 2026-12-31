import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  DamageEvent,
  EntityId,
  NarrativeLogSummary,
  RuleContext,
  Vec2Int,
} from '@/types';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, REDLINE_WARNING_TICKS } from '@/types';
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
  phases: ['P1', 'P2', 'P3'],
  mechanismSummary: '三阶段撤退进化战：P1 账本吞牌 → 幕间 1 → P2 绯红双剪假空血 → 幕间 2 → P3 觉醒丝线轮盘。',
  counterSummary: '幕间清护卫攒费换反制牌；识破假空血并在红线预警期间撤出封锁区。',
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
  readonly grantPlayerEnergy: (amount: number) => void;
}

const PHASE_MAX_HPS: readonly [number, number, number] = [2000, 2000, 2000];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId, BossPhaseId] = ['P1', 'P2', 'P3'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const P3_REDLINE_INTERVAL_TICKS = 100;
const REDLINE_PULSE_INTERVAL_TICKS = 20;

const REDLINE_RIGHT_POS: Vec2Int = {
  x: Math.floor(LOGICAL_WIDTH * 0.72),
  y: Math.floor(LOGICAL_HEIGHT * 0.62),
};

const REDLINE_LEFT_POS: Vec2Int = {
  x: Math.floor(LOGICAL_WIDTH * 0.28),
  y: Math.floor(LOGICAL_HEIGHT * 0.62),
};

/**
 * 【记仇老板娘 · 废案裁缝】三阶段撤退进化 Boss：
 * - P1（壹 · 账本量体裁衣）：破框吞牌 + 封禁上回合 MVP；打空 2000 血触发撤退幕间 1（+30 能量 + A02×2/C03×4）。
 * - P2（贰 · 绯红双剪裁决）：假空血诈骗 + 30 tick 右下角红线即死封锁；打空 2000 血触发撤退幕间 2（+30 能量 + D02×2/D01×1/C03×4）。
 * - P3（叁 · 觉醒丝线轮盘）：解除假空血，攻速提升并周期性交替左右角落红线即死封锁；打空 2000 血正式陨落。
 */
export function createBossLandladyContract(hooks: LandladyHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_LANDLADY') ?? FALLBACK_LANDLADY_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let nextP3RedlineTick = 0;
  let p3SideLeft = true;
  let pendingRedlinePos: Vec2Int = REDLINE_RIGHT_POS;
  let fakeEmptyClearedTick = 0;

  function applyPhaseHp(state: BossRuntimeState, ctx: RuleContext, index: 1 | 2 | 3): void {
    const phaseHp = PHASE_MAX_HPS[index - 1];
    state.currentPhaseIndex = index;
    state.phase = PHASE_IDS[index - 1];
    state.maxPhases = 3;
    state.phaseMaxHp = phaseHp;
    state.phaseHp = phaseHp;
    state.maxHp = phaseHp;
    state.hp = phaseHp;
    const bossEntity = ctx.getEntity(state.entityId);
    if (bossEntity) {
      bossEntity.maxHp = phaseHp;
      bossEntity.hp = phaseHp;
    }
  }

  function spawnIntermissionGuards(phaseCleared: 1 | 2, ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups =
      phaseCleared === 1
        ? [
            { unitId: 'A02', count: 2 },
            { unitId: 'C03', count: 4 },
          ]
        : [
            { unitId: 'D02', count: 2 },
            { unitId: 'D01', count: 1 },
            { unitId: 'C03', count: 4 },
          ];
    for (const group of groups) {
      for (let i = 0; i < group.count; i += 1) {
        const x = Math.max(800, Math.min(LOGICAL_WIDTH - 800, 1900 + ctx.rng.nextInt(0, 5200)));
        const y = 3700 + ctx.rng.nextInt(-250, 450);
        const created = ctx.spawnUnit({
          unitId: group.unitId,
          faction: 'ENEMY',
          pos: { x, y },
          count: 1,
        });
        for (const unit of created) {
          spawnedIds.push(unit.entityId);
          const isGateCamper = unit.unitId === 'D02';
          ctx.emitVisualCue({
            type: 'ENEMY_RIFT',
            pos: { x: unit.pos.x, y: unit.pos.y },
            entityId: unit.entityId,
            text: isGateCamper ? '⚠ 敌军空降堵门' : undefined,
            durationTicks: isGateCamper ? 34 : 20,
          });
        }
      }
    }
    return spawnedIds;
  }

  function activateEngagedPhase(state: BossRuntimeState, ctx: RuleContext): void {
    const bossEntity = ctx.getEntity(state.entityId);
    if (!bossEntity) return;
    ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');

    if (state.currentPhaseIndex === 2) {
      const warningTicks = config.params.redlineWarningTicks ?? REDLINE_WARNING_TICKS;
      state.fakeEmptyHpActive = true;
      fakeEmptyClearedTick = ctx.tick + 120;
      pendingRedlinePos = REDLINE_RIGHT_POS;
      state.pendingRedlineTick = ctx.tick + warningTicks;
      state.pendingRedlineReason = '右下封锁区将在红线后抹除滞留单位';
      hooks.onFakeEmptyHpTriggered(config.id, 120);
      ctx.emitVisualCue({
        type: 'REDLINE_WARNING',
        pos: { x: REDLINE_RIGHT_POS.x, y: REDLINE_RIGHT_POS.y },
        text: state.pendingRedlineReason,
        durationTicks: warningTicks,
      });
    } else if (state.currentPhaseIndex === 3) {
      state.fakeEmptyHpActive = false;
      hooks.onFakeEmptyHpCleared();
      bossEntity.attackIntervalTicks = 18;
      p3SideLeft = true;
      nextP3RedlineTick = ctx.tick + 25;
      const banner = '《叁 · 觉醒丝线轮盘》';
      state.chapterBannerText = banner;
      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
      });
    }
  }

  function beginRetreat(state: BossRuntimeState, bossEntityId: EntityId, ctx: RuleContext): void {
    const cleared = state.currentPhaseIndex === 1 ? 1 : 2;
    state.stageState = 'RETREATING';
    state.phaseHp = 0;
    state.hp = 0;
    state.pendingRedlineTick = null;
    state.pendingRedlineReason = null;
    state.fakeEmptyHpActive = false;
    hooks.onFakeEmptyHpCleared();
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = cleared === 1 ? '贰 · 绯红双剪裁决' : '叁 · 觉醒丝线轮盘';
    state.cutinText = cleared === 1 ? '一阶段击退！暂避穹顶' : '二阶段击退！终局觉醒将至';
    state.cutinSubtitle = `返还 +${RETREAT_ENERGY_REFUND} 能量 · 准备迎接「${state.nextPhaseTitle}」`;
    state.cutinTicks = 32;

    ctx.applyStatus(bossEntityId, {
      type: 'INVINCIBLE',
      sourceEntityId: bossEntityId,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });

    hooks.grantPlayerEnergy(RETREAT_ENERGY_REFUND);
    guardEntityIds = spawnIntermissionGuards(cleared, ctx);

    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: ENGAGED_Y },
      entityId: bossEntityId,
      text:
        cleared === 1
          ? '【一阶段击退！老板娘暂避穹顶后方 · 准备迎接二阶段！】'
          : '【二阶段击退！觉醒丝线轮盘即将降临！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      nextP3RedlineTick = 0;
      p3SideLeft = true;
      fakeEmptyClearedTick = 0;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.fakeEmptyHpActive = false;
      state.pendingRedlineTick = null;
      state.pendingRedlineReason = null;
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 绯红双剪裁决';

      const mvpId = hooks.getLastRoundMvpUnitId() ?? narrativeLog.mostUsedUnit;
      if (mvpId !== null && !state.bannedUnitIds.includes(mvpId)) {
        state.bannedUnitIds.push(mvpId);
        hooks.banUnitForRound(mvpId);
      }

      const devouredTitle = hooks.devourTopDraftCard();

      const banner =
        mvpId !== null
          ? `《账本清算：老板娘记住了你的 ${mvpId}》`
          : '《账本清算：老板娘破框来量体裁衣》';
      state.chapterBannerText = banner;
      state.cutinText = '壹 · 账本量体裁衣';
      state.cutinSubtitle =
        devouredTitle !== null ? `已吞噬【${devouredTitle}】` : '三阶段撤退进化战 · 第 1 阶段';
      state.cutinTicks = 36;

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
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
      if (state.stageState !== 'ENGAGED') {
        event.cancelled = true;
        event.cancelReason = 'BOSS_OFF_FIELD';
        return;
      }
      if (event.flags.has('REDLINE')) return;

      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return;

      if (bossEntity.hp - event.amount <= 0 && state.currentPhaseIndex < state.maxPhases) {
        // 强制锁血，禁止跨阶段一套秒杀
        event.amount = Math.max(0, bossEntity.hp - 1);
        beginRetreat(state, bossEntity.entityId, ctx);
      }
    },

    onTick(state: BossRuntimeState, ctx: RuleContext): void {
      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return;

      if (state.stageState === 'RETREATING') {
        bossEntity.pos.y = Math.max(DOME_Y, bossEntity.pos.y - 75);
        stageTicksRemaining -= 1;
        if (stageTicksRemaining <= 0) {
          state.stageState = 'INTERMISSION';
          state.intermissionTicksRemaining = INTERMISSION_TICKS;
          state.intermissionMaxTicks = INTERMISSION_TICKS;
        }
        return;
      }

      if (state.stageState === 'INTERMISSION') {
        state.intermissionTicksRemaining = Math.max(0, state.intermissionTicksRemaining - 1);
        if (!fastForwarded && guardEntityIds.length > 0 && state.intermissionTicksRemaining > INTERMISSION_FAST_TICKS) {
          const anyAlive = guardEntityIds.some((id) => {
            const g = ctx.getEntity(id);
            return g !== null && g.lifecycle !== 'DEAD' && g.lifecycle !== 'ERASED';
          });
          if (!anyAlive) {
            fastForwarded = true;
            state.intermissionTicksRemaining = INTERMISSION_FAST_TICKS;
            ctx.emitVisualCue({
              type: 'TEXT_POP',
              pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: ENGAGED_Y },
              text: '护卫已清空！Boss 即将提前返场！',
              durationTicks: 32,
            });
          }
        }
        if (state.intermissionTicksRemaining <= 0) {
          const nextIdx: 2 | 3 = state.currentPhaseIndex === 1 ? 2 : 3;
          applyPhaseHp(state, ctx, nextIdx);
          bossEntity.pos.x = Math.floor(LOGICAL_WIDTH / 2);
          bossEntity.pos.y = DOME_Y;
          state.stageState = 'RETURNING';
          stageTicksRemaining = RETURN_TICKS;
          state.cutinText = nextIdx === 2 ? '贰 · 绯红双剪裁决' : '叁 · 觉醒丝线轮盘';
          state.cutinSubtitle = nextIdx === 2 ? '进化返场 · 假空血与红线处刑启动' : '终局返场 · 交替双角即死封锁';
          state.cutinTicks = 36;
          ctx.emitVisualCue({
            type: 'ENEMY_RIFT',
            pos: { x: bossEntity.pos.x, y: ENGAGED_Y },
            entityId: bossEntity.entityId,
            durationTicks: 28,
          });
        }
        return;
      }

      if (state.stageState === 'RETURNING') {
        bossEntity.pos.y = Math.min(ENGAGED_Y, bossEntity.pos.y + 75);
        stageTicksRemaining -= 1;
        if (stageTicksRemaining <= 0) {
          bossEntity.pos.y = ENGAGED_Y;
          state.stageState = 'ENGAGED';
          activateEngagedPhase(state, ctx);
        }
        return;
      }

      // ENGAGED 状态：同步阶段血量
      state.phaseHp = bossEntity.hp;
      state.hp = bossEntity.hp;

      // P2 假空血 120 ticks 自动解除
      if (state.fakeEmptyHpActive && ctx.tick >= fakeEmptyClearedTick) {
        state.fakeEmptyHpActive = false;
        hooks.onFakeEmptyHpCleared();
      }

      // P3 交替左右角落触发红线即死封锁（眩晕期间暂缓新预警）
      if (
        !ctx.hasStatus(bossEntity, 'STUNNED') &&
        state.currentPhaseIndex === 3 &&
        state.pendingRedlineTick === null &&
        ctx.tick >= nextP3RedlineTick
      ) {
        const warningTicks = config.params.redlineWarningTicks ?? REDLINE_WARNING_TICKS;
        pendingRedlinePos = p3SideLeft ? REDLINE_LEFT_POS : REDLINE_RIGHT_POS;
        state.pendingRedlineTick = ctx.tick + warningTicks;
        state.pendingRedlineReason = p3SideLeft
          ? '左侧封锁区将在红线后抹除滞留单位'
          : '右侧封锁区将在红线后抹除滞留单位';
        p3SideLeft = !p3SideLeft;
        nextP3RedlineTick = ctx.tick + P3_REDLINE_INTERVAL_TICKS;
        ctx.emitVisualCue({
          type: 'REDLINE_WARNING',
          pos: { x: pendingRedlinePos.x, y: pendingRedlinePos.y },
          text: state.pendingRedlineReason,
          durationTicks: warningTicks,
        });
      }

      // 预警期满：展开即死封锁区
      if (state.pendingRedlineTick !== null && ctx.tick >= state.pendingRedlineTick) {
        const radius = config.params.redlineLockRadius ?? 1800;
        const duration = config.params.redlineLockDurationTicks ?? 120;
        ctx.spawnZone({
          type: 'REDLINE_LOCK',
          ownerEntityId: state.entityId,
          faction: 'BOSS',
          center: { x: pendingRedlinePos.x, y: pendingRedlinePos.y },
          radius,
          expiresTick: ctx.tick + duration,
          value: 1,
        });
        state.pendingRedlineTick = null;
        state.pendingRedlineReason = null;

        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: pendingRedlinePos.x, y: pendingRedlinePos.y },
          text: '即死封锁区已降临！',
          durationTicks: 30,
        });
      }

      // 封锁区周期执行即死抹除
      if (
        (state.currentPhaseIndex === 2 || state.currentPhaseIndex === 3) &&
        ctx.tick % REDLINE_PULSE_INTERVAL_TICKS === 0
      ) {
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
