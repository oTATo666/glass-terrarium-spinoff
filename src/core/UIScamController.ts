import type {
  BossId,
  CardOption,
  EntityId,
  HudViewModel,
  PlayableFaction,
  SeededRNG,
  UIScamEvent,
  UIScamType,
  UiAnchorSlot,
} from '@/types';
import { TICK_RATE } from '@/types';
import { QUICK_PHRASES } from '@/data';

const RUNAWAY_MIN_X = 0.16;
const RUNAWAY_MAX_X = 0.84;
const RUNAWAY_MIN_Y = 0.70;
const RUNAWAY_MAX_Y = 0.81;

const RUNAWAY_MAX_DODGES = 2;
const FAKE_AD_MAX_DODGES = 1;
const FAKE_AD_DURATION_TICKS = 3 * TICK_RATE; // 60 ticks = 3s 自动关闭防软锁
const HP_SWAP_DURATION_TICKS = 5 * TICK_RATE; // 100 ticks = 5s
const SPEED_SCAM_DURATION_TICKS = 5 * TICK_RATE; // 100 ticks = 5s
const ANNOUNCE_DURATION_TICKS = 70; // 3.5s
const RUNAWAY_DURATION_TICKS = 160; // 8s
const BLACKOUT_DURATION_TICKS = 160; // 8s

