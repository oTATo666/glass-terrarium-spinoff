import type {
  BossConfig,
  BossContract,
  BossPhaseId,
  BossRuntimeState,
  DamageEvent,
  EntityId,
  NarrativeLogSummary,
  PlayerCommand,
  RuleContext,
  SoulAnchorState,
  SystemId,
  UiAnchorSlot,
} from '@/types';
import { BPS_BASE, LOGICAL_HEIGHT, LOGICAL_WIDTH } from '@/types';
import { BOSS_CONFIG_MAP } from '@/data';

const FALLBACK_HIVE_CONFIG: BossConfig = {
  id: 'BOSS_HIVE',
  name: '废案母巢',
  subtitle: '同步化身',
  tier: 'CROSS_TIMELINE',
  inPhase1: true,
  maxHp: 12000,
  attack: 220,
  attackRange: 480,
  attackIntervalTicks: 24,
  moveSpeed: 40,
  collisionRadius: 460,
  startsUncoordinated: true,
  cosmicPenaltyRateBps: 2500,
  phases: ['P1', 'P2', 'P3'],
  mechanismSummary: '三阶段撤退进化战（3500/4000/4500）：P1 茧壳护卫 → P2 裂壳同步化身 → P3 零号叙事觉醒。',
  counterSummary: 'P1 用 E02 雷达破除无坐标态；P2 点爆 3 个隐藏化身重创母巢；P3 把握幕间休整收官。',
  params: {
    guardianCount: 4,
    guardianScaleBps: 100000,
    soulAnchorDurationTicks: 200,
    reformWindowTicks: 160,
    hiddenAvatarCount: 3,
    avatarHpBps: 2500,
    rewindCooldownTicks: 60,
  },
};

export interface HiveHooks {
  readonly registerSoulAnchor: (anchor: Omit<SoulAnchorState, 'anchorId'>) => SoulAnchorState;
  readonly getOwnedSystemIds: () => readonly SystemId[];
  readonly banUnitForRound: (unitId: string) => void;
  readonly upsertUiAvatarScam: (
    avatarEntityId: number,
    slot: UiAnchorSlot,
    hp: number,
    maxHp: number,
    durationTicks: number,
  ) => void;
  readonly removeUiAvatarScam: (avatarEntityId: number) => void;
  readonly onHiveFullyDefeated: (bossEntityId: number) => void;
  readonly grantPlayerEnergy: (amount: number) => void;
}

const PHASE_MAX_HPS: readonly [number, number, number] = [3500, 4000, 4500];
const PHASE_IDS: readonly [BossPhaseId, BossPhaseId, BossPhaseId] = ['P1', 'P2', 'P3'];
const RETREAT_TICKS = 20;
const INTERMISSION_TICKS = 160;
const INTERMISSION_FAST_TICKS = 40;
const RETURN_TICKS = 20;
const ENGAGED_Y = 4200;
const DOME_Y = 2700;
const RETREAT_ENERGY_REFUND = 30;
const ANCHOR_INTERVAL_TICKS = 80;
const P3_ANCHOR_INTERVAL_TICKS = 55;

/**
 * 【废案母巢 · 同步化身】三阶段撤退进化灾厄 Boss：
 * - P1（壹 · 生物茧壳）：初始无坐标态（须 E02 照射破除）+ 4 名高血护卫 + 灵魂锚点；打空 3500 血撤退幕间 1。
 * - P2（贰 · 裂壳同步化身）：外露复眼与触须，刷出 3 个隐藏化身（战场边缘 + 2 个 UI 角落）；
 *   窗口内全破削去母巢 50% P2 血量，超时则免疫已装备系统；打空 4000 血撤退幕间 2。
 * - P3（叁 · 零号叙事觉醒）：金红叙事光翼，高频贴灵魂锚点；打空 4500 血正式击杀。
 */
