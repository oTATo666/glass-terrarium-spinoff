import type {
  BattlePhase,
  HudSideView,
  HudViewModel,
  PlayerCommand,
  UiAnchorSlot,
} from '@/types';
import { PROSPERITY_MAX, TICK_RATE } from '@/types';

export interface PortraitHudOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
}

const PHASE_LABELS: Readonly<Record<BattlePhase, string>> = {
  PREP: '准备阶段',
  DRAFT: '选牌阶段',
  COMBAT: '战斗阶段',
  BOSS_INTERVENTION: 'Boss 介入',
  ROUND_RESULT: '回合结算',
  MATCH_END: '整局结束',
};

interface SideBarRefs {
  readonly root: HTMLDivElement;
  readonly label: HTMLSpanElement;
  readonly hearts: HTMLSpanElement;
  readonly unitCount: HTMLSpanElement;
  readonly hpText: HTMLSpanElement;
  readonly hpFill: HTMLDivElement;
  readonly prosperityValue: HTMLSpanElement;
  readonly prosperityFill: HTMLDivElement;
  readonly prosperityRow: HTMLDivElement;
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cssText: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = cssText;
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function clampPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  if (percent <= 0) return 0;
  if (percent >= 100) return 100;
  return Math.round(percent * 100) / 100;
}

function setWidthPercent(node: HTMLElement, percent: number): void {
  const next = `${clampPercent(percent)}%`;
  if (node.style.width !== next) node.style.width = next;
}

function ratioPercent(value: number, max: number): number {
  if (max <= 0) return 0;
  return (value * 100) / max;
}

function createSideBar(kind: 'enemy' | 'player'): SideBarRefs {
  const isEnemy = kind === 'enemy';
  const root = createEl(
    'div',
    isEnemy
      ? 'position:absolute;left:0;right:0;top:0;padding:6px 10px 8px;box-sizing:border-box;background:linear-gradient(180deg,rgba(32,12,14,0.88),rgba(32,12,14,0));pointer-events:none;'
      : 'position:absolute;left:0;right:0;bottom:0;padding:10px 10px 8px;box-sizing:border-box;background:linear-gradient(0deg,rgba(8,20,18,0.92),rgba(8,20,18,0));pointer-events:none;',
  );
  root.className = isEnemy ? 'hud-side hud-side--enemy' : 'hud-side hud-side--player';

  const row = createEl(
    'div',
    'display:flex;align-items:center;gap:8px;font-size:11px;line-height:1.2;',
  );
  const label = createEl(
    'span',
    isEnemy
      ? 'font-weight:700;color:#ffb3b3;white-space:nowrap;'
      : 'font-weight:700;color:#9ff2c8;white-space:nowrap;',
    '',
  );
  const hearts = createEl('span', 'color:#ffd0d8;white-space:nowrap;', '');
  const unitCount = createEl('span', 'color:#c9ddd8;white-space:nowrap;', '');
  row.append(label, hearts, unitCount);

  const hpTrack = createEl(
    'div',
    'margin-top:3px;height:10px;border-radius:999px;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.16);overflow:hidden;',
  );
  const hpFill = createEl(
    'div',
    isEnemy
      ? 'height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#ff7a7a,#ffb36b);transition:width 0.12s linear;'
      : 'height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#6fe3b6,#9fd6ff);transition:width 0.12s linear;',
  );
  hpTrack.append(hpFill);
  const hpText = createEl('div', 'margin-top:2px;font-size:10px;opacity:0.82;text-align:right;', '');

  const prosperityRow = createEl(
    'div',
    isEnemy
      ? 'display:flex;align-items:center;gap:6px;margin-top:4px;'
      : 'display:flex;align-items:center;gap:6px;margin-top:4px;pointer-events:auto;',
  );
  const prosperityLabel = createEl('span', 'font-size:10px;opacity:0.75;white-space:nowrap;', '顺境');
  const prosperityTrack = createEl(
    'div',
    'flex:1;height:8px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;',
  );
  const prosperityFill = createEl(
    'div',
    'height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#ffd76a,#ff7b5a);transition:width 0.12s linear;',
  );
  prosperityTrack.append(prosperityFill);
  const prosperityValue = createEl('span', 'font-size:10px;opacity:0.85;white-space:nowrap;', '');
  prosperityRow.append(prosperityLabel, prosperityTrack, prosperityValue);

  root.append(row, hpTrack, hpText, prosperityRow);

  return {
    root,
    label,
    hearts,
    unitCount,
    hpText,
    hpFill,
    prosperityValue,
    prosperityFill,
    prosperityRow,
  };
}

