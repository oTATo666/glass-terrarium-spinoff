import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  DamageEvent,
  EntityId,
  NarrativeLogSummary,
  RuleContext,
} from '@/types';
import { BPS_BASE, LOGICAL_WIDTH } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

export interface PseudoGodHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
  readonly getActionLogSummary?: () => string;
}

const PHASE_MAX_HPS: readonly [number, number, number] = [3000, 3500, 4000];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId, BossPhaseId] = ['P1', 'P2', 'P3'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const RANK_CRUSH_CAP = 1;

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_PSEUDO_GOD',
  name: '高位阶伪神',
  subtitle: 'Lv.9999',
  tier: 'CROSS_TIMELINE',
  inPhase1: false,
  maxHp: 10500,
  attack: 220,
  attackRange: 520,
  attackIntervalTicks: 26,
  moveSpeed: 35,
  collisionRadius: 480,
  baseDamage: 145,
  spriteId: 'BOSS_PSEUDO_GOD',
  startsUncoordinated: true,
  cosmicPenaltyRateBps: 3000,
  phases: ['P1', 'P2', 'P3'],
  mechanismSummary: '三阶段位阶压制战：常规攻击强制钳制为 1，必成加护下概率反噬 100% 穿透真伤。',
  counterSummary: '派 C03 薛定谔的鹅触发 100% 必成反噬穿透位阶压制，或用 E02 赋予坐标。',
  params: {
    guaranteedProcBps: 10000,
    rankCrushDamageCap: 1,
    rankCrushThreshold: 9999,
    reflectBackBps: 2500,
  },
};

/**
 * 【高位阶伪神 · Lv.9999】三阶段跨时间线终极 Boss：
 * - 常规非 REDLINE 且非 SELF_DESTRUCT/CAUSAL_DEBT 伤害钳制为 1（位阶压制）；
 * - 开启 guaranteedProcActive = true（必成加护），我方 C03 暴毙/副作用反噬 100% 穿透造成巨额真伤；
 * - 完整遵循 P1 → 撤退幕间 1(+30能量) → P2 返场(25%反震) → 撤退幕间 2(+30能量) → P3 觉醒。
 */
export function createBossPseudoGodContract(hooks: PseudoGodHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_PSEUDO_GOD') ?? FALLBACK_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;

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
            { unitId: 'B01', count: 3 },
          ]
        : [
            { unitId: 'A03', count: 2 },
            { unitId: 'C03', count: 4 },
          ];
    for (const group of groups) {
      for (let i = 0; i < group.count; i += 1) {
        const x = Math.max(800, Math.min(LOGICAL_WIDTH - 800, 1800 + ctx.rng.nextInt(0, 5400)));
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
    const cleared = state.currentPhaseIndex === 1 ? 1 : 2;
    state.stageState = 'RETREATING';
    state.phaseHp = 0;
    state.hp = 0;
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = cleared === 1 ? '贰 · 位阶反震神座' : '叁 · 伪神露馅崩解';
    state.cutinText = cleared === 1 ? '一阶段击退！暂避穹顶' : '二阶段击退！终局伪装崩解';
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
          ? '【一阶段击退！伪神退守穹顶 · 准备迎接二阶段！】'
          : '【二阶段击退！伪神核心即将露馅！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.isUncoordinated = true;
      state.coordinateProgressBps = 0;
      state.guaranteedProcActive = true;
      state.rankCrushCap = RANK_CRUSH_CAP;
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 位阶反震神座';

      const bossEntity = ctx.getEntity(state.entityId);
      if (bossEntity) {
        ctx.applyStatus(bossEntity.entityId, {
          type: 'UNCOORDINATED',
          sourceEntityId: bossEntity.entityId,
          expiresTick: -1,
          value: 1,
          stacks: 1,
        });
      }

      const logTail = hooks.getActionLogSummary?.() ?? '';
      const mostUsed = narrativeLog.mostUsedUnit ?? '未记录';
      const banner = `《零号切面 · 档案复核：常用 ${mostUsed}${logTail ? ` · ${logTail}` : ''}》`;
      state.chapterBannerText = banner;
      state.cutinText = '高位阶伪神 · Lv.9999';
      state.cutinSubtitle = '必成加护激活 · 派 C03 薛定谔鹅触发 100% 反噬破防！';
      state.cutinTicks = 34;

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
      });
    },

    onDamageIntercept(state: BossRuntimeState, event: DamageEvent, ctx: RuleContext): void {
      if (state.stageState !== 'ENGAGED' || event.cancelled || event.amount <= 0) return;

      // 破局穿透：REDLINE / SELF_DESTRUCT / CAUSAL_DEBT 无视位阶压制伤害上限
      if (
        event.flags.has('REDLINE') ||
        event.flags.has('SELF_DESTRUCT') ||
        event.flags.has('CAUSAL_DEBT')
      ) {
        return;
      }

      const cap = state.rankCrushCap ?? RANK_CRUSH_CAP;
      const rawAmount = event.amount;
      if (rawAmount > cap) {
        event.amount = cap;
        const bossEntity = ctx.getEntity(state.entityId);
        if (bossEntity) {
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y - 120 },
            entityId: bossEntity.entityId,
            text: `位阶压制 -${cap}`,
            durationTicks: 14,
          });
        }
      }

      // P2 / P3 开启位阶反震：将常规直伤 25% 反弹（depth = 1 防循环）
      if (
        state.currentPhaseIndex >= 2 &&
        event.propagationDepth === 0 &&
        event.flags.has('DIRECT') &&
        event.sourceEntityId !== null
      ) {
        const source = ctx.getEntity(event.sourceEntityId);
        if (source && source.lifecycle === 'ALIVE' && source.faction !== 'BOSS') {
          const reflected = Math.max(1, Math.floor((rawAmount * 2500) / BPS_BASE));
          ctx.dispatchDamage(state.entityId, source.entityId, reflected, ['REFLECTED', 'NON_DIRECT'], 1);
        }
      }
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
          const nextIdx: 2 | 3 = state.currentPhaseIndex === 1 ? 2 : 3;
          applyPhaseHp(state, ctx, nextIdx);
          state.stageState = 'RETURNING';
          stageTicksRemaining = RETURN_TICKS;
          state.cutinText =
            nextIdx === 2 ? '二阶段进化 · 位阶反震神座' : '三阶段觉醒 · 伪神露馅崩解';
          state.cutinSubtitle =
            nextIdx === 2
              ? 'Lv.9999 返场！常规直伤触发 25% 位阶反震'
              : '终局阶段！继续投放概率副作用单位完成处刑！';
          state.cutinTicks = 36;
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
          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          if (state.currentPhaseIndex === 3) {
            bossEntity.attackIntervalTicks = 20;
          }
        }
        return;
      }

      // ENGAGED 态同步血量并持续保持必成加护
      state.guaranteedProcActive = true;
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

      if (state.currentPhaseIndex < 3) {
        bossEntity.hp = 1;
        bossEntity.lifecycle = 'ALIVE';
        beginRetreat(state, bossEntity.entityId, ctx);
        return true;
      }

      state.guaranteedProcActive = false;
      state.phaseHp = 0;
      state.hp = 0;
      return false;
    },
  };
}
