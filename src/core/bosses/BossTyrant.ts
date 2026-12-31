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

export interface TyrantHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
  readonly isInFriendlyAntiGimmickField: (entity: UnitRuntimeState) => boolean;
}

const PHASE_MAX_HPS: readonly [number, number] = [3200, 3600];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId] = ['P1', 'P2'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const P1_ENGAGED_Y = 7600;
const P2_ENGAGED_Y = 6400;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const GRAVITY_INTERVAL_TICKS = 80;
const GRAVITY_RADIUS = 2000;

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_TYRANT',
  name: '堵门暴君',
  subtitle: '零帧起手',
  tier: 'SURFACE',
  inPhase1: false,
  maxHp: 6800,
  attack: 190,
  attackRange: 420,
  attackIntervalTicks: 22,
  moveSpeed: 70,
  collisionRadius: 400,
  baseDamage: 120,
  spriteId: 'BOSS_TYRANT',
  startsUncoordinated: false,
  cosmicPenaltyRateBps: 0,
  phases: ['P1', 'P2'],
  mechanismSummary: 'P1 压线铺设重力力场拖拽前排；P2 零帧起手砸进中场并夺舍 1 名我方前排。',
  counterSummary: '用 A05 禁花活护住主力防夺舍，用 A06 越界处刑与 C04 反手夺舍！',
  params: {
    gravityFieldIntervalTicks: 80,
    gravityFieldRadius: 2000,
    possessCount: 1,
    dropOffsetX: 0,
  },
};

/**
 * 【堵门暴君 · 零帧起手】两阶段表层 Boss（继承撤退→幕间破窗→进化返场）：
 * - P1（3200 HP）：压近我方防线（y=7600），每 80 ticks 铺设重力力场拖拽玩家非 Boss 单位；
 * - P1 击破 → 撤退返 +30 能量 + 派幕间护卫（D02×2 + D01×1）→ 幕间破窗震落；
 * - P2（3600 HP）：砸入战场中央（y=6400），零帧夺舍 1 名不在己方 ANTI_GIMMICK 领域的前排。
 */
export function createBossTyrantContract(hooks: TyrantHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_TYRANT') ?? FALLBACK_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let nextGravityTick = 0;
  let p2PossessDone = false;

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

  function pulseGravityField(bossEntity: UnitRuntimeState, ctx: RuleContext): void {
    const radius = config.params.gravityFieldRadius ?? GRAVITY_RADIUS;
    ctx.spawnZone({
      type: 'GRAVITY_PULL',
      ownerEntityId: bossEntity.entityId,
      faction: 'BOSS',
      center: { x: bossEntity.pos.x, y: bossEntity.pos.y },
      radius,
      expiresTick: ctx.tick + 40,
      value: 1,
    });

    const radiusSq = radius * radius;
    for (const unit of ctx.getAliveEntities('PLAYER')) {
      if (unit.tier === 'BOSS' || unit.tier === 'STRUCTURE') continue;
      const dx = bossEntity.pos.x - unit.pos.x;
      const dy = bossEntity.pos.y - unit.pos.y;
      if (dx * dx + dy * dy > radiusSq) continue;
      unit.pos.x = Math.floor(unit.pos.x + dx / 3);
      unit.pos.y = Math.floor(unit.pos.y + dy / 3);
    }
    ctx.emitVisualCue({
      type: 'TEXT_POP',
      pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
      entityId: bossEntity.entityId,
      text: '重力力场拖拽！',
      durationTicks: 24,
    });
  }

  function possessOneFrontline(state: BossRuntimeState, ctx: RuleContext): void {
    if (p2PossessDone) return;
    p2PossessDone = true;

    let best: UnitRuntimeState | null = null;
    for (const unit of ctx.getAliveEntities('PLAYER')) {
      if (unit.tier === 'BOSS' || unit.tier === 'STRUCTURE' || unit.tier === 'AVATAR') continue;
      if (unit.possessedCount > 0) continue;
      if (hooks.isInFriendlyAntiGimmickField(unit)) continue;
      if (!best || unit.pos.y < best.pos.y || (unit.pos.y === best.pos.y && unit.entityId < best.entityId)) {
        best = unit;
      }
    }
    if (!best) return;

    best.faction = 'ENEMY';
    best.possessedCount += 1;
    best.targetEntityId = null;
    ctx.emitVisualCue({
      type: 'POSSESSION_SWAP',
      pos: { x: best.pos.x, y: best.pos.y },
      entityId: best.entityId,
      text: '零帧夺舍！',
      durationTicks: 30,
    });
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: best.pos.x, y: best.pos.y },
      entityId: state.entityId,
      text: '【堵门暴君零帧夺舍！】',
      durationTicks: 40,
    });
  }

  function spawnIntermissionGuards(ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups = [
      { unitId: 'D02', count: 2 },
      { unitId: 'D01', count: 1 },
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
            text: unit.unitId === 'D02' ? '⚠ 敌军空降堵门' : undefined,
            durationTicks: 24,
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
    state.nextPhaseTitle = '贰 · 零帧起手夺舍';
    state.cutinText = '一阶段击退！暂避穹顶';
    state.cutinSubtitle = `返还 +${RETREAT_ENERGY_REFUND} 能量 · 准备迎接「零帧起手夺舍」`;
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
      pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: P1_ENGAGED_Y },
      entityId: bossEntityId,
      text: '【一阶段击退！堵门暴君退守穹顶 · 准备迎接二阶段！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, _narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      p2PossessDone = false;
      nextGravityTick = ctx.tick + 20;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 零帧起手夺舍';

      const bossEntity = ctx.getEntity(state.entityId);
      if (bossEntity) {
        bossEntity.pos.y = P1_ENGAGED_Y;
      }

      const banner = '《壹 · 堵门暴君 · 重力封门》';
      state.chapterBannerText = banner;
      state.cutinText = '堵门暴君 · 零帧起手';
      state.cutinSubtitle = '注意重力拉扯，用 A05 禁花活领域护住主力防 P2 夺舍！';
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
        const fromY = state.currentPhaseIndex === 1 ? P1_ENGAGED_Y : P2_ENGAGED_Y;
        const progress = 1 - Math.max(0, stageTicksRemaining) / RETREAT_TICKS;
        bossEntity.pos.y = Math.floor(fromY + (DOME_Y - fromY) * progress);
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
          state.cutinText = '二阶段进化 · 零帧起手夺舍';
          state.cutinSubtitle = '砸入中场并夺舍 1 名我方前排，攻速大幅提升！';
          state.cutinTicks = 34;
        }
        return;
      }

      if (state.stageState === 'RETURNING') {
        stageTicksRemaining -= 1;
        const progress = 1 - Math.max(0, stageTicksRemaining) / RETURN_TICKS;
        bossEntity.pos.y = Math.floor(DOME_Y + (P2_ENGAGED_Y - DOME_Y) * progress);
        if (stageTicksRemaining <= 0) {
          state.stageState = 'ENGAGED';
          bossEntity.pos.y = P2_ENGAGED_Y;
          bossEntity.attackIntervalTicks = 18;
          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          possessOneFrontline(state, ctx);
        }
        return;
      }

      if (!ctx.hasStatus(bossEntity, 'STUNNED') && ctx.tick >= nextGravityTick) {
        pulseGravityField(bossEntity, ctx);
        nextGravityTick = ctx.tick + (config.params.gravityFieldIntervalTicks ?? GRAVITY_INTERVAL_TICKS);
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