/**
 * 9:16 竖屏顶部/底部 HUD：
 * 双方血条、心数、兵力数、顺境值条、2 倍速按钮、Boss 血条、章节名横幅、即死红线预警条。
 * 按冻结契约：血条互换后的展示数值由核心写入 HudViewModel，本组件只读渲染，
 * 仅在 hud.isHpSwapped 为 true 时给出「视觉互换提示」，不计算任何战斗/概率/顺境数值。
 */
export class PortraitHud {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly anchors = new Map<UiAnchorSlot, HTMLElement>();
  private readonly enemyBar: SideBarRefs;
  private readonly playerBar: SideBarRefs;
  private readonly phaseEl: HTMLSpanElement;
  private readonly countdownEl: HTMLSpanElement;
  private readonly bossPanelEl: HTMLDivElement;
  private readonly bossNameEl: HTMLDivElement;
  private readonly bossHpFillEl: HTMLDivElement;
  private readonly bossHpTextEl: HTMLDivElement;
  private readonly chapterBannerEl: HTMLDivElement;
  private readonly redlineBarEl: HTMLDivElement;
  private readonly swapHintEl: HTMLDivElement;
  private readonly speedBtn: HTMLButtonElement;
  private latestHud: HudViewModel | null = null;

  constructor(options: PortraitHudOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      'position:absolute;inset:0;pointer-events:none;font-family:inherit;color:#e8f1ee;font-size:11px;line-height:1.3;',
    );
    this.element.className = 'portrait-hud';

    // 顶部（敌方）与底部（我方）血条区
    this.enemyBar = createSideBar('enemy');
    this.playerBar = createSideBar('player');
    this.element.append(this.enemyBar.root, this.playerBar.root);

    // 锚点：我方血条角落（供 UI_HIDDEN_AVATAR 挂载）
    const hpCornerAnchor = createEl(
      'div',
      'position:absolute;right:10px;top:-36px;width:34px;height:34px;box-sizing:border-box;border:1px dashed rgba(200,243,230,0.6);border-radius:9px;pointer-events:auto;',
    );
    hpCornerAnchor.setAttribute('data-ui-anchor', 'HP_BAR_CORNER');
    this.playerBar.root.append(hpCornerAnchor);
    this.anchors.set('HP_BAR_CORNER', hpCornerAnchor);

    // 锚点：我方顺境值条
    const prosperityRowEl = this.playerBar.prosperityRow;
    prosperityRowEl.setAttribute('data-ui-anchor', 'PROSPERITY_BAR');
    this.anchors.set('PROSPERITY_BAR', prosperityRowEl);

    // 顶部中央：回合/阶段 + 倒计时
    const centerInfo = createEl(
      'div',
      'position:absolute;left:50%;top:62px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:999px;background:rgba(10,22,20,0.8);border:1px solid rgba(154,214,198,0.28);font-size:10px;white-space:nowrap;',
    );
    this.phaseEl = createEl('span', 'color:#c8f3e6;font-weight:700;', '');
    this.countdownEl = createEl('span', 'color:#ffd76a;', '');
    centerInfo.append(this.phaseEl, this.countdownEl);
    this.element.append(centerInfo);

    // Boss 血条
    this.bossPanelEl = createEl(
      'div',
      'position:absolute;left:8%;right:8%;top:96px;display:none;box-sizing:border-box;padding:6px 10px;border-radius:10px;background:rgba(36,14,18,0.88);border:1px solid rgba(255,140,140,0.45);',
    );
    this.bossNameEl = createEl('div', 'font-size:12px;font-weight:700;color:#ffd0d0;', '');
    const bossHpTrack = createEl(
      'div',
      'margin-top:3px;height:9px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden;',
    );
    this.bossHpFillEl = createEl(
      'div',
      'height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#ff5f6d,#ffc371);transition:width 0.12s linear;',
    );
    bossHpTrack.append(this.bossHpFillEl);
    this.bossHpTextEl = createEl('div', 'margin-top:2px;font-size:10px;opacity:0.85;text-align:right;', '');
    this.bossPanelEl.append(this.bossNameEl, bossHpTrack, this.bossHpTextEl);
    this.element.append(this.bossPanelEl);

    // 章节名横幅
    this.chapterBannerEl = createEl(
      'div',
      'position:absolute;left:50%;top:19%;transform:translateX(-50%);width:86%;box-sizing:border-box;display:none;padding:8px 10px;border-radius:10px;background:rgba(38,14,10,0.88);border:1px solid rgba(255,196,120,0.6);color:#ffe9a8;font-size:14px;font-weight:700;text-align:center;',
    );
    this.element.append(this.chapterBannerEl);

    // 即死红线预警条
    this.redlineBarEl = createEl(
      'div',
      'position:absolute;left:50%;top:33%;transform:translateX(-50%);width:88%;box-sizing:border-box;display:none;padding:6px 10px;border-radius:8px;background:rgba(150,16,16,0.92);border:1px solid #ff8a8a;color:#ffffff;font-size:11px;font-weight:700;text-align:center;',
    );
    this.element.append(this.redlineBarEl);