export function createBossHiveContract(hooks: HiveHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_HIVE') ?? FALLBACK_HIVE_CONFIG;

  let stageTicksRemaining = 0;
  let guardEntityIds: EntityId[] = [];
  let fastForwarded = false;
  let avatarsResolvedForP2 = false;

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

  function clearAvatars(state: BossRuntimeState, ctx: RuleContext): void {
    for (const avatar of state.avatars) {
      if (avatar.slot !== 'BATTLEFIELD_EDGE') {
        hooks.removeUiAvatarScam(avatar.avatarEntityId);
      }
      const entity = ctx.getEntity(avatar.avatarEntityId);
      if (entity && entity.lifecycle !== 'DEAD' && entity.lifecycle !== 'ERASED') {
        entity.lifecycle = 'DEAD';
        entity.hp = 0;
      }
    }
    state.avatars = [];
    state.reformDeadlineTick = null;
  }

  function spawnIntermissionGuards(phaseCleared: 1 | 2, ctx: RuleContext): EntityId[] {
    const spawnedIds: EntityId[] = [];
    const groups =
      phaseCleared === 1
        ? [
            { unitId: 'B01', count: 4 },
            { unitId: 'C03', count: 4 },
          ]
        : [
            { unitId: 'D02', count: 2 },
            { unitId: 'B01', count: 3 },
            { unitId: 'C03', count: 5 },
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

  function spawnP2Avatars(state: BossRuntimeState, ctx: RuleContext): void {
    const windowTicks = config.params.reformWindowTicks ?? 160;
    const avatarHpBps = config.params.avatarHpBps ?? 2500;
    const avatarMaxHp = Math.max(100, Math.floor((PHASE_MAX_HPS[1] * avatarHpBps) / BPS_BASE));

    state.reformDeadlineTick = ctx.tick + windowTicks;
    state.avatars = [];
    avatarsResolvedForP2 = false;

    const edgeSpawned = ctx.spawnUnit({
      unitId: 'D01_MINION',
      faction: 'BOSS',
      pos: { x: 900, y: Math.floor(LOGICAL_HEIGHT * 0.45) },
      count: 1,
      tierOverride: 'AVATAR',
      layer: 'BATTLEFIELD',
    });

    for (const edge of edgeSpawned) {
      edge.maxHp = avatarMaxHp;
      edge.hp = avatarMaxHp;
      edge.attack = 0;
      edge.moveSpeed = 0;
      edge.collisionRadius = 260;
      state.avatars.push({
        avatarEntityId: edge.entityId,
        slot: 'BATTLEFIELD_EDGE',
        hp: edge.hp,
        maxHp: edge.maxHp,
        destroyed: false,
      });
    }

    const uiSlots: readonly UiAnchorSlot[] = ['CARD_SLOT_0', 'HP_BAR_CORNER'];
    for (const slot of uiSlots) {
      const uiCreated = ctx.spawnUnit({
        unitId: 'D01_MINION',
        faction: 'BOSS',
        pos: { x: Math.floor(LOGICAL_WIDTH / 2), y: Math.floor(LOGICAL_HEIGHT / 2) },
        count: 1,
        tierOverride: 'AVATAR',
        layer: 'UI_OVERLAY',
        uiAnchorSlot: slot,
      });
      for (const uiAvatar of uiCreated) {
        uiAvatar.maxHp = 2;
        uiAvatar.hp = 2;
        uiAvatar.attack = 0;
        uiAvatar.moveSpeed = 0;
        state.avatars.push({
          avatarEntityId: uiAvatar.entityId,
          slot,
          hp: uiAvatar.hp,
          maxHp: uiAvatar.maxHp,
          destroyed: false,
        });
        hooks.upsertUiAvatarScam(uiAvatar.entityId, slot, uiAvatar.hp, uiAvatar.maxHp, windowTicks);
      }
    }

    ctx.emitVisualCue({
      type: 'BOSS_CHAPTER_BANNER',
      text: '8 秒内点爆 3 个隐藏化身重创母巢！',
      durationTicks: 30,
    });
  }

  function activateEngagedPhase(state: BossRuntimeState, ctx: RuleContext): void {
    const bossEntity = ctx.getEntity(state.entityId);
    if (!bossEntity) return;
    ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');

    if (state.currentPhaseIndex === 2) {
      // 二阶段破壳解除无坐标态，并释放 3 个隐藏化身
      state.isUncoordinated = false;
      ctx.removeStatus(bossEntity.entityId, 'UNCOORDINATED');
      spawnP2Avatars(state, ctx);
    } else if (state.currentPhaseIndex === 3) {
      state.isUncoordinated = false;
      ctx.removeStatus(bossEntity.entityId, 'UNCOORDINATED');
      const p3Banner = '《叁 · 零号叙事觉醒》';
      state.chapterBannerText = p3Banner;
      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: p3Banner,
        durationTicks: 30,
      });
    }
  }

  function beginRetreat(state: BossRuntimeState, bossEntityId: EntityId, ctx: RuleContext): void {
    const cleared = state.currentPhaseIndex === 1 ? 1 : 2;
    clearAvatars(state, ctx);
    state.stageState = 'RETREATING';
    state.phaseHp = 0;
    state.hp = 0;
    stageTicksRemaining = RETREAT_TICKS;
    fastForwarded = false;
    state.intermissionTicksRemaining = INTERMISSION_TICKS;
    state.intermissionMaxTicks = INTERMISSION_TICKS;
    state.nextPhaseTitle = cleared === 1 ? '贰 · 裂壳同步化身' : '叁 · 零号叙事觉醒';
    state.cutinText = cleared === 1 ? '茧壳破裂！母巢暂退' : '复眼崩裂！零号觉醒';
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
          ? '【一阶段击退！母巢茧壳破裂退向穹顶 · 准备迎接同步化身！】'
          : '【二阶段击退！零号叙事光翼即将觉醒！】',
      durationTicks: 46,
    });
  }

  return {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      stageTicksRemaining = 0;
      guardEntityIds = [];
      fastForwarded = false;
      avatarsResolvedForP2 = false;

      applyPhaseHp(state, ctx, 1);
      state.stageState = 'ENGAGED';
      state.isUncoordinated = config.startsUncoordinated;
      state.coordinateProgressBps = 0;
      state.reformDeadlineTick = null;
      state.avatars = [];
      state.intermissionTicksRemaining = 0;
      state.intermissionMaxTicks = INTERMISSION_TICKS;
      state.nextPhaseTitle = '贰 · 裂壳同步化身';

      const bossEntity = ctx.getEntity(state.entityId);
      if (bossEntity && state.isUncoordinated) {
        ctx.applyStatus(bossEntity.entityId, {
          type: 'UNCOORDINATED',
          sourceEntityId: bossEntity.entityId,
          expiresTick: -1,
          value: 1,
          stacks: 1,
        });
      }

      const targetBan = narrativeLog.lastDeathCard ?? narrativeLog.mostUsedUnit;
      const attempt = Math.max(1, narrativeLog.consecutiveLossesToBoss + 1);
      const banner =
        targetBan !== null
          ? `《第 ${attempt} 次：你又想靠 ${targetBan} 偷鸡了》`
          : `《第 ${attempt} 次：废案母巢已读取你的操作日志》`;
      state.chapterBannerText = banner;
      state.cutinText = '壹 · 生物茧壳';
      state.cutinSubtitle = '无坐标态 · 先派 E02 调频雷达照射赋予坐标';
      state.cutinTicks = 36;

      if (targetBan !== null && !state.bannedUnitIds.includes(targetBan)) {
        state.bannedUnitIds.push(targetBan);
        hooks.banUnitForRound(targetBan);
      }

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 30,
      });

      const guardianCount = config.params.guardianCount ?? 4;
      const anchorPos = bossEntity ? bossEntity.pos : { x: Math.floor(LOGICAL_WIDTH / 2), y: 2600 };
      const offsets = [-1600, -550, 550, 1600];
      for (let i = 0; i < guardianCount; i += 1) {
        const offsetX = offsets[i % offsets.length];
        const created = ctx.spawnUnit({
          unitId: 'D01_MINION',
          faction: 'BOSS',
          pos: {
            x: Math.max(400, Math.min(LOGICAL_WIDTH - 400, anchorPos.x + offsetX)),
            y: anchorPos.y + 650,
          },
          count: 1,
          tierOverride: 'ELITE',
        });
        for (const guard of created) {
          guard.maxHp = 2200;
          guard.hp = 2200;
          guard.attack = 110;
          guard.collisionRadius = 260;
        }
      }

      const anchorDuration = config.params.soulAnchorDurationTicks ?? 200;
      hooks.registerSoulAnchor({
        targetEntityId: 'PLAYER_BASE',
        ownerFaction: 'BOSS',
        executionPos: { x: anchorPos.x, y: anchorPos.y + 400 },
        appliedTick: ctx.tick,
        expiresTick: ctx.tick + anchorDuration,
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
          state.cutinText = nextIdx === 2 ? '贰 · 裂壳同步化身' : '叁 · 零号叙事觉醒';
          state.cutinSubtitle = nextIdx === 2 ? '8 秒内点爆 3 个隐藏化身！' : '终局返场 · 高频灵魂锚点启动';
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

      // ENGAGED 状态：同步无坐标标记与当前阶段血量
      if (state.isUncoordinated && !ctx.hasStatus(bossEntity, 'UNCOORDINATED')) {
        state.isUncoordinated = false;
      }
      state.phaseHp = bossEntity.hp;
      state.hp = bossEntity.hp;

      // P1 / P3 周期给存活玩家单位贴灵魂锚点（眩晕期间暂缓）
      const anchorInterval =
        state.currentPhaseIndex === 3 ? P3_ANCHOR_INTERVAL_TICKS : ANCHOR_INTERVAL_TICKS;
      if (
        !ctx.hasStatus(bossEntity, 'STUNNED') &&
        (state.currentPhaseIndex === 1 || state.currentPhaseIndex === 3) &&
        ctx.tick > 0 &&
        ctx.tick % anchorInterval === 0
      ) {
        const playerUnits = ctx.getAliveEntities('PLAYER').filter((u) => u.layer === 'BATTLEFIELD');
        if (playerUnits.length > 0) {
          const picked = ctx.rng.pick(playerUnits);
          const duration = config.params.soulAnchorDurationTicks ?? 200;
          ctx.applyStatus(picked.entityId, {
            type: 'SOUL_ANCHORED',
            sourceEntityId: state.entityId,
            expiresTick: ctx.tick + duration,
            value: 1,
            stacks: 1,
          });
          hooks.registerSoulAnchor({
            targetEntityId: picked.entityId,
            ownerFaction: 'BOSS',
            executionPos: { x: bossEntity.pos.x, y: bossEntity.pos.y + 380 },
            appliedTick: ctx.tick,
            expiresTick: ctx.tick + duration,
          });
          ctx.emitVisualCue({
            type: 'ANCHOR_CHAIN',
            pos: { x: picked.pos.x, y: picked.pos.y },
            entityId: picked.entityId,
            text: '灵魂锚点！',
            durationTicks: 24,
          });
        }
      }

      // P2 同步化身窗口监控
      if (state.currentPhaseIndex === 2 && !avatarsResolvedForP2 && state.avatars.length > 0) {
        let allDestroyed = true;
        for (const avatar of state.avatars) {
          const entity = ctx.getEntity(avatar.avatarEntityId);
          if (!entity || entity.lifecycle === 'DEAD' || entity.lifecycle === 'ERASED' || entity.hp <= 0) {
            if (!avatar.destroyed) {
              const idx = state.avatars.indexOf(avatar);
              if (idx >= 0) state.avatars[idx] = { ...avatar, hp: 0, destroyed: true };
              if (avatar.slot !== 'BATTLEFIELD_EDGE') {
                hooks.removeUiAvatarScam(avatar.avatarEntityId);
              }
            }
          } else {
            allDestroyed = false;
            if (avatar.hp !== entity.hp) {
              const idx = state.avatars.indexOf(avatar);
              if (idx >= 0) state.avatars[idx] = { ...avatar, hp: entity.hp };
              if (avatar.slot !== 'BATTLEFIELD_EDGE') {
                const remain = Math.max(20, (state.reformDeadlineTick ?? ctx.tick + 20) - ctx.tick);
                hooks.upsertUiAvatarScam(
                  avatar.avatarEntityId,
                  avatar.slot,
                  entity.hp,
                  entity.maxHp,
                  remain,
                );
              }
            }
          }
        }

        if (allDestroyed) {
          avatarsResolvedForP2 = true;
          clearAvatars(state, ctx);
          const chunk = Math.floor(state.phaseMaxHp / 2);
          bossEntity.hp = Math.max(1, bossEntity.hp - chunk);
          state.phaseHp = bossEntity.hp;
          state.hp = bossEntity.hp;
          ctx.emitVisualCue({
            type: 'COUNTER_BANNER',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
            entityId: bossEntity.entityId,
            text: '【化身全破！母巢核心重创！】',
            durationTicks: 44,
          });
          return;
        }

        if (state.reformDeadlineTick !== null && ctx.tick >= state.reformDeadlineTick) {
          avatarsResolvedForP2 = true;
          clearAvatars(state, ctx);
          for (const sysId of hooks.getOwnedSystemIds()) {
            if (!state.immuneSystemIds.includes(sysId)) {
              state.immuneSystemIds.push(sysId);
            }
          }
          ctx.emitVisualCue({
            type: 'BOSS_CHAPTER_BANNER',
            text: '化身重组完成！母巢已免疫当前系统',
            durationTicks: 30,
          });
        }
      }
    },

    onBeforeDefeat(state: BossRuntimeState, ctx: RuleContext): boolean {
      // 若仍非最终阶段（理论上由 onDamageIntercept 先锁血拦截，此处作双重保底）
      if (state.currentPhaseIndex < state.maxPhases) {
        const bossEntity = ctx.getEntity(state.entityId);
        if (!bossEntity) return false;
        bossEntity.hp = 1;
        beginRetreat(state, bossEntity.entityId, ctx);
        return true;
      }
      clearAvatars(state, ctx);
      return false;
    },

    onPlayerCommand(state: BossRuntimeState, cmd: PlayerCommand, ctx: RuleContext): boolean {
      if (cmd.type !== 'CLICK_UI_AVATAR') return false;
      const avatar = state.avatars.find((item) => item.avatarEntityId === cmd.avatarEntityId);
      if (!avatar || avatar.destroyed) return false;

      const entity = ctx.getEntity(avatar.avatarEntityId);
      if (!entity || entity.lifecycle === 'DEAD' || entity.lifecycle === 'ERASED') {
        return false;
      }

      const clickDamage =
        avatar.slot === 'BATTLEFIELD_EDGE' ? Math.ceil(entity.maxHp / 2) : 1;
      entity.hp = Math.max(0, entity.hp - clickDamage);

      const idx = state.avatars.indexOf(avatar);
      if (entity.hp <= 0) {
        entity.lifecycle = 'DEAD';
        if (idx >= 0) state.avatars[idx] = { ...avatar, hp: 0, destroyed: true };
        if (avatar.slot !== 'BATTLEFIELD_EDGE') {
          hooks.removeUiAvatarScam(avatar.avatarEntityId);
        }
        ctx.emitVisualCue({
          type: 'TEXT_POP',
          pos: { x: entity.pos.x, y: entity.pos.y },
          text: '化身已击碎！',
          durationTicks: 24,
        });
      } else {
        if (idx >= 0) state.avatars[idx] = { ...avatar, hp: entity.hp };
        if (avatar.slot !== 'BATTLEFIELD_EDGE') {
          const remain = Math.max(20, (state.reformDeadlineTick ?? ctx.tick + 20) - ctx.tick);
          hooks.upsertUiAvatarScam(avatar.avatarEntityId, avatar.slot, entity.hp, entity.maxHp, remain);
        }
      }
      return true;
    },
  };
}
