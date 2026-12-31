import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  EntityId,
  NarrativeLogSummary,
  ParadoxRoomRule,
  ParadoxRoomState,
  RuleContext,
  Vec2Int,
} from '@/types';
import { BPS_BASE, LOGICAL_WIDTH, REDLINE_WARNING_TICKS } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

export interface ParadoxBoxHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
}

const PHASE_MAX_HPS: readonly [number, number, number] = [3200, 3800, 4200];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId, BossPhaseId] = ['P1', 'P2', 'P3'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const ROOM_SHUFFLE_INTERVAL_TICKS = 120; // 6s
const ROOM_GRACE_TICKS = 30; // 1.5s 保护期防初见无预警暴毙
const DIVIDER_HP = 450;

const ROOM_BOUNDS: readonly { readonly yMin: number; readonly yMax: number }[] = [
  { yMin: 2600, yMax: 5400 },
  { yMin: 5400, yMax: 8200 },
  { yMin: 8200, yMax: 10800 },
];

const ROOM_RULE_ROTATIONS: readonly (readonly [ParadoxRoomRule, ParadoxRoomRule, ParadoxRoomRule])[] = [
  ['MOVE_INSTANT_KILL', 'STILL_INSTANT_KILL', 'HEAL_TO_TRUE_DMG'],
  ['STILL_INSTANT_KILL', 'HEAL_TO_TRUE_DMG', 'MOVE_INSTANT_KILL'],
  ['HEAL_TO_TRUE_DMG', 'MOVE_INSTANT_KILL', 'STILL_INSTANT_KILL'],
];

const DIVIDER_YS: readonly [number, number] = [5400, 8200];

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_PARADOX_BOX',
  name: '迷雾星海',
  subtitle: '嵌套悖论箱',
  tier: 'CROSS_TIMELINE',
  inPhase1: false,
  maxHp: 11200,
  attack: 200,
  attackRange: 560,
  attackIntervalTicks: 28,
  moveSpeed: 30,
  collisionRadius: 500,
  baseDamage: 140,
  spriteId: 'BOSS_PARADOX_BOX',
  startsUncoordinated: true,
  cosmicPenaltyRateBps: 2800,
  phases: ['P1', 'P2', 'P3'],
  mechanismSummary: '战场切分 3 间矛盾子房间，每 6 秒轮换规则；涂抹或击碎隔断触发规则对冲自爆。',
  counterSummary: '派 E01 失控改写墨水团涂抹隔断线，或直接打碎悖论隔断墙破防！',
  params: {
    roomCount: 3,
    roomShuffleIntervalTicks: 120,
    selfEraseDelayTicks: 60,
    dividerEraseBps: 6500,
  },
};

export interface ParadoxBoxController {
  readonly contract: BossContract;
  /** 供 E01 改写墨水团回调：涂抹覆盖到的隔断线触发规则对冲自爆 */
  onInkPaintArea(state: BossRuntimeState, center: Vec2Int, radius: number, ctx: RuleContext): boolean;
  /** 查询某坐标是否处于尚未破除的 HEAL_TO_TRUE_DMG 房间 */
  isInHealToTrueDmgRoom(state: BossRuntimeState, pos: Vec2Int): boolean;
}

/**
 * 【迷雾星海 · 嵌套悖论箱】三阶段跨时间线终极 Boss：
 * - 3 间矛盾子房间（移动即死 / 静止即死 / 回血变真伤），每 120 ticks 轮换，切换前 30 ticks 红线预警；
 * - 2 座可被攻击/墨水涂抹的隔断墙（y=5400, 8200），破除后触发双重禁忌规则对冲自爆，
 *   剥除 UNCOORDINATED、眩晕 40 ticks 并直接削去 65% phaseMaxHp 真伤；
 * - 严格继承 Phase 1.5 三阶段撤退幕间破窗演出。
 */
