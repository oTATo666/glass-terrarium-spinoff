import type {
  BossConfig,
  BossContract,
  BossRuntimeState,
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
  mechanismSummary: 'P1 灵魂锚点 + P2 8 秒 3 化身（含 UI 角落）重组窗口 + P3 零号背刺。',
  counterSummary: '用 E02 调频过载雷达破除无坐标态，并在 8 秒内点爆全部化身。',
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
}

const ANCHOR_INTERVAL_TICKS = 80;

/**
 * 【废案母巢 · 同步化身】（跨时间线顶级灾厄 Boss）
 * - 初始自带 UNCOORDINATED 无坐标态，须 E02 调频过载雷达持续照射赋予坐标；
 * - P1：召唤 4 名护卫，周期给玩家单位及基地贴灵魂锚点（劫持复活落点）；
 * - P2：首次倒下开启 8 秒（160 ticks）重组窗口，同时刷出 3 个化身（1 个战场边缘 + 2 个 UI 角落）；
 *       全部摧毁则彻底击杀母巢，漏掉任意 1 个则满血复活并永久免疫窗口期内已装备的系统，转入 P3；
 * - P3：读取历史对局日志，弹出章节名横幅并封禁最常用主力。
 */
export function createBossHiveContract(hooks: HiveHooks): BossContract {
  const config = BOSS_CONFIG_MAP.get('BOSS_HIVE') ?? FALLBACK_HIVE_CONFIG;

  return {
    config,

    onEnter(state: BossRuntimeState, narrativeLog: NarrativeLogSummary, ctx: RuleContext): void {
      state.phase = 'P1';
      state.isUncoordinated = config.startsUncoordinated;
      state.coordinateProgressBps = 0;
      state.reformDeadlineTick = null;
      state.avatars = [];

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

      // 叙事层读日志：章节名横幅 + 封禁上次死前/最常用主力
      const targetBan = narrativeLog.lastDeathCard ?? narrativeLog.mostUsedUnit;
      const attempt = Math.max(1, narrativeLog.consecutiveLossesToBoss + 1);
      const banner =
        targetBan !== null
          ? `《第 ${attempt} 次：你又想靠 ${targetBan} 偷鸡了》`
          : `《第 ${attempt} 次：废案母巢已读取你的操作日志》`;
      state.chapterBannerText = banner;

      if (targetBan !== null && !state.bannedUnitIds.includes(targetBan)) {
        state.bannedUnitIds.push(targetBan);
        hooks.banUnitForRound(targetBan);
      }

      ctx.emitVisualCue({
        type: 'BOSS_CHAPTER_BANNER',
        text: banner,
        durationTicks: 100,
      });

      // P1：召唤 4 名护卫（使用 D01_MINION 高血量覆写模拟十倍体型护卫）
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

      // 开局立刻给基地挂 1 个灵魂锚点（可被玩家在结算时感知）
      const anchorDuration = config.params.soulAnchorDurationTicks ?? 200;
      hooks.registerSoulAnchor({
        targetEntityId: 'PLAYER_BASE',
        ownerFaction: 'BOSS',
        executionPos: { x: anchorPos.x, y: anchorPos.y + 400 },
        appliedTick: ctx.tick,
        expiresTick: ctx.tick + anchorDuration,
      });
    },

    onTick(state: BossRuntimeState, ctx: RuleContext): void {
      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return;

      // 同步无坐标状态标记
      if (state.isUncoordinated && !ctx.hasStatus(bossEntity, 'UNCOORDINATED')) {
        state.isUncoordinated = false;
      }

      // P1 / P3 周期给存活玩家单位贴灵魂锚点
      if (
        (state.phase === 'P1' || state.phase === 'P3') &&
        ctx.tick > 0 &&
        ctx.tick % ANCHOR_INTERVAL_TICKS === 0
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

      // P2 8 秒化身重组窗口监控
      if (state.phase === 'P2') {
        let allDestroyed = true;
        for (const avatar of state.avatars) {
          const entity = ctx.getEntity(avatar.avatarEntityId);
          if (!entity || entity.lifecycle === 'DEAD' || entity.lifecycle === 'ERASED' || entity.hp <= 0) {
            if (!avatar.destroyed) {
              const updated = { ...avatar, hp: 0, destroyed: true };
              const idx = state.avatars.indexOf(avatar);
              if (idx >= 0) state.avatars[idx] = updated;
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

        if (allDestroyed && state.avatars.length > 0) {
          // 全部化身在窗口期内被点爆：彻底击杀母巢
          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          bossEntity.hp = 0;
          bossEntity.lifecycle = 'DEAD';
          state.hp = 0;
          state.reformDeadlineTick = null;
          ctx.emitVisualCue({
            type: 'TEXT_POP',
            pos: { x: bossEntity.pos.x, y: bossEntity.pos.y },
            text: '化身全破！母巢崩溃！',
            durationTicks: 40,
          });
          hooks.onHiveFullyDefeated(bossEntity.entityId);
          return;
        }

        // 重组窗口超时：满血复活并免疫本窗口期内玩家拥有的全部系统，转入 P3
        if (state.reformDeadlineTick !== null && ctx.tick >= state.reformDeadlineTick) {
          for (const avatar of state.avatars) {
            if (!avatar.destroyed) {
              if (avatar.slot !== 'BATTLEFIELD_EDGE') {
                hooks.removeUiAvatarScam(avatar.avatarEntityId);
              }
              const avatarEntity = ctx.getEntity(avatar.avatarEntityId);
              if (avatarEntity) {
                avatarEntity.lifecycle = 'DEAD';
                avatarEntity.hp = 0;
              }
            }
          }
          state.avatars = [];
          state.reformDeadlineTick = null;
          state.phase = 'P3';

          ctx.removeStatus(bossEntity.entityId, 'INVINCIBLE');
          bossEntity.hp = bossEntity.maxHp;
          state.hp = bossEntity.maxHp;

          for (const sysId of hooks.getOwnedSystemIds()) {
            if (!state.immuneSystemIds.includes(sysId)) {
              state.immuneSystemIds.push(sysId);
            }
          }

          const p3Banner = '《零号背刺：母巢重组完成，已免疫你的系统》';
          state.chapterBannerText = p3Banner;
          ctx.emitVisualCue({
            type: 'BOSS_CHAPTER_BANNER',
            text: p3Banner,
            durationTicks: 90,
          });
        }
      }
    },

    onBeforeDefeat(state: BossRuntimeState, ctx: RuleContext): boolean {
      // 仅首次倒下（P1）进入 P2 分散化身重组窗口
      if (state.phase !== 'P1') return false;

      const bossEntity = ctx.getEntity(state.entityId);
      if (!bossEntity) return false;

      const windowTicks = config.params.reformWindowTicks ?? 160;
      const avatarHpBps = config.params.avatarHpBps ?? 2500;
      const avatarMaxHp = Math.max(100, Math.floor((bossEntity.maxHp * avatarHpBps) / BPS_BASE));

      state.phase = 'P2';
      state.reformDeadlineTick = ctx.tick + windowTicks;
      bossEntity.hp = 1;
      state.hp = 1;

      ctx.applyStatus(bossEntity.entityId, {
        type: 'INVINCIBLE',
        sourceEntityId: bossEntity.entityId,
        expiresTick: ctx.tick + windowTicks + 20,
        value: 1,
        stacks: 1,
      });

      // 生成 3 个隐藏化身：1 个战场边缘 + 2 个 UI 角落槽位
      const edgeSpawned = ctx.spawnUnit({
        unitId: 'D01_MINION',
        faction: 'BOSS',
        pos: { x: 900, y: Math.floor(LOGICAL_HEIGHT * 0.45) },
        count: 1,
        tierOverride: 'AVATAR',
        layer: 'BATTLEFIELD',
      });

      const uiSlots: readonly UiAnchorSlot[] = ['CARD_SLOT_0', 'HP_BAR_CORNER'];
      state.avatars = [];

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
          uiAvatar.maxHp = 2; // UI 化身点 2 下必爆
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
        text: '8 秒内点爆 3 个隐藏化身（含 UI 角落）！',
        durationTicks: 80,
      });

      return true;
    },

    onPlayerCommand(state: BossRuntimeState, cmd: PlayerCommand, ctx: RuleContext): boolean {
      if (cmd.type !== 'CLICK_UI_AVATAR') return false;
      const avatar = state.avatars.find((item) => item.avatarEntityId === cmd.avatarEntityId);
      if (!avatar || avatar.destroyed) return false;

      const entity = ctx.getEntity(avatar.avatarEntityId);
      if (!entity || entity.lifecycle === 'DEAD' || entity.lifecycle === 'ERASED') {
        return false;
      }

      // 每次点击造成至少半血伤害（UI 化身 2 次必爆，战场边缘化身也允许手点加速破除）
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