    // 血条互换视觉提示
    this.swapHintEl = createEl(
      'div',
      'position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);display:none;padding:4px 10px;border-radius:999px;background:rgba(58,36,92,0.9);border:1px solid rgba(190,160,255,0.7);color:#e6dcff;font-size:10px;font-weight:700;white-space:nowrap;',
      '血条互换中（纯视觉提示）',
    );
    this.element.append(this.swapHintEl);

    // 2 倍速按钮（锚点：SPEED_BTN，外层用 div 包裹，避免 UI_HIDDEN_AVATAR 按钮嵌套按钮导致事件冒泡）
    const speedAnchor = createEl(
      'div',
      'position:absolute;right:8px;top:62px;pointer-events:auto;z-index:5;',
    );
    speedAnchor.setAttribute('data-ui-anchor', 'SPEED_BTN');
    this.speedBtn = createEl(
      'button',
      'display:block;padding:6px 10px;border-radius:8px;border:1px solid rgba(154,214,198,0.5);background:rgba(16,32,30,0.9);color:#c8f3e6;font-size:11px;font-weight:700;cursor:pointer;',
      '2x 加速：关',
    );
    this.speedBtn.type = 'button';
    this.speedBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'TOGGLE_SPEED', requested2x: !hud.speed2xActive, tick: hud.tick });
    });
    speedAnchor.append(this.speedBtn);
    this.element.append(speedAnchor);
    this.anchors.set('SPEED_BTN', speedAnchor);
  }

  /** 渲染一帧只读 HUD 视图模型 */
  render(hud: HudViewModel): void {
    this.latestHud = hud;

    this.renderSide(this.enemyBar, hud.enemy);
    this.renderSide(this.playerBar, hud.player);

    setText(this.phaseEl, `第 ${hud.round} 回合 · ${PHASE_LABELS[hud.phase]}`);
    setText(this.countdownEl, `倒计时 ${hud.countdownDisplayedSec}s`);

    if (hud.bossName !== null) {
      this.bossPanelEl.style.display = 'block';
      setText(this.bossNameEl, hud.bossName);
      setText(this.bossHpTextEl, `${hud.bossDisplayedHp}/${hud.bossMaxHp}`);
      setWidthPercent(this.bossHpFillEl, ratioPercent(hud.bossDisplayedHp, hud.bossMaxHp));
    } else {
      this.bossPanelEl.style.display = 'none';
    }

    if (hud.bossChapterBanner !== null) {
      this.chapterBannerEl.style.display = 'block';
      setText(this.chapterBannerEl, hud.bossChapterBanner);
    } else {
      this.chapterBannerEl.style.display = 'none';
    }

    if (hud.redlineWarningText !== null) {
      this.redlineBarEl.style.display = 'block';
      const remainingSec = Math.max(0, Math.ceil(hud.redlineWarningRemainingTicks / TICK_RATE));
      setText(
        this.redlineBarEl,
        `即死红线预警：${hud.redlineWarningText}（剩余 ${remainingSec}s）`,
      );
    } else {
      this.redlineBarEl.style.display = 'none';
    }

    // 血条互换期间不做剧透文字提示，仅切换 .hud-hp-swapped 供轻量视觉故障效果使用
    this.swapHintEl.style.display = 'none';
    this.element.classList.toggle('hud-hp-swapped', hud.isHpSwapped);

    setText(this.speedBtn, hud.speed2xActive ? '2x 加速：开' : '2x 加速：关');
    this.speedBtn.setAttribute('aria-pressed', hud.speed2xActive ? 'true' : 'false');
    this.speedBtn.style.background = hud.speed2xActive
      ? 'rgba(80,170,120,0.92)'
      : 'rgba(16,32,30,0.9)';
  }

  /** 暴露锚点 DOM（SPEED_BTN / HP_BAR_CORNER / PROSPERITY_BAR）供 UI_HIDDEN_AVATAR 挂载 */
  getAnchorElement(slot: UiAnchorSlot): HTMLElement | null {
    return this.anchors.get(slot) ?? null;
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    this.element.remove();
  }

  private renderSide(refs: SideBarRefs, side: HudSideView): void {
    setText(refs.label, side.label);
    setText(refs.hearts, `心 ×${side.hearts}`);
    setText(refs.unitCount, `兵力 ${side.unitCount}`);
    setText(refs.hpText, `${side.hp}/${side.maxHp}`);
    setWidthPercent(refs.hpFill, ratioPercent(side.hp, side.maxHp));
    setText(refs.prosperityValue, `${side.prosperity.value}/${PROSPERITY_MAX}`);
    setWidthPercent(refs.prosperityFill, ratioPercent(side.prosperity.value, PROSPERITY_MAX));
  }
}