export function createBossParadoxBoxController(hooks: ParadoxBoxHooks): ParadoxBoxController {
  const config = BOSS_CONFIG_MAP.get('BOSS_PARADOX_BOX') ?? FALLBACK_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let dividerEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let rotationIndex = 0;
  let roomGraceUntilTick = 0;
  let warningEmittedForTick = -1;
  let paradoxExplodedThisPhase = false;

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

  function buildRooms(rotIdx: number, dividerErased: boolean): ParadoxRoomState[] {
    const rules = ROOM_RULE_ROTATIONS[rotIdx % ROOM_RULE_ROTATIONS.length];
    return [0, 1, 2].map((i) => {
      const idx = i as 0 | 1 | 2;
      return {
        roomIndex: idx,
        rule: rules[idx],
        yMin: ROOM_BOUNDS[idx].yMin,
        yMax: ROOM_BOUNDS[idx].yMax,
        dividerErased,
      };
    });
  }

  function clearDividers(ctx: RuleContext): void {
    for (const id of dividerEntityIds) {
      const entity = ctx.getEntity(id);
      if (entity && entity.lifecycle === 'ALIVE') {
        entity.hp = 0;
        entity.lifecycle = 'DEAD';
      }
    }
    dividerEntityIds = [];
  }

  function spawnDividers(ctx: RuleContext): void {
    clearDividers(ctx);
    for (const y of DIVIDER_YS) {
      const created = ctx.spawnUnit({
        unitId: 'D01_MINION',
        faction: 'ENEMY',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y },
        count: 1,
        tierOverride: 'STRUCTURE',
      });
      for (const wall of created) {
        wall.maxHp = DIVIDER_HP;
        wall.hp = DIVIDER_HP;
        wall.attack = 0;
        wall.moveSpeed = 0;
        wall.powerScore = 100;
        wall.customCounters.isParadoxDivider = 1;
        wall.customCounters.dividerY = y;
        dividerEntityIds.push(wall.entityId);
      }
    }
  }

  function triggerParadoxCollapse(state: BossRuntimeState, ctx: RuleContext): void {
    if (paradoxExplodedThisPhase) return;
    paradoxExplodedThisPhase = true;
    state.paradoxRooms = buildRooms(rotationIndex, true);
    clearDividers(ctx);

    const bossEntity = ctx.getEntity(state.entityId);
    if (!bossEntity || bossEntity.lifecycle !== 'ALIVE') return;

    state.isUncoordinated = false;
    ctx.removeStatus(bossEntity.entityId, 'UNCOORDINATED');
    ctx.applyStatus(bossEntity.entityId, {
      type: 'STUNNED',
      sourceEntityId: null,
      expiresTick: ctx.tick + 40,
      value: 1,
      stacks: 1,
    });

    const blastDamage = Math.max(1, Math.floor((state.phaseMaxHp * 6500) / BPS_BASE));
    ctx.dispatchDamage(
      null,
      bossEntity.entityId,
      blastDamage,
      ['TRUE_DAMAGE', 'SELF_DESTRUCT'],
      1,
    );
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
      entityId: bossEntity.entityId,
      text: '【规则对冲自爆！悖论箱隔断被涂抹 · 双重禁忌反噬本体！】',
      durationTicks: 46,
    });
  }

  function spawnIntermissionGuards(phaseCleared: 1 | 2, ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups =
      phaseCleared === 1
        ? [
            { unitId: 'C03', count: 4 },
            { unitId: 'D02', count: 2 },
          ]
        : [
            { unitId: 'B01', count: 4 },
            { unitId: 'A02', count: 2 },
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
    state.pendingRedlineTick = null;
    state.pendingRedlineReason = null;
    clearDividers(ctx);
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = cleared === 1 ? '贰 · 迷雾倒错隔断' : '叁 · 终局星海裂解';
    state.cutinText = cleared === 1 ? '一阶段击退！暂避穹顶' : '二阶段击退！悖论核心崩裂';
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
          ? '【一阶段击退！悖论箱缩回穹顶 · 准备迎接二阶段！】'
          : '【二阶段击退！星海悖论即将彻底裂解！】',
      durationTicks: 46,
    });
  }

  const contract: BossContract = {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      dividerEntityIds = [];
      fastForwarded = false;
      rotationIndex = 0;
      warningEmittedForTick = -1;
      paradoxExplodedThisPhase = false;
      roomGraceUntilTick = ctx.tick + ROOM_GRACE_TICKS;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.isUncoordinated = true;
      state.coordinateProgressBps = 0;
      state.paradoxRooms = buildRooms(rotationIndex, false);
      state.nextRoomShuffleTick = ctx.tick + ROOM_SHUFFLE_INTERVAL_TICKS;
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 迷雾倒错隔断';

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

      spawnDividers(ctx);

      const banner = `《零号切面 · 悖论封箱：已阅 ${narrativeLog.totalMatches} 场记录》`;
      state.chapterBannerText = banner;
      state.cutinText = '迷雾星海 · 嵌套悖论箱';
      state.cutinSubtitle = '派 E01 墨水团涂抹隔断线，或击碎隔断墙触发对冲自爆！';
      state.cutinTicks = 34;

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
          const nextIdx: 2 | 3 = state.currentPhaseIndex === 1 ? 2 : 3;
          applyPhaseHp(state, ctx, nextIdx);
          state.stageState = 'RETURNING';
          stageTicksRemaining = RETURN_TICKS;
          paradoxExplodedThisPhase = false;
          state.cutinText =
            nextIdx === 2 ? '二阶段进化 · 迷雾倒错隔断' : '三阶段觉醒 · 终局星海裂解';
          state.cutinSubtitle =
            nextIdx === 2
              ? '悖论隔断重构！继续用墨水团涂抹触发对冲自爆'
              : '终局悖论箱展开！注意房间规则切换红线预警！';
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
          rotationIndex += 1;
          state.paradoxRooms = buildRooms(rotationIndex, false);
          state.nextRoomShuffleTick = ctx.tick + ROOM_SHUFFLE_INTERVAL_TICKS;
          roomGraceUntilTick = ctx.tick + ROOM_GRACE_TICKS;
          spawnDividers(ctx);
        }
        return;
      }

      // ENGAGED：检查是否有隔断墙被直接击碎
      if (!paradoxExplodedThisPhase && dividerEntityIds.length > 0) {
        const anyDividerBroken = dividerEntityIds.some((id) => {
          const wall = ctx.getEntity(id);
          return !wall || wall.lifecycle !== 'ALIVE';
        });
        if (anyDividerBroken) {
          triggerParadoxCollapse(state, ctx);
          return;
        }
      }

      // 房间规则 30-tick 轮换预警与定时轮换（眩晕期间暂缓）
      const nextShuffle = state.nextRoomShuffleTick ?? ctx.tick + ROOM_SHUFFLE_INTERVAL_TICKS;
      const remain = nextShuffle - ctx.tick;
      if (
        !ctx.hasStatus(bossEntity, 'STUNNED') &&
        remain <= REDLINE_WARNING_TICKS &&
        remain > 0 &&
        warningEmittedForTick !== nextShuffle
      ) {
        warningEmittedForTick = nextShuffle;
        state.pendingRedlineTick = nextShuffle;
        state.pendingRedlineReason = '悖论子房间规则即将轮换！';
        ctx.emitVisualCue({
          type: 'REDLINE_WARNING',
          pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 5400 },
          text: state.pendingRedlineReason,
          durationTicks: REDLINE_WARNING_TICKS,
        });
      }

      if (ctx.tick >= nextShuffle) {
        rotationIndex += 1;
        state.paradoxRooms = buildRooms(rotationIndex, paradoxExplodedThisPhase);
        state.nextRoomShuffleTick = ctx.tick + ROOM_SHUFFLE_INTERVAL_TICKS;
        state.pendingRedlineTick = null;
        state.pendingRedlineReason = null;
        roomGraceUntilTick = ctx.tick + ROOM_GRACE_TICKS;
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 5400 },
          text: '悖论子房间规则已轮换！',
          durationTicks: 28,
        });
      }

      // 仅在保护期结束且隔断未破除时按房间规则处罚违规玩家非 Boss 单位
      if (!paradoxExplodedThisPhase && ctx.tick >= roomGraceUntilTick && ctx.tick % 20 === 0) {
        const rooms = state.paradoxRooms ?? [];
        for (const unit of ctx.getAliveEntities('PLAYER')) {
          if (unit.tier === 'BOSS' || unit.tier === 'STRUCTURE') continue;
          const room = rooms.find((r) => unit.pos.y >= r.yMin && unit.pos.y < r.yMax);
          if (!room || room.dividerErased) continue;
          if (room.rule === 'MOVE_INSTANT_KILL' && unit.isMoving) {
            ctx.dispatchDamage(state.entityId, unit.entityId, Math.max(120, Math.floor(unit.maxHp / 2)), ['TRUE_DAMAGE', 'NON_DIRECT'], 1);
          } else if (room.rule === 'STILL_INSTANT_KILL' && !unit.isMoving) {
            ctx.dispatchDamage(state.entityId, unit.entityId, Math.max(120, Math.floor(unit.maxHp / 2)), ['TRUE_DAMAGE', 'NON_DIRECT'], 1);
          }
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

      if (state.currentPhaseIndex < 3) {
        bossEntity.hp = 1;
        bossEntity.lifecycle = 'ALIVE';
        beginRetreat(state, bossEntity.entityId, ctx);
        return true;
      }

      clearDividers(ctx);
      state.phaseHp = 0;
      state.hp = 0;
      return false;
    },
  };

  return {
    contract,
    onInkPaintArea(state, center, radius, ctx) {
      if (state.stageState !== 'ENGAGED' || paradoxExplodedThisPhase) return false;
      const hitDivider = DIVIDER_YS.some((y) => Math.abs(center.y - y) <= radius);
      if (!hitDivider) return false;
      triggerParadoxCollapse(state, ctx);
      return true;
    },
    isInHealToTrueDmgRoom(state, pos) {
      if (state.stageState !== 'ENGAGED' || paradoxExplodedThisPhase) return false;
      const rooms = state.paradoxRooms ?? [];
      return rooms.some(
        (r) => !r.dividerErased && r.rule === 'HEAL_TO_TRUE_DMG' && pos.y >= r.yMin && pos.y < r.yMax,
      );
    },
  };
}
