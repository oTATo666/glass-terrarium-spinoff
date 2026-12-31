import type {
  RouletteChamberSlotState,
  RouletteOutcomeTone,
  RouletteShell,
  RouletteViewModel,
  SeededRNG,
} from '@/types';
import {
  ROULETTE_CHAMBER_COUNT,
  ROULETTE_COOLDOWN_TICKS,
  ROULETTE_RELOAD_TICKS,
} from '@/types';
import { createSeededRng } from './SeededRng';

export interface RoulettePullResult {
  readonly ok: boolean;
  readonly shell?: RouletteShell;
  readonly sawedOff?: boolean;
  readonly magazineEmptied?: boolean;
}

export interface RoulettePeekResult {
  readonly ok: boolean;
  readonly shell?: RouletteShell;
}

/**
 * 恶魔左轮（琉璃俄罗斯轮盘）纯 TS 确定性核心。
 * - 拥有独立隔离的 SeededRNG 实例，绝不消耗 BattleEngine 主 RNG 流（确保既有 128 条单测零漂移）；
 * - 严禁 Math.random() / Date.now() / performance.now()；
 * - 未开火且未被偷看的弹仓在视图模型中始终返回 'UNKNOWN'，防止剧透作弊。
 */
export class RevolverRoulette {
  private rng: SeededRNG;
  private magazineIndex = 0;
  private chambers: RouletteShell[] = [];
  private spent: (RouletteShell | null)[] = [];
  private currentIndex = 0;
  private peekedCurrent: RouletteShell | null = null;
  private sawedOffActive = false;
  private peekUsesRemaining = 1;
  private sawUsesRemaining = 1;
  private spinUsesRemaining = 2;
  private cooldownUntilTick = 0;
  private reloadReadyTick = 0;
  private lastOutcomeText: string | null = null;
  private lastOutcomeTone: RouletteOutcomeTone = 'NEUTRAL';
  private lastActionTick = 0;
  private streakCount = 0;

  constructor(baseSeed = 20261226) {
    this.rng = createSeededRng(this.deriveSeed(baseSeed, 1));
    this.loadFreshMagazine(0);
  }

  private deriveSeed(baseSeed: number, round: number): number {
    return ((baseSeed ^ 0x6b2f91a5 ^ Math.imul(round, 2654435761)) >>> 0) || 1;
  }

  resetForRound(baseSeed: number, round: number): void {
    this.rng = createSeededRng(this.deriveSeed(baseSeed, round));
    this.magazineIndex = 0;
    this.cooldownUntilTick = 0;
    this.reloadReadyTick = 0;
    this.lastOutcomeText = null;
    this.lastOutcomeTone = 'NEUTRAL';
    this.lastActionTick = 0;
    this.streakCount = 0;
    this.loadFreshMagazine(0);
  }

  loadFreshMagazine(_currentTick: number): void {
    const liveCount = this.rng.nextInt(2, 3);
    const shells: RouletteShell[] = [];
    for (let i = 0; i < ROULETTE_CHAMBER_COUNT; i += 1) {
      shells.push(i < liveCount ? 'LIVE' : 'BLANK');
    }
    this.chambers = this.rng.shuffle(shells);
    this.spent = new Array<RouletteShell | null>(ROULETTE_CHAMBER_COUNT).fill(null);
    this.currentIndex = 0;
    this.peekedCurrent = null;
    this.sawedOffActive = false;
    this.peekUsesRemaining = 1;
    this.sawUsesRemaining = 1;
    this.spinUsesRemaining = 2;
    this.reloadReadyTick = 0;
    this.magazineIndex += 1;
  }

  tickUpdate(currentTick: number): void {
    if (
      this.currentIndex >= ROULETTE_CHAMBER_COUNT &&
      this.reloadReadyTick > 0 &&
      currentTick >= this.reloadReadyTick
    ) {
      this.loadFreshMagazine(currentTick);
      this.lastOutcomeText = `♻ 第 ${this.magazineIndex} 弹匣已装填，道具已刷新！`;
      this.lastOutcomeTone = 'NEUTRAL';
      this.lastActionTick = currentTick;
    }
  }

  peek(currentTick: number): RoulettePeekResult {
    if (
      this.currentIndex >= ROULETTE_CHAMBER_COUNT ||
      this.peekUsesRemaining <= 0 ||
      this.peekedCurrent !== null
    ) {
      return { ok: false };
    }
    this.peekUsesRemaining -= 1;
    const shell = this.chambers[this.currentIndex];
    this.peekedCurrent = shell;
    this.lastOutcomeText =
      shell === 'LIVE'
        ? '🔍 偷看膛内：当前是 🔴 实弹！推荐【锯管轰击敌方】'
        : '🔍 偷看膛内：当前是 ⚪ 空包弹！推荐【对己开火】白嫖 +55 能量！';
    this.lastOutcomeTone = shell === 'LIVE' ? 'DANGER' : 'BLANK';
    this.lastActionTick = currentTick;
    return { ok: true, shell };
  }

