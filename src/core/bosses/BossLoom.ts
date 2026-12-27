import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  EntityId,
  NarrativeLogSummary,
  RuleContext,
  UnitRuntimeState,
} from '@/types';
import { LOGICAL_WIDTH } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

export interface LoomHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
  readonly rewindPlayerUnits: (rewindTicks: number) => void;
  readonly forceShufflePlayerHand: () => void;
}

const PHASE_MAX_HPS: readonly [number, number] = [3400, 3800];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId] = ['P1', 'P2'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const P1_DEBT_INTERVAL_TICKS = 60;
const P2_DUAL_INTERVAL_TICKS = 90;

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_LOOM',
  name: '因果织布机',
  subtitle: '莫比乌斯',
  tier: 'SURFACE',
  inPhase1: false,
  maxHp: 7200,
  attack: 160,
  attackRange: 620,
  attackIntervalTicks: 26,
  moveSpeed: 45,
  collisionRadius: 440,
  baseDamage: 115,
  spriteId: 'BOSS_LOOM',
  startsUncoordinated: false,
  cosmicPenaltyRateBps: 0,
  phases: ['P1', 'P2'],
  mechanismSummary: '拥有 2 条命：第一条命打空时回溯玩家 3 秒并结算因果债；P2 进入双线并行打乱牌序。',
  counterSummary: '用 E06 只读区阻断回溯回血，用 D06 概念重锤强行砸穿织布机！',
  params: {
    lives: 2,
    rewindTicks: 60,
    rewindWindowTicks: 60,
    bossRewindImmuneBps: 10000,
  },
};

/**
 * 【因果织布机 · 莫比乌斯】两阶段表层 Boss（继承撤退→幕间破窗→进化返场）：
 * - P1（3400 HP · 第一条命）：每 60 ticks 给玩家最高战力单位挂 150% CAUSAL_DEBT；
 * - P1 击破 → 触发 3 秒局部回溯与债务结算 → 撤退返 +30 能量 + 派幕间护卫（B03×2 + A02×2）；
 * - P2（3800 HP · 莫比乌斯双线并行）：攻速提升至 18 ticks，每 90 ticks 打乱手牌并双线直伤。
 */
