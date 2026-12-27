import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  EntityId,
  NarrativeLogSummary,
  RuleContext,
  SoulAnchorState,
} from '@/types';
import { LOGICAL_WIDTH } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

export interface BranchHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
  readonly registerSoulAnchor: (anchor: Omit<SoulAnchorState, 'anchorId'>) => SoulAnchorState;
  readonly reviveDeadEnemy: (ctx: RuleContext) => boolean;
  readonly forceRedraftPlayerCards: (count: number) => void;
}

const PHASE_MAX_HPS: readonly [number, number] = [2800, 3200];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId] = ['P1', 'P2'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const P1_ANCHOR_INTERVAL_TICKS = 70;
const P2_ANCHOR_INTERVAL_TICKS = 50;

const EXECUTION_POS = { x: Math.floor(LOGICAL_WIDTH / 2), y: 5200 };

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_BRANCH',
  name: '回档锚点怪',
  subtitle: '坏档枯枝',
  tier: 'SURFACE',
  inPhase1: false,
  maxHp: 6000,
  attack: 170,
  attackRange: 460,
  attackIntervalTicks: 24,
  moveSpeed: 55,
  collisionRadius: 380,
  baseDamage: 105,
  spriteId: 'BOSS_BRANCH',
  startsUncoordinated: false,
  cosmicPenaltyRateBps: 0,
  phases: ['P1', 'P2'],
  mechanismSummary: 'P1 周期捞回阵亡敌军并贴锚点；P2 强制重抽 2 张手牌并高频锚锁核心。',
  counterSummary: '使用 B04 时间猫打断复活、E06 坏档怀表铺只读区封死捞尸。',
  params: {
    falseDeathWindowTicks: 100,
    anchorCount: 2,
    reviveHpBps: 5000,
    forcedRedraftCount: 2,
  },
};

/**
 * 【回档锚点怪 · 坏档枯枝】两阶段表层 Boss（继承撤退→幕间破窗→进化返场）：
 * - P1（2800 HP）：每 70 ticks 从坏档捞回 1 名阵亡敌军（无则召 B01）并对玩家单位贴灵魂锚点；
 * - P1 击破 → 撤退返 +30 能量 + 派幕间护卫（B01×3 + B02×1）→ 幕间破窗震落；
 * - P2（3200 HP）：返场强制重抽玩家前 2 张手牌，每 50 ticks 锚锁玩家最高战力单位。
 */
export function createBossBranchContract(hooks: BranchHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_BRANCH') ?? FALLBACK_CONFIG;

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

  function pickHighestPlayerTarget(ctx: RuleContext) {
    let best = null;
    for (const unit of ctx.getAliveEntities('PLAYER')) {
      if (unit.tier === 'STRUCTURE' || unit.tier === 'AVATAR') continue;
      if (!best || unit.powerScore > best.powerScore || (unit.powerScore === best.powerScore && unit.entityId < best.entityId)) {
        best = unit;
      }
    }
    return best;
  }

  function anchorTarget(state: BossRuntimeState, ctx: RuleContext): void {
    const target = pickHighestPlayerTarget(ctx);
    if (!target) return;
    const created = hooks.registerSoulAnchor({
      targetEntityId: target.entityId,
      ownerFaction: 'BOSS',
      executionPos: { x: EXECUTION_POS.x, y: EXECUTION_POS.y },
      appliedTick: ctx.tick,
      expiresTick: ctx.tick + 160,
    });
    state.soulAnchors.push(created);
    ctx.applyStatus(target.entityId, {
      type: 'SOUL_ANCHORED',
      sourceEntityId: state.entityId,
      expiresTick: ctx.tick + 160,
      value: 1,
      stacks: 1,
    });
    ctx.emitVisualCue({
      type: 'ANCHOR_CHAIN',
      pos: { x: target.pos.x, y: target.pos.y },
      entityId: target.entityId,
      text: '坏档锚锁！',
      durationTicks: 24,
    });
  }

  function spawnIntermissionGuards(ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups = [
      { unitId: 'B01', count: 3 },
      { unitId: 'B02', count: 1 },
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
    state.stageState = 'RETREATING';
    state.phaseHp = 0;
    state.hp = 0;
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = '贰 · 坏档迸裂锚锁';
    state.cutinText = '一阶段击退！暂避穹顶';
    state.cutinSubtitle = `返还 +${RETREAT_ENERGY_REFUND} 能量 · 准备迎接「坏档迸裂锚锁」`;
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
      text: '【一阶段击退！回档锚点怪暂避穹顶 · 准备迎接二阶段！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, _narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      nextActionTick = ctx.tick + P1_ANCHOR_INTERVAL_TICKS;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 坏档迸裂锚锁';

      const banner = '《壹 · 坏档枯枝 · 回档捞尸》';
      state.chapterBannerText = banner;
      state.cutinText = '回档锚点怪 · 坏档枯枝';
      state.cutinSubtitle = '用 E06 只读区与 B04 时间猫封死捞尸与复活！';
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
          state.cutinText = '二阶段进化 · 坏档迸裂锚锁';
          state.cutinSubtitle = '返场强制重抽 2 张手牌，并高频锚锁最高战力！';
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
          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          const redraftCount = config.params.forcedRedraftCount ?? 2;
          hooks.forceRedraftPlayerCards(redraftCount);
          nextActionTick = ctx.tick + P2_ANCHOR_INTERVAL_TICKS;
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
            text: `坏档迸裂！重抽 ${redraftCount} 张手牌`,
            durationTicks: 30,
          });
        }
        return;
      }

      // ENGAGED：周期捞尸与贴灵魂锚点
      if (!ctx.hasStatus(bossEntity, 'STUNNED') && ctx.tick >= nextActionTick) {
        if (state.currentPhaseIndex === 1) {
          const revived = hooks.reviveDeadEnemy(ctx);
          if (!revived) {
            ctx.spawnUnit({
              unitId: 'B01',
              faction: 'ENEMY',
              pos: { x: bossEntity.pos.x + ctx.rng.nextInt(-600, 600), y: bossEntity.pos.y + 400 },
              count: 1,
            });
          }
          anchorTarget(state, ctx);
          nextActionTick = ctx.tick + P1_ANCHOR_INTERVAL_TICKS;
        } else {
          anchorTarget(state, ctx);
          nextActionTick = ctx.tick + P2_ANCHOR_INTERVAL_TICKS;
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