  saw(currentTick: number): boolean {
    if (
      this.currentIndex >= ROULETTE_CHAMBER_COUNT ||
      this.sawUsesRemaining <= 0 ||
      this.sawedOffActive
    ) {
      return false;
    }
    this.sawUsesRemaining -= 1;
    this.sawedOffActive = true;
    this.lastOutcomeText = '🪚 已锯短枪管！下一发实弹伤害×2（对己空包返能升至 +70）';
    this.lastOutcomeTone = 'DANGER';
    this.lastActionTick = currentTick;
    return true;
  }

  spin(currentTick: number): boolean {
    if (
      this.currentIndex >= ROULETTE_CHAMBER_COUNT ||
      this.spinUsesRemaining <= 0 ||
      currentTick < this.cooldownUntilTick
    ) {
      return false;
    }
    this.spinUsesRemaining -= 1;
    const remaining = this.chambers.slice(this.currentIndex);
    const shuffled = this.rng.shuffle(remaining);
    for (let i = 0; i < shuffled.length; i += 1) {
      this.chambers[this.currentIndex + i] = shuffled[i];
    }
    this.peekedCurrent = null;
    this.cooldownUntilTick = currentTick + 8;
    this.lastOutcomeText = '🔄 转轮已重新洗膛，当前弹种位置已打乱！';
    this.lastOutcomeTone = 'NEUTRAL';
    this.lastActionTick = currentTick;
    return true;
  }

  pullTrigger(currentTick: number): RoulettePullResult {
    if (
      this.currentIndex >= ROULETTE_CHAMBER_COUNT ||
      currentTick < this.cooldownUntilTick
    ) {
      return { ok: false };
    }
    const shell = this.chambers[this.currentIndex];
    const wasSawedOff = this.sawedOffActive;
    this.spent[this.currentIndex] = shell;
    this.currentIndex += 1;
    this.sawedOffActive = false;
    this.peekedCurrent = null;
    this.cooldownUntilTick = currentTick + ROULETTE_COOLDOWN_TICKS;

    let magazineEmptied = false;
    if (this.currentIndex >= ROULETTE_CHAMBER_COUNT) {
      this.reloadReadyTick = currentTick + ROULETTE_RELOAD_TICKS;
      magazineEmptied = true;
    }
    return { ok: true, shell, sawedOff: wasSawedOff, magazineEmptied };
  }

  manualReload(currentTick: number): boolean {
    if (currentTick < this.cooldownUntilTick) {
      return false;
    }
    if (this.currentIndex < 3 && this.currentIndex < ROULETTE_CHAMBER_COUNT) {
      return false;
    }
    this.loadFreshMagazine(currentTick);
    this.cooldownUntilTick = currentTick + 8;
    this.lastOutcomeText = `♻ 手动换弹完成！第 ${this.magazineIndex} 弹匣已上膛！`;
    this.lastOutcomeTone = 'NEUTRAL';
    this.lastActionTick = currentTick;
    return true;
  }

  recordOutcome(
    text: string,
    tone: RouletteOutcomeTone,
    tick: number,
    streakOp: 'INC' | 'RESET' | 'KEEP',
  ): void {
    this.lastOutcomeText = text;
    this.lastOutcomeTone = tone;
    this.lastActionTick = tick;
    if (streakOp === 'INC') {
      this.streakCount += 1;
    } else if (streakOp === 'RESET') {
      this.streakCount = 0;
    }
  }

  getViewModel(currentTick: number): RouletteViewModel {
    let liveRemaining = 0;
    let blankRemaining = 0;
    const chamberViews: RouletteChamberSlotState[] = [];

    for (let i = 0; i < ROULETTE_CHAMBER_COUNT; i += 1) {
      const spentShell = this.spent[i];
      if (spentShell === 'LIVE') {
        chamberViews.push('SPENT_LIVE');
      } else if (spentShell === 'BLANK') {
        chamberViews.push('SPENT_BLANK');
      } else {
        if (this.chambers[i] === 'LIVE') liveRemaining += 1;
        else blankRemaining += 1;

        if (i === this.currentIndex && this.peekedCurrent === 'LIVE') {
          chamberViews.push('PEEKED_LIVE');
        } else if (i === this.currentIndex && this.peekedCurrent === 'BLANK') {
          chamberViews.push('PEEKED_BLANK');
        } else {
          chamberViews.push('UNKNOWN');
        }
      }
    }

    return {
      magazineIndex: this.magazineIndex,
      chambers: chamberViews,
      currentIndex: this.currentIndex,
      liveRemaining,
      blankRemaining,
      sawedOffActive: this.sawedOffActive,
      peekUsesRemaining: this.peekUsesRemaining,
      sawUsesRemaining: this.sawUsesRemaining,
      spinUsesRemaining: this.spinUsesRemaining,
      cooldownTicks: Math.max(0, this.cooldownUntilTick - currentTick),
      reloadTicksRemaining:
        this.currentIndex >= ROULETTE_CHAMBER_COUNT
          ? Math.max(0, this.reloadReadyTick - currentTick)
          : 0,
      lastOutcomeText: this.lastOutcomeText,
      lastOutcomeTone: this.lastOutcomeTone,
      lastActionTick: this.lastActionTick,
      streakCount: this.streakCount,
    };
  }
}