export function createBossLoomContract(hooks: LoomHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_LOOM') ?? FALLBACK_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let nextActionTick = 0;

  function applyPhaseHp(state: BossRuntimeState, ctx: RuleContext, index: 1 | 2): void {
    const phaseHp = PHASE_MAX_HPS[index - 1];
    state.currentPhaseIndex = index;
    state.phase = PHASE_IDS[index - 1];
    state.maxPhases = 2;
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

  function pickTopPlayers(ctx: RuleContext, limit: number): UnitRuntimeState[] {
    return ctx
      .getAliveEntities('PLAYER')
      .filter((u) => u.tier !== 'STRUCTURE' && u.tier !== 'AVATAR')
      .slice()
      .sort((a, b) => b.powerScore - a.powerScore || a.entityId - b.entityId)
      .slice(0, limit);
  }

  function spawnIntermissionGuards(ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups = [
      { unitId: 'B03', count: 2 },
      { unitId: 'A02', count: 2 },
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
          ctx.emitVisualCue({
            type: 'ENEMY_RIFT',
            pos: { x: unit.pos.x, y: unit.pos.y },
            entityId: unit.entityId,
            durationTicks: 20,
          });
        }
      }
    }
    return spawnedIds;
  }

  function beginRetreat(state: BossRuntimeState, bossEntityId: EntityId, ctx: RuleContext): void {
    const rewindTicks = config.params.rewindTicks ?? 60;
    hooks.rewindPlayerUnits(rewindTicks);

    state.stageState = 'RETREATING';
    state.phaseHp = 0;
    state.hp = 0;
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = '贰 · 莫比乌斯双线并行';
    state.cutinText = '一命倒转！暂避穹顶';
    state.cutinSubtitle = `返还 +${RETREAT_ENERGY_REFUND} 能量 · 准备迎接「莫比乌斯双线并行」`;
    state.cutinTicks = 32;

    ctx.applyStatus(bossEntityId, {
      type: 'INVINCIBLE',
      sourceEntityId: bossEntityId,
      expiresTick: -1,
      value: 1,
      stacks: 1,
    });

    hooks.grantPlayerEnergy(RETREAT_ENERGY_REFUND);
    guardEntityIds = spawnIntermissionGuards(ctx);

    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: ENGAGED_Y },
      entityId: bossEntityId,
      text: '【一阶段击退！因果织布机倒转 3 秒并退守穹顶！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, _narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      nextActionTick = ctx.tick + P1_DEBT_INTERVAL_TICKS;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 莫比乌斯双线并行';

      const banner = '《壹 · 莫比乌斯 · 因果编织》';
      state.chapterBannerText = banner;
      state.cutinText = '因果织布机 · 莫比乌斯';
      state.cutinSubtitle = '两命倒转机制！警惕 150% 因果债结算与双线合击！';
      state.cutinTicks = 32;

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
      });
    },

    onTick(state: BossRuntimeState, ctx: RuleContext): void {
      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity || bossEntity.lifecycle !== 'ALIVE') return;

      if (state.stageState === 'RETREATING') {
        stageTicksRemaining -= 1;
        const progress = 1 - Math.max(0, stageTicksRemaining) / RETREAT_TICKS;
        bossEntity.pos.y = Math.floor(ENGAGED_Y + (DOME_Y - ENGAGED_Y) * progress);
        if (stageTicksRemaining <= 0) {
          state.stageState = 'INTERMISSION';
          bossEntity.pos.y = DOME_Y;
        }
        return;
      }

      if (state.stageState === 'INTERMISSION') {
        if (!fastForwarded && guardEntityIds.length > 0) {
          const guardsAlive = guardEntityIds.some((id) => {
            const g = ctx.getEntity(id);
            return g !== null && (g.lifecycle === 'ALIVE' || g.lifecycle === 'REVIVING');
          });
          if (!guardsAlive) {
            fastForwarded = true;
            state.intermissionTicksRemaining = Math.min(
              state.intermissionTicksRemaining,
              INTERMISSION_FAST_TICKS,
            );
          }
        }
        state.intermissionTicksRemaining = Math.max(0, state.intermissionTicksRemaining - 1);
        if (state.intermissionTicksRemaining <= 0) {
          applyPhaseHp(state, ctx, 2);
          state.stageState = 'RETURNING';
          stageTicksRemaining = RETURN_TICKS;
          state.cutinText = '二阶段进化 · 莫比乌斯双线并行';
          state.cutinSubtitle = '攻速提升，每 4.5s 打乱牌序并双线编织直伤！';
          state.cutinTicks = 34;
        }
        return;
      }

      if (state.stageState === 'RETURNING') {
        stageTicksRemaining -= 1;
        const progress = 1 - Math.max(0, stageTicksRemaining) / RETURN_TICKS;
        bossEntity.pos.y = Math.floor(DOME_Y + (ENGAGED_Y - DOME_Y) * progress);
        if (stageTicksRemaining <= 0) {
          state.stageState = 'ENGAGED';
          bossEntity.pos.y = ENGAGED_Y;
          bossEntity.attackIntervalTicks = 18;
          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          nextActionTick = ctx.tick + P2_DUAL_INTERVAL_TICKS;
        }
        return;
      }

      if (!ctx.hasStatus(bossEntity, 'STUNNED') && ctx.tick >= nextActionTick) {
        if (state.currentPhaseIndex === 1) {
          const [top] = pickTopPlayers(ctx, 1);
          if (top) {
            ctx.applyStatus(top.entityId, {
              type: 'CAUSAL_DEBT',
              sourceEntityId: bossEntity.entityId,
              expiresTick: ctx.tick + 120,
              value: 15000,
              stacks: 1,
            });
            ctx.emitVisualCue({
              type: 'TEXT_POP',
              pos: { x: top.pos.x, y: top.pos.y },
              entityId: top.entityId,
              text: '织入因果债 150%！',
              durationTicks: 22,
            });
          }
          nextActionTick = ctx.tick + P1_DEBT_INTERVAL_TICKS;
        } else {
          hooks.forceShufflePlayerHand();
          const targets = pickTopPlayers(ctx, 2);
          for (const target of targets) {
            ctx.dispatchDamage(bossEntity.entityId, target.entityId, bossEntity.attack, ['DIRECT'], 1);
          }
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
            text: '莫比乌斯双线夹击！',
            durationTicks: 24,
          });
          nextActionTick = ctx.tick + P2_DUAL_INTERVAL_TICKS;
        }
      }

      state.hp = bossEntity.hp;
      state.phaseHp = bossEntity.hp;
    },

    onBeforeDefeat(state: BossRuntimeState, ctx: RuleContext): boolean {
      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return false;

      if (state.stageState !== 'ENGAGED') {
        bossEntity.hp = 1;
        bossEntity.lifecycle = 'ALIVE';
        state.hp = 0;
        state.phaseHp = 0;
        return true;
      }

      if (state.currentPhaseIndex < 2) {
        bossEntity.hp = 1;
        bossEntity.lifecycle = 'ALIVE';
        beginRetreat(state, bossEntity.entityId, ctx);
        return true;
      }

      state.phaseHp = 0;
      state.hp = 0;
      return false;
    },
  };
}
