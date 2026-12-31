import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  DamageEvent,
  EntityId,
  NarrativeLogSummary,
  PlayerCommand,
  PowerPylonState,
  RuleContext,
  UiAnchorSlot,
  Vec2Int,
} from '@/types';
import { BPS_BASE, LOGICAL_WIDTH, REDLINE_WARNING_TICKS } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

export interface AbsoluteNumHooks {
  readonly grantPlayerEnergy: (amount: number) => void;
  readonly upsertUiPylonScam: (
    avatarEntityId: EntityId,
    slot: UiAnchorSlot,
    hp: number,
    maxHp: number,
    durationTicks: number,
  ) => void;
  readonly removeUiPylonScam: (avatarEntityId: EntityId) => void;
}

const PHASE_MAX_HPS: readonly [number, number, number] = [3600, 4200, 4800];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId, BossPhaseId] = ['P1', 'P2', 'P3'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const PYLON_HP = 500;
const UI_PYLON_HP = 3;
const ONE_PUNCH_INTERVAL_TICKS = 120;
const ONE_PUNCH_Y_LIMIT = 7800;

const REAR_PYLON_POS: readonly [Vec2Int, Vec2Int] = [
  { x: 2000, y: 3400 },
  { x: 7000, y: 3400 },
];

const FALLBACK_CONFIG: BossConfig = {
  id: 'BOSS_ABSOLUTE_NUM',
  name: '绝对数值体',
  subtitle: '零帧一拳',
  tier: 'CROSS_TIMELINE',
  inPhase1: false,
  maxHp: 12600,
  attack: 260,
  attackRange: 480,
  attackIntervalTicks: 30,
  moveSpeed: 40,
  collisionRadius: 520,
  baseDamage: 160,
  spriteId: 'BOSS_ABSOLUTE_NUM',
  startsUncoordinated: true,
  cosmicPenaltyRateBps: 3200,
  phases: ['P1', 'P2', 'P3'],
  mechanismSummary: '数值碾压失效反伤/夺舍/倒置/概念狙击；3 座底层供能桩全部摧毁后强制降级破防！',
  counterSummary: '派 E02 调频雷达扫出 3 座供能桩（后排 2 座可打或墨水切断，UI 边缘 1 座连点 3 次）。',
  params: {
    pylonCount: 3,
    pylonHpBps: 2000,
    crushHalfScreenBps: 5000,
    baseOnePunchDamage: 260,
  },
};

export interface AbsoluteNumController {
  readonly contract: BossContract;
  /** 供 E02 调频雷达扫描回调：扫描进度达到 50% 时显形 3 座隐藏底层供能桩 */
  onRadarScanProgress(state: BossRuntimeState, progressBps: number, ctx: RuleContext): void;
  /** 供 E01 墨水团回调：墨水涂抹已显形的后排供能桩可直接切断 */
  onInkPaintArea(state: BossRuntimeState, center: Vec2Int, radius: number, ctx: RuleContext): boolean;
}

/**
 * 【绝对数值体 · 零帧一拳】三阶段跨时间线终极 Boss：
 * - numericCrushActive = true 期间碾碎反伤/转移/因果债/概念狙击，常规伤害减伤 65%；
 * - 周期蓄力 30 ticks 后打出半屏重拳（y <= 7800）；
 * - 破局闭环：E02 扫出 3 座供能桩（2 座后排 STRUCTURE + 1 座 UI SPEED_BTN 化身），
 *   全毁后解除 numericCrushActive、剥除 UNCOORDINATED、眩晕 50 ticks 并直伤 45% phaseMaxHp；
 * - 严格继承 Phase 1.5 三阶段撤退幕间破窗演出。
 */
export function createBossAbsoluteNumController(hooks: AbsoluteNumHooks): AbsoluteNumController {
  const config = BOSS_CONFIG_MAP.get('BOSS_ABSOLUTE_NUM') ?? FALLBACK_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let pylonsRevealed = false;
  let nextPunchTick = 0;
  let punchWarningSent = false;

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

  function clearPylonEntities(state: BossRuntimeState, ctx: RuleContext): void {
    for (const pylon of state.powerPylons ?? []) {
      if (pylon.slot !== 'BATTLEFIELD_REAR') {
        hooks.removeUiPylonScam(pylon.pylonEntityId);
      }
      const entity = ctx.getEntity(pylon.pylonEntityId);
      if (entity && entity.lifecycle === 'ALIVE') {
        entity.hp = 0;
        entity.lifecycle = 'DEAD';
      }
    }
    state.powerPylons = [];
    pylonsRevealed = false;
  }

  function revealPylons(state: BossRuntimeState, ctx: RuleContext): void {
    if (pylonsRevealed) return;
    pylonsRevealed = true;
    const list: PowerPylonState[] = [];

    for (const pos of REAR_PYLON_POS) {
      const created = ctx.spawnUnit({
        unitId: 'D01_MINION',
        faction: 'ENEMY',
        pos: { x: pos.x, y: pos.y },
        count: 1,
        tierOverride: 'STRUCTURE',
      });
      for (const pylon of created) {
        pylon.maxHp = PYLON_HP;
        pylon.hp = PYLON_HP;
        pylon.attack = 0;
        pylon.moveSpeed = 0;
        pylon.powerScore = 150;
        pylon.customCounters.isPowerPylon = 1;
        list.push({
          pylonEntityId: pylon.entityId,
          slot: 'BATTLEFIELD_REAR',
          revealed: true,
          destroyed: false,
          hp: PYLON_HP,
          maxHp: PYLON_HP,
        });
      }
    }

    // 第 3 座供能桩隐藏在 UI 边缘 SPEED_BTN，受 REDACTION 豁免不误删
    const uiSpawn = ctx.spawnUnit({
      unitId: 'D01_MINION',
      faction: 'BOSS',
      pos: { x: 8000, y: 2600 },
      count: 1,
      tierOverride: 'AVATAR',
      layer: 'UI_OVERLAY',
      uiAnchorSlot: 'SPEED_BTN',
    });
    for (const uiPylon of uiSpawn) {
      uiPylon.maxHp = UI_PYLON_HP;
      uiPylon.hp = UI_PYLON_HP;
      uiPylon.attack = 0;
      uiPylon.moveSpeed = 0;
      uiPylon.customCounters.isPowerPylon = 1;
      list.push({
        pylonEntityId: uiPylon.entityId,
        slot: 'SPEED_BTN',
        revealed: true,
        destroyed: false,
        hp: UI_PYLON_HP,
        maxHp: UI_PYLON_HP,
      });
      hooks.upsertUiPylonScam(uiPylon.entityId, 'SPEED_BTN', UI_PYLON_HP, UI_PYLON_HP, -1);
    }

    state.powerPylons = list;
    ctx.emitVisualCue({
      type: 'COUNTER_BANNER',
      pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: 3400 },
      entityId: state.entityId,
      text: '【调频雷达显形！3 座底层供能桩已暴露（2 座后排 + 1 座右上按钮）！】',
      durationTicks: 46,
    });
  }

  function syncAndCheckPylonsDestroyed(state: BossRuntimeState, ctx: RuleContext): void {
    if (!pylonsRevealed || !state.numericCrushActive) return;
    const pylons = state.powerPylons ?? [];
    if (pylons.length === 0) return;

    const updated: PowerPylonState[] = [];
    let allDestroyed = true;
    for (const pylon of pylons) {
      const entity = ctx.getEntity(pylon.pylonEntityId);
      const hp = entity && entity.lifecycle === 'ALIVE' ? entity.hp : 0;
      const destroyed = pylon.destroyed || hp <= 0;
      if (!destroyed) allDestroyed = false;
      if (destroyed && pylon.slot !== 'BATTLEFIELD_REAR' && !pylon.destroyed) {
        hooks.removeUiPylonScam(pylon.pylonEntityId);
      }
      updated.push({ ...pylon, hp, destroyed });
    }
    state.powerPylons = updated;

    if (allDestroyed) {
      state.numericCrushActive = false;
      state.isUncoordinated = false;
      const bossEntity = ctx.getEntity(state.entityId);
      if (bossEntity && bossEntity.lifecycle === 'ALIVE') {
        ctx.removeStatus(bossEntity.entityId, 'UNCOORDINATED');
        ctx.applyStatus(bossEntity.entityId, {
          type: 'STUNNED',
          sourceEntityId: null,
          expiresTick: ctx.tick + 50,
          value: 1,
          stacks: 1,
        });
        const shatterDmg = Math.max(1, Math.floor((state.phaseMaxHp * 4500) / BPS_BASE));
        ctx.dispatchDamage(
          null,
          bossEntity.entityId,
          shatterDmg,
          ['TRUE_DAMAGE', 'SELF_DESTRUCT'],
          1,
        );
      }
      ctx.emitVisualCue({
        type: 'COUNTER_BANNER',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: ENGAGED_Y },
        entityId: state.entityId,
        text: '【供能桩全部切断！绝对数值碾碎解除 · Boss 降级破防！】',
        durationTicks: 48,
      });
    }
  }

  function spawnIntermissionGuards(phaseCleared: 1 | 2, ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups =
      phaseCleared === 1
        ? [
            { unitId: 'D01', count: 2 },
            { unitId: 'B01', count: 3 },
          ]
        : [
            { unitId: 'D02', count: 2 },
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
    clearPylonEntities(state, ctx);
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = cleared === 1 ? '贰 · 零帧重拳过载' : '叁 · 无硬直连拳终局';
    state.cutinText = cleared === 1 ? '一阶段击退！暂避穹顶' : '二阶段击退！供能核心沸腾';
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
          ? '【一阶段击退！绝对数值体退守穹顶 · 准备迎接二阶段！】'
          : '【二阶段击退！无硬直终局重拳即将降临！】',
      durationTicks: 46,
    });
  }

  const contract: BossContract = {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      pylonsRevealed = false;
      punchWarningSent = false;
      nextPunchTick = ctx.tick + ONE_PUNCH_INTERVAL_TICKS;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.isUncoordinated = true;
      state.coordinateProgressBps = 0;
      state.numericCrushActive = true;
      state.powerPylons = [];
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 零帧重拳过载';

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

      const banner = `《零号切面 · 数值碾压档案：历史胜场 ${narrativeLog.totalMatches}》`;
      state.chapterBannerText = banner;
      state.cutinText = '绝对数值体 · 零帧一拳';
      state.cutinSubtitle = '派 E02 雷达扫出 3 座隐藏供能桩，全毁即可解除机制碾碎！';
      state.cutinTicks = 34;

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
      });
    },

    onDamageIntercept(state: BossRuntimeState, event: DamageEvent, ctx: RuleContext): void {
      if (state.stageState !== 'ENGAGED' || !state.numericCrushActive || event.cancelled || event.amount <= 0) {
        return;
      }
      if (event.flags.has('REDLINE') || event.flags.has('SELF_DESTRUCT')) return;

      // 碾碎机制类伤害（反伤 / 转移 / 因果债 / 概念狙击）
      if (
        event.flags.has('REFLECTED') ||
        event.flags.has('TRANSFERRED') ||
        event.flags.has('CAUSAL_DEBT') ||
        event.flags.has('CONCEPT_SNIPE')
      ) {
        event.cancelled = true;
        event.cancelReason = 'NUMERIC_CRUSHED';
        const bossEntity = ctx.getEntity(state.entityId);
        if (bossEntity) {
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y - 120 },
            entityId: bossEntity.entityId,
            text: '[机制已被绝对数值碾碎]',
            durationTicks: 22,
          });
        }
        return;
      }

      // 常规直伤减伤 65%
      event.amount = Math.max(1, Math.floor((event.amount * 3500) / BPS_BASE));
    },

    onPlayerCommand(state: BossRuntimeState, cmd: PlayerCommand, ctx: RuleContext): boolean {
      if (cmd.type !== 'CLICK_UI_AVATAR') return false;
      const pylon = (state.powerPylons ?? []).find(
        (p) => p.pylonEntityId === cmd.avatarEntityId && p.slot !== 'BATTLEFIELD_REAR' && !p.destroyed,
      );
      if (!pylon) return false;
      const entity = ctx.getEntity(pylon.pylonEntityId);
      if (!entity || entity.lifecycle !== 'ALIVE') return false;

      entity.hp = Math.max(0, entity.hp - 1);
      if (entity.hp <= 0) {
        entity.lifecycle = 'DEAD';
        hooks.removeUiPylonScam(entity.entityId);
      } else {
        hooks.upsertUiPylonScam(
          entity.entityId,
          pylon.slot === 'BATTLEFIELD_REAR' ? 'SPEED_BTN' : pylon.slot,
          entity.hp,
          entity.maxHp,
          -1,
        );
      }
      syncAndCheckPylonsDestroyed(state, ctx);
      return true;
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
            nextIdx === 2 ? '二阶段进化 · 零帧重拳过载' : '三阶段觉醒 · 无硬直连拳终局';
          state.cutinSubtitle =
            nextIdx === 2
              ? '供能桩重置！再次使用 E02 雷达显形并切断！'
              : '终局连拳模式！拆掉供能桩破除绝对数值！';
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
          state.numericCrushActive = true;
          state.coordinateProgressBps = 0;
          pylonsRevealed = false;
          state.powerPylons = [];
          punchWarningSent = false;
          nextPunchTick = ctx.tick + ONE_PUNCH_INTERVAL_TICKS;
        }
        return;
      }

      // ENGAGED：检查供能桩是否全部被摧毁
      syncAndCheckPylonsDestroyed(state, ctx);

      // 蓄力半屏重拳（眩晕期间暂缓）
      if (!ctx.hasStatus(bossEntity, 'STUNNED')) {
        const remain = nextPunchTick - ctx.tick;
        if (remain <= REDLINE_WARNING_TICKS && remain > 0 && !punchWarningSent) {
          punchWarningSent = true;
          state.pendingRedlineTick = nextPunchTick;
          state.pendingRedlineReason = '零帧一拳蓄力！上半场单位即将遭半屏重击';
          ctx.emitVisualCue({
            type: 'REDLINE_WARNING',
            pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: ONE_PUNCH_Y_LIMIT },
            text: state.pendingRedlineReason,
            durationTicks: REDLINE_WARNING_TICKS,
          });
        }
        if (ctx.tick >= nextPunchTick) {
          punchWarningSent = false;
          state.pendingRedlineTick = null;
          state.pendingRedlineReason = null;
          nextPunchTick =
            ctx.tick + (state.currentPhaseIndex === 3 ? 80 : ONE_PUNCH_INTERVAL_TICKS);
          const punchDamage = config.params.baseOnePunchDamage ?? 260;
          for (const unit of ctx.getAliveEntities('PLAYER')) {
            if (unit.pos.y <= ONE_PUNCH_Y_LIMIT) {
              ctx.dispatchDamage(bossEntity.entityId, unit.entityId, punchDamage, ['AOE', 'NON_DIRECT'], 1);
            }
          }
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: ONE_PUNCH_Y_LIMIT - 400 },
            text: '零帧一拳！',
            durationTicks: 24,
          });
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

      clearPylonEntities(state, ctx);
      state.numericCrushActive = false;
      state.phaseHp = 0;
      state.hp = 0;
      return false;
    },
  };

  return {
    contract,
    onRadarScanProgress(state, progressBps, ctx) {
      if (state.stageState !== 'ENGAGED' || !state.numericCrushActive) return;
      if (progressBps >= 5000 && !pylonsRevealed) {
        revealPylons(state, ctx);
      }
    },
    onInkPaintArea(state, center, radius, ctx) {
      if (!pylonsRevealed || !state.numericCrushActive) return false;
      let hitAny = false;
      for (const pylon of state.powerPylons ?? []) {
        if (pylon.slot !== 'BATTLEFIELD_REAR' || pylon.destroyed) continue;
        const entity = ctx.getEntity(pylon.pylonEntityId);
        if (!entity || entity.lifecycle !== 'ALIVE') continue;
        const dx = entity.pos.x - center.x;
        const dy = entity.pos.y - center.y;
        if (dx * dx + dy * dy <= radius * radius) {
          entity.hp = 0;
          entity.lifecycle = 'DEAD';
          hitAny = true;
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: entity.pos.x, y: entity.pos.y },
            text: '墨水切断供能桩！',
            durationTicks: 24,
          });
        }
      }
      if (hitAny) {
        syncAndCheckPylonsDestroyed(state, ctx);
      }
      return hitAny;
    },
  };
}