function clampNorm(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * UI 诈骗劫持层状态机（纯 TS 确定性，零 DOM 依赖）。
 * 所有诈骗事件由核心基于 rng + tick 生成，渲染层只读消费。
 */
export class UIScamController {
  private readonly activeScams: UIScamEvent[] = [];
  private nextScamSeq = 1;
  private triggeredCountThisRound = 0;

  clearAll(): void {
    this.activeScams.length = 0;
  }

  resetSequence(): void {
    this.nextScamSeq = 1;
    this.triggeredCountThisRound = 0;
  }

  resetRoundCounter(): void {
    this.triggeredCountThisRound = 0;
  }

  getTriggeredCount(): number {
    return this.triggeredCountThisRound;
  }

  getActiveScams(): readonly UIScamEvent[] {
    return this.activeScams;
  }

  /** 移除过期诈骗事件；返回本帧刚过期的事件列表 */
  pruneExpired(currentTick: number): UIScamEvent[] {
    const expired: UIScamEvent[] = [];
    let writeIdx = 0;
    for (let i = 0; i < this.activeScams.length; i += 1) {
      const scam = this.activeScams[i];
      if (scam.durationTicks >= 0 && currentTick >= scam.startTick + scam.durationTicks) {
        expired.push(scam);
      } else {
        this.activeScams[writeIdx] = scam;
        writeIdx += 1;
      }
    }
    this.activeScams.length = writeIdx;
    return expired;
  }

  emitEvent(event: UIScamEvent): void {
    // 同一卡槽/化身/同类型假血条去重替换
    const idx = this.activeScams.findIndex((existing) => {
      if (existing.type !== event.type) return false;
      if (existing.type === 'UI_HIDDEN_AVATAR' && event.type === 'UI_HIDDEN_AVATAR') {
        return existing.avatarEntityId === event.avatarEntityId;
      }
      if (existing.type === 'RUNAWAY_CARD' && event.type === 'RUNAWAY_CARD') {
        return existing.cardId === event.cardId;
      }
      if (existing.type === 'INK_BLACKOUT_CARD' && event.type === 'INK_BLACKOUT_CARD') {
        return existing.cardId === event.cardId;
      }
      if (
        existing.type === 'HP_BAR_SWAP' ||
        existing.type === 'FAKE_EMPTY_BOSS_HP' ||
        existing.type === 'FAKE_AD_POPUP' ||
        existing.type === 'FAKE_SYSTEM_ANNOUNCEMENT' ||
        existing.type === 'UNILATERAL_SPEED_UP'
      ) {
        return true;
      }
      return existing.scamId === event.scamId;
    });

    if (idx >= 0) {
      this.activeScams[idx] = event;
    } else {
      this.activeScams.push(event);
    }
    this.triggeredCountThisRound += 1;
  }

  removeByType(type: UIScamType): void {
    let writeIdx = 0;
    for (let i = 0; i < this.activeScams.length; i += 1) {
      const scam = this.activeScams[i];
      if (scam.type !== type) {
        this.activeScams[writeIdx] = scam;
        writeIdx += 1;
      }
    }
    this.activeScams.length = writeIdx;
  }

  removeUiAvatar(avatarEntityId: EntityId): void {
    let writeIdx = 0;
    for (let i = 0; i < this.activeScams.length; i += 1) {
      const scam = this.activeScams[i];
      if (!(scam.type === 'UI_HIDDEN_AVATAR' && scam.avatarEntityId === avatarEntityId)) {
        this.activeScams[writeIdx] = scam;
        writeIdx += 1;
      }
    }
    this.activeScams.length = writeIdx;
  }

  dismissFakeAd(scamId: string): boolean {
    const idx = this.activeScams.findIndex(
      (scam) => scam.type === 'FAKE_AD_POPUP' && scam.scamId === scamId,
    );
    if (idx < 0) return false;
    this.activeScams.splice(idx, 1);
    return true;
  }

  hasActive(type: UIScamType): boolean {
    return this.activeScams.some((scam) => scam.type === type);
  }

  triggerHpBarSwap(tick: number): UIScamEvent {
    const event: UIScamEvent = {
      scamId: this.allocId('hp-swap'),
      type: 'HP_BAR_SWAP',
      startTick: tick,
      durationTicks: HP_SWAP_DURATION_TICKS,
      visualOnly: true,
    };
    this.emitEvent(event);
    return event;
  }

  triggerUnilateralSpeedUp(tick: number, targetFaction: PlayableFaction): UIScamEvent {
    const event: UIScamEvent = {
      scamId: this.allocId('unilateral-2x'),
      type: 'UNILATERAL_SPEED_UP',
      startTick: tick,
      durationTicks: SPEED_SCAM_DURATION_TICKS,
      targetFaction,
      speedMultiplierBps: 20000,
    };
    this.emitEvent(event);
    return event;
  }

  triggerFakeAd(tick: number, rng: SeededRNG): UIScamEvent {
    const pool = QUICK_PHRASES.filter((phrase) => phrase.category === 'FAKE_AD');
    const chosen = pool.length > 0 ? rng.pick(pool) : null;
    const event: UIScamEvent = {
      scamId: this.allocId('fake-ad'),
      type: 'FAKE_AD_POPUP',
      startTick: tick,
      durationTicks: FAKE_AD_DURATION_TICKS,
      title: chosen ? chosen.label : '假广告·系统维护',
      body: chosen ? chosen.text : '【假广告】纯整活假弹窗，3 秒后自动关闭。',
      closeDodgeMax: FAKE_AD_MAX_DODGES,
    };
    this.emitEvent(event);
    return event;
  }

  triggerFakeAnnouncement(tick: number, rng: SeededRNG, overrideText?: string): UIScamEvent {
    const pool = QUICK_PHRASES.filter((phrase) => phrase.category === 'FAKE_ANNOUNCE');
    const chosen = pool.length > 0 ? rng.pick(pool) : null;
    const event: UIScamEvent = {
      scamId: this.allocId('fake-announce'),
      type: 'FAKE_SYSTEM_ANNOUNCEMENT',
      startTick: tick,
      durationTicks: ANNOUNCE_DURATION_TICKS,
      text: overrideText ?? (chosen ? chosen.text : '【系统公告】检测到您过于顺风。'),
    };
    this.emitEvent(event);
    return event;
  }

  triggerBlackoutCard(tick: number, cardId: string): UIScamEvent {
    const event: UIScamEvent = {
      scamId: this.allocId('ink-blackout'),
      type: 'INK_BLACKOUT_CARD',
      startTick: tick,
      durationTicks: BLACKOUT_DURATION_TICKS,
      cardId,
    };
    this.emitEvent(event);
    return event;
  }

  triggerRunawayCard(tick: number, card: CardOption, rng: SeededRNG): { event: UIScamEvent; updatedCard: CardOption } {
    const nextNormX = this.pickSafeCoord(rng, RUNAWAY_MIN_X, RUNAWAY_MAX_X);
    const nextNormY = this.pickSafeCoord(rng, RUNAWAY_MIN_Y, RUNAWAY_MAX_Y);
    const dodgeRemaining =
      card.dodgeRemaining > 0 ? card.dodgeRemaining : RUNAWAY_MAX_DODGES;
    const event: UIScamEvent = {
      scamId: this.allocId('runaway'),
      type: 'RUNAWAY_CARD',
      startTick: tick,
      durationTicks: RUNAWAY_DURATION_TICKS,
      cardId: card.cardId,
      maxDodges: RUNAWAY_MAX_DODGES,
      nextNormX,
      nextNormY,
    };
    this.emitEvent(event);
    return {
      event,
      updatedCard: { ...card, dodgeRemaining },
    };
  }

  /**
   * 拦截玩家选牌指令：若该牌仍有逃跑躲避次数，消耗 1 次并计算新安全坐标，返回 intercepted = true。
   */
  interceptCardSelection(
    tick: number,
    card: CardOption,
    rng: SeededRNG,
  ): { intercepted: boolean; updatedCard: CardOption } {
    if (card.dodgeRemaining <= 0) {
      return { intercepted: false, updatedCard: card };
    }
    const nextDodgeRemaining = card.dodgeRemaining - 1;
    const nextNormX = this.pickSafeCoord(rng, RUNAWAY_MIN_X, RUNAWAY_MAX_X);
    const nextNormY = this.pickSafeCoord(rng, RUNAWAY_MIN_Y, RUNAWAY_MAX_Y);

    if (nextDodgeRemaining > 0) {
      this.emitEvent({
        scamId: this.allocId('runaway-move'),
        type: 'RUNAWAY_CARD',
        startTick: tick,
        durationTicks: RUNAWAY_DURATION_TICKS,
        cardId: card.cardId,
        maxDodges: RUNAWAY_MAX_DODGES,
        nextNormX,
        nextNormY,
      });
    } else {
      // 躲避次数已用尽：停留在安全区内供玩家顺利选中（防软锁）
      this.emitEvent({
        scamId: this.allocId('runaway-stop'),
        type: 'RUNAWAY_CARD',
        startTick: tick,
        durationTicks: RUNAWAY_DURATION_TICKS,
        cardId: card.cardId,
        maxDodges: RUNAWAY_MAX_DODGES,
        nextNormX,
        nextNormY,
      });
    }

    return {
      intercepted: true,
      updatedCard: { ...card, dodgeRemaining: nextDodgeRemaining },
    };
  }

  triggerFakeEmptyBossHp(tick: number, bossId: BossId, durationTicks = 120): UIScamEvent {
    const event: UIScamEvent = {
      scamId: this.allocId('fake-empty-boss'),
      type: 'FAKE_EMPTY_BOSS_HP',
      startTick: tick,
      durationTicks,
      bossId,
    };
    this.emitEvent(event);
    return event;
  }

  triggerCountdownTamper(tick: number, displayedSeconds: number, actualLockTicks: number): UIScamEvent {
    const event: UIScamEvent = {
      scamId: this.allocId('countdown-tamper'),
      type: 'COUNTDOWN_TAMPER',
      startTick: tick,
      durationTicks: Math.max(actualLockTicks, 20),
      displayedSeconds,
      actualLockTicks,
    };
    this.emitEvent(event);
    return event;
  }

  upsertUiHiddenAvatar(
    tick: number,
    avatarEntityId: EntityId,
    slot: UiAnchorSlot,
    hp: number,
    maxHp: number,
    durationTicks: number,
  ): UIScamEvent {
    const event: UIScamEvent = {
      scamId: `ui-avatar-${avatarEntityId}`,
      type: 'UI_HIDDEN_AVATAR',
      startTick: tick,
      durationTicks,
      avatarEntityId,
      slot,
      hp,
      maxHp,
    };
    this.emitEvent(event);
    return event;
  }

  /**
   * 仅在 HudViewModel 视图层应用视觉欺诈（绝不篡改真实战斗血量与兵力）。
   */
  applyToHudViewModel(baseHud: HudViewModel): HudViewModel {
    const isHpSwapped = this.hasActive('HP_BAR_SWAP');
    const hasFakeEmptyBoss = this.hasActive('FAKE_EMPTY_BOSS_HP');
    const countdownTamper = this.activeScams.find(
      (scam): scam is Extract<UIScamEvent, { type: 'COUNTDOWN_TAMPER' }> =>
        scam.type === 'COUNTDOWN_TAMPER',
    );

    const playerView = isHpSwapped
      ? {
          ...baseHud.player,
          hp: baseHud.enemy.hp,
          maxHp: baseHud.enemy.maxHp,
          unitCount: baseHud.enemy.unitCount,
        }
      : baseHud.player;

    const enemyView = isHpSwapped
      ? {
          ...baseHud.enemy,
          hp: baseHud.player.hp,
          maxHp: baseHud.player.maxHp,
          unitCount: baseHud.player.unitCount,
        }
      : baseHud.enemy;

    const bossDisplayedHp =
      hasFakeEmptyBoss && baseHud.bossName !== null ? 0 : baseHud.bossDisplayedHp;

    const draftCards = baseHud.draftCards.map((card) => {
      const blackedOut = this.activeScams.some(
        (scam) => scam.type === 'INK_BLACKOUT_CARD' && scam.cardId === card.cardId,
      );
      return blackedOut && !card.isBlackedOut ? { ...card, isBlackedOut: true } : card;
    });

    return {
      ...baseHud,
      player: playerView,
      enemy: enemyView,
      isHpSwapped,
      bossDisplayedHp,
      countdownDisplayedSec: countdownTamper
        ? countdownTamper.displayedSeconds
        : baseHud.countdownDisplayedSec,
      draftCards,
      activeScams: this.activeScams.slice(),
    };
  }

  private pickSafeCoord(rng: SeededRNG, min: number, max: number): number {
    const minInt = Math.round(min * 100);
    const maxInt = Math.round(max * 100);
    const raw = rng.nextInt(minInt, maxInt) / 100;
    return clampNorm(raw, min, max);
  }

  private allocId(prefix: string): string {
    const id = `${prefix}-${this.nextScamSeq}`;
    this.nextScamSeq += 1;
    return id;
  }
}
