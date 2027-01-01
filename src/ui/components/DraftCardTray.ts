import type { CardOption, HudViewModel, PlayerCommand, UiAnchorSlot } from '@/types';
import {
  DEPLOY_OVERHEAT_TAX_PER_STACK,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  REFRESH_DRAFT_ENERGY_COST,
} from '@/types';
import { UNIT_CONFIG_MAP } from '@/data';
import { createCharacterPortraitCanvas } from '../art';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface DragDropPreview {
  readonly unitId: string;
  readonly logicalX: number;
  readonly logicalY: number;
}

const SERIES_FRAME_COLORS: Readonly<Record<string, { border: string; glow: string; bg: string }>> = {
  A: { border: '#62e6d8', glow: 'rgba(98,230,216,0.28)', bg: 'linear-gradient(165deg,#182c42 0%,#0e1428 100%)' },
  B: { border: '#a78bfa', glow: 'rgba(167,139,250,0.32)', bg: 'linear-gradient(165deg,#2a1945 0%,#120d26 100%)' },
  C: { border: '#4be8a8', glow: 'rgba(75,232,168,0.28)', bg: 'linear-gradient(165deg,#12342c 0%,#0b1720 100%)' },
  D: { border: '#ff8a4c', glow: 'rgba(255,138,76,0.32)', bg: 'linear-gradient(165deg,#3f1f1c 0%,#190e1c 100%)' },
  E: { border: '#ffd166', glow: 'rgba(255,209,102,0.34)', bg: 'linear-gradient(165deg,#3b2e16 0%,#161124 100%)' },
};

export interface DraftCardTrayOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
  readonly onDragPreview?: (preview: DragDropPreview | null) => void;
  readonly onCardHover?: () => void;
}

const SLOT_ANCHORS: readonly UiAnchorSlot[] = ['CARD_SLOT_0', 'CARD_SLOT_1', 'CARD_SLOT_2'];
const SLOT_NORM_X: readonly number[] = [0.17, 0.5, 0.83];
const SLOT_NORM_Y = 0.822;
const MAX_CARD_SLOTS = 3;
const DISABLED_BORDER = '#4a4668';

interface CardNode {
  readonly root: HTMLDivElement;
  readonly iconWrap: HTMLDivElement;
  readonly titleEl: HTMLDivElement;
  readonly costBadgeEl: HTMLSpanElement;
  readonly subtitleEl: HTMLDivElement;
  readonly metaEl: HTMLDivElement;
  readonly dodgeEl: HTMLDivElement;
  readonly blackoutMaskEl: HTMLDivElement;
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

/** 归一化坐标（0 ~ 1）→ CSS 百分比字符串 */
function toPercentString(norm: number): string {
  const safe = Number.isFinite(norm) ? norm : 0;
  const clamped = Math.max(0, Math.min(1, safe));
  return `${Math.round(clamped * 1000) / 10}%`;
}

/**
 * 三选一卡牌槽与刷新按钮（暗调蓝紫玻璃温室 × 绯红故障像素风）：
 * - 在 hud.phase === 'DRAFT' 或（COMBAT 且 realTimeDeployEnabled === true）时常驻显示并可点击；
 * - DRAFT 点击派发 SELECT_CARD，COMBAT 实时派兵点击派发 DEPLOY_CARD；
 * - 每张卡片内嵌 createPixelIconCanvas 像素小头像与金色费用角标（card.cost），
 *   COMBAT 阶段能量不足时呈现灰态边框与半透明禁用视觉；
 * - 刷新按钮显示能量费用角标（hud.refreshEnergyCost，缺省 REFRESH_DRAFT_ENERGY_COST）；
 * - 保留 isBlackedOut / INK_BLACKOUT_CARD 墨水涂黑遮罩与 RUNAWAY_CARD 坐标驱动躲避。
 */
export class DraftCardTray {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly onDragPreview: ((preview: DragDropPreview | null) => void) | null;
  private readonly onCardHover: (() => void) | null;
  private readonly anchors = new Map<UiAnchorSlot, HTMLElement>();
  private readonly cardNodes = new Map<string, CardNode>();
  private readonly cardLayer: HTMLDivElement;
  private readonly refreshBtn: HTMLButtonElement;
  private readonly refreshLabelEl: HTMLSpanElement;
  private readonly refreshCostEl: HTMLSpanElement;
  private readonly previewPopoverEl: HTMLDivElement;
  private readonly previewTitleEl: HTMLDivElement;
  private readonly previewMetaEl: HTMLDivElement;
  private readonly previewDescEl: HTMLDivElement;
  private previewCardId: string | null = null;
  private longPressTimer: number | null = null;
  private latestHud: HudViewModel | null = null;
  private readonly handleWindowBlur = (): void => {
    this.clearTransientPreviews();
  };

  constructor(options: DraftCardTrayOptions) {
    this.onCommand = options.onCommand;
    this.onDragPreview = options.onDragPreview ?? null;
    this.onCardHover = options.onCardHover ?? null;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;pointer-events:none;font-family:${PIXEL_FONT_FAMILY};color:${C.text};`,
    );
    this.element.className = 'draft-card-tray';

    // 3 个固定卡槽锚点（供 UI_HIDDEN_AVATAR 挂载）
    SLOT_ANCHORS.forEach((slot, index) => {
      const anchor = createEl(
        'div',
        `position:absolute;left:${toPercentString(SLOT_NORM_X[index])};top:${toPercentString(SLOT_NORM_Y)};width:28%;height:14%;transform:translate(-50%,-50%);pointer-events:none;border-radius:0;`,
      );
      anchor.setAttribute('data-ui-anchor', slot);
      this.anchors.set(slot, anchor);
      this.element.append(anchor);
    });

    this.cardLayer = createEl('div', 'position:absolute;inset:0;pointer-events:none;');
    this.element.append(this.cardLayer);

    // 单卡悬停/长按简洁预览浮层（紧贴手牌上方、避开中央交战区、同时仅显示 1 张）
    this.previewPopoverEl = createEl(
      'div',
      `position:absolute;left:50%;bottom:25.8%;transform:translateX(-50%);width:88%;box-sizing:border-box;display:none;flex-direction:column;gap:3px;padding:7px 9px;background:rgba(12,9,26,0.96);border:1.5px solid ${C.gold};box-shadow:0 4px 16px rgba(0,0,0,0.82);pointer-events:none;z-index:16;`,
    );
    this.previewPopoverEl.className = 'draft-card-preview';
    this.previewTitleEl = createEl('div', `font-size:11px;font-weight:700;color:${C.gold};`, '');
    this.previewMetaEl = createEl('div', `font-size:9px;color:${C.cyan};`, '');
    this.previewDescEl = createEl(
      'div',
      `font-size:9.5px;line-height:1.38;color:${C.textDim};word-break:break-word;`,
      '',
    );
    this.previewPopoverEl.append(this.previewTitleEl, this.previewMetaEl, this.previewDescEl);
    this.element.append(this.previewPopoverEl);

    // 刷新卡池按钮：右移至手牌槽上方右侧净空区，绝不压盖我方底座水晶
    this.refreshBtn = createEl(
      'button',
      `position:absolute;right:8px;top:71.2%;transform:translateY(-50%);pointer-events:auto;display:flex;align-items:center;gap:5px;min-height:30px;padding:4px 10px;border-radius:0;border:2px solid ${C.cyan};background:${C.bgMid};color:${C.cyan};font-family:inherit;font-size:10px;font-weight:700;line-height:1.2;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};z-index:6;white-space:nowrap;`,
    );
    this.refreshBtn.type = 'button';
    this.refreshLabelEl = createEl('span', '', '刷新卡池');
    this.refreshCostEl = createEl(
      'span',
      `padding:0 4px;box-sizing:border-box;background:${C.gold};color:${C.bgDeep};border:1px solid ${C.bgDeep};font-size:9px;font-weight:700;font-variant-numeric:tabular-nums;`,
      `${REFRESH_DRAFT_ENERGY_COST}`,
    );
    this.refreshBtn.append(this.refreshLabelEl, this.refreshCostEl);
    this.refreshBtn.addEventListener('click', () => {
      this.clearTransientPreviews();
      const hud = this.latestHud;
      if (!hud) return;
      const isDraftPhase = hud.phase === 'DRAFT';
      const isRealtimeDeploy =
        (hud.phase === 'COMBAT' || hud.phase === 'PREP') && hud.realTimeDeployEnabled === true;
      if (!isDraftPhase && !isRealtimeDeploy) return;
      this.onCommand({ type: 'REFRESH_DRAFT', tick: hud.tick });
    });
    this.element.append(this.refreshBtn);
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.handleWindowBlur);
    }
  }

  /** 渲染一帧只读 HUD 视图模型中的三选一卡牌与诈骗状态 */
  render(hud: HudViewModel): void {
    this.latestHud = hud;

    const isDraftPhase = hud.phase === 'DRAFT';
    const isCombatDeploy =
      (hud.phase === 'COMBAT' || hud.phase === 'PREP') && hud.realTimeDeployEnabled === true;
    const trayActive = isDraftPhase || isCombatDeploy;

    // 刷新按钮：DRAFT 或战斗实时派兵阶段可见可点，并展示能量费用角标
    const refreshCost = hud.refreshEnergyCost ?? REFRESH_DRAFT_ENERGY_COST;
    setText(this.refreshCostEl, `${refreshCost}`);
    this.refreshBtn.disabled = !trayActive;
    this.refreshBtn.style.display = trayActive ? 'flex' : 'none';
    const deployEnergy = hud.player.deployEnergy ?? 0;
    const refreshInsufficient = isCombatDeploy && deployEnergy < refreshCost;
    this.refreshBtn.style.opacity = refreshInsufficient ? '0.5' : '1';
    this.refreshBtn.style.borderColor = refreshInsufficient ? DISABLED_BORDER : C.cyan;
    this.refreshBtn.style.color = refreshInsufficient ? C.textMuted : C.cyan;
    this.refreshBtn.style.cursor = trayActive ? 'pointer' : 'default';
    this.refreshCostEl.style.background = refreshInsufficient ? DISABLED_BORDER : C.gold;
    this.refreshCostEl.style.color = refreshInsufficient ? '#c9c6dd' : C.bgDeep;

    // 非 DRAFT / 非实时派兵阶段隐藏卡槽内容（锚点 DOM 始终保留）
    this.cardLayer.style.display = trayActive ? 'block' : 'none';
    const visibleCards = trayActive ? hud.draftCards.slice(0, MAX_CARD_SLOTS) : [];

    const seen = new Set<string>();
    visibleCards.forEach((card, index) => {
      let node = this.cardNodes.get(card.cardId);
      if (!node) {
        node = this.createCardNode(card);
        this.cardNodes.set(card.cardId, node);
        this.cardLayer.append(node.root);
      }
      seen.add(card.cardId);
      this.updateCardNode(node, card, index, hud, isCombatDeploy);
    });

    for (const [cardId, node] of this.cardNodes) {
      if (!seen.has(cardId)) {
        node.root.remove();
        this.cardNodes.delete(cardId);
      }
    }

    if (
      !trayActive ||
      (this.previewCardId !== null && !seen.has(this.previewCardId))
    ) {
      this.hideCardPreview();
      if (!trayActive) {
        this.onDragPreview?.(null);
      }
    }
  }

  /** 立即清理悬停预览、长按定时器与拖拽落点预览（防止失焦/切面板/出牌后残留） */
  clearTransientPreviews(): void {
    this.hideCardPreview();
    this.onDragPreview?.(null);
  }

  /** 暴露 CARD_SLOT_0 ~ CARD_SLOT_2 锚点 DOM */
  getAnchorElement(slot: UiAnchorSlot): HTMLElement | null {
    return this.anchors.get(slot) ?? null;
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    this.clearTransientPreviews();
    if (typeof window !== 'undefined') {
      window.removeEventListener('blur', this.handleWindowBlur);
    }
    this.cardNodes.clear();
    this.element.remove();
  }

  private clearLongPressTimer(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private showCardPreview(card: CardOption): void {
    const hud = this.latestHud;
    if (!hud || card.isBlackedOut) return;
    if (
      hud.activeScams.some(
        (scam) => scam.type === 'INK_BLACKOUT_CARD' && scam.cardId === card.cardId,
      )
    ) {
      return;
    }
    const unitCfg = card.unitId ? UNIT_CONFIG_MAP.get(card.unitId) : undefined;
    const tax = (hud.deployOverheatStacks ?? 0) * DEPLOY_OVERHEAT_TAX_PER_STACK;
    const effectiveCost = card.cost !== undefined ? card.cost + tax : undefined;
    this.previewCardId = card.cardId;
    setText(this.previewTitleEl, `${card.title} · ${card.subtitle}`);
    setText(
      this.previewMetaEl,
      effectiveCost !== undefined
        ? `部署费用 ${effectiveCost}${tax > 0 ? `（含过热 +${tax}）` : ''} · 战力 ${card.powerScore}`
        : `战力 ${card.powerScore}`,
    );
    setText(
      this.previewDescEl,
      unitCfg
        ? `${unitCfg.mechanismSummary}\n克制：${unitCfg.counterSummary}`
        : this.formatCardMeta(card),
    );
    this.previewPopoverEl.style.display = 'flex';
  }

  private hideCardPreview(): void {
    this.clearLongPressTimer();
    this.previewCardId = null;
    this.previewPopoverEl.style.display = 'none';
  }

  private createCardNode(card: CardOption): CardNode {
    const series = card.unitId ? card.unitId.charAt(0) : 'E';
    const theme = SERIES_FRAME_COLORS[series] ?? SERIES_FRAME_COLORS.E;
    const root = createEl(
      'div',
      `position:absolute;left:50%;top:78%;width:29%;min-height:116px;transform:translate(-50%,-50%);box-sizing:border-box;padding:6px 5px 5px;border-radius:5px;background:${theme.bg};border:1.5px solid ${theme.border};box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),inset 0 0 0 1px rgba(255,209,102,0.3),0 0 12px ${theme.glow},2px 3px 0 ${C.bgDeep};color:${C.text};pointer-events:auto;cursor:pointer;overflow:hidden;z-index:4;font-family:inherit;`,
    );
    root.className = 'draft-card';

    // 顶部系列能量色条
    const seriesBar = createEl(
      'div',
      `position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,transparent 0%,${theme.border} 30%,#fff4cc 50%,${theme.border} 70%,transparent 100%);pointer-events:none;`,
    );
    root.append(seriesBar);

    // 顶部：角色半身精绘特写 + 发光宝石能量费用角标
    const portraitRow = createEl('div', 'position:relative;display:flex;justify-content:center;');
    const iconWrap = createEl(
      'div',
      `width:100%;height:50px;box-sizing:border-box;background:${C.bgDeep};border:1px solid ${theme.border};border-radius:3px;display:flex;align-items:center;justify-content:center;overflow:hidden;`,
    );
    const portrait = createCharacterPortraitCanvas(card.spriteId ?? card.unitId ?? '', 46);
    iconWrap.append(portrait);

    const costBadgeEl = createEl(
      'span',
      `position:absolute;right:2px;top:2px;min-width:20px;padding:1px 4px;box-sizing:border-box;border-radius:10px;background:radial-gradient(circle at 30% 30%,#fff4c2 0%,${C.gold} 55%,#c47d14 100%);border:1.5px solid #090612;color:#120d22;font-size:10px;font-weight:700;line-height:1.15;text-align:center;box-shadow:0 0 8px rgba(255,209,102,0.65);font-variant-numeric:tabular-nums;`,
      '',
    );
    portraitRow.append(iconWrap, costBadgeEl);

    const titleEl = createEl(
      'div',
      `margin-top:4px;font-size:10px;font-weight:700;line-height:1.2;color:${C.text};text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:1px 1px 0 ${C.bgDeep};`,
      card.title,
    );
    const subtitleEl = createEl(
      'div',
      `margin-top:2px;font-size:8px;line-height:1.2;color:${theme.border};text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      card.subtitle,
    );
    const metaEl = createEl(
      'div',
      `margin-top:2px;font-size:8px;font-weight:700;color:${C.gold};text-align:center;font-variant-numeric:tabular-nums;`,
      '',
    );
    const dodgeEl = createEl(
      'div',
      `margin-top:2px;font-size:8px;font-weight:700;color:${C.crimson};text-align:center;display:none;`,
      '',
    );
    const blackoutMaskEl = createEl(
      'div',
      `position:absolute;inset:0;display:none;align-items:center;justify-content:center;text-align:center;padding:6px;box-sizing:border-box;background:repeating-linear-gradient(0deg,rgba(7,6,15,0.98) 0 6px,rgba(21,19,43,0.98) 6px 8px);color:${C.textDim};font-size:10px;font-weight:700;line-height:1.4;z-index:3;`,
      '墨水涂黑 · 盲选',
    );

    root.append(portraitRow, titleEl, subtitleEl, metaEl, dodgeEl, blackoutMaskEl);
    root.addEventListener('pointerenter', (ev) => {
      this.onCardHover?.();
      if (ev.pointerType === 'mouse') {
        this.showCardPreview(card);
      }
    });
    root.addEventListener('pointerleave', () => {
      if (this.previewCardId === card.cardId) {
        this.hideCardPreview();
      } else {
        this.clearLongPressTimer();
      }
    });

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let isDragging = false;

    const toLogical = (clientX: number, clientY: number): { x: number; y: number } | null => {
      const rect = this.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: Math.round(((clientX - rect.left) / rect.width) * LOGICAL_WIDTH),
        y: Math.round(((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT),
      };
    };

    root.addEventListener('pointerdown', (ev) => {
      const hud = this.latestHud;
      if (!hud) return;
      if (hud.phase !== 'DRAFT' && hud.phase !== 'COMBAT' && hud.phase !== 'PREP') return;
      pointerId = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      isDragging = false;
      if (ev.pointerType !== 'mouse' && typeof window !== 'undefined') {
        this.clearLongPressTimer();
        this.longPressTimer = window.setTimeout(() => {
          this.longPressTimer = null;
          if (!isDragging && pointerId === ev.pointerId) {
            this.showCardPreview(card);
          }
        }, 260);
      }
      try {
        root.setPointerCapture(ev.pointerId);
      } catch {
        // 忽略合成事件不支持 capture 的情况
      }
    });

    root.addEventListener('pointermove', (ev) => {
      if (pointerId !== ev.pointerId) return;
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (dist > 14 && card.unitId) {
        this.hideCardPreview();
        isDragging = true;
        root.classList.add('draft-card--dragging');
        const logical = toLogical(ev.clientX, ev.clientY);
        if (logical) {
          this.onDragPreview?.({
            unitId: card.unitId,
            logicalX: logical.x,
            logicalY: logical.y,
          });
        }
      }
    });

    const finishPointer = (ev: PointerEvent): void => {
      if (pointerId !== ev.pointerId) return;
      const wasDragging = isDragging;
      pointerId = null;
      isDragging = false;
      root.classList.remove('draft-card--dragging');
      this.hideCardPreview();
      if (wasDragging) {
        this.onDragPreview?.(null);
      }

      const hud = this.latestHud;
      if (!hud) return;
      if (hud.phase === 'DRAFT') {
        this.onCommand({ type: 'SELECT_CARD', cardId: card.cardId, tick: hud.tick });
      } else if (
        (hud.phase === 'COMBAT' || hud.phase === 'PREP') &&
        hud.realTimeDeployEnabled === true
      ) {
        const logical = wasDragging ? toLogical(ev.clientX, ev.clientY) : null;
        this.onCommand({
          type: 'DEPLOY_CARD',
          cardId: card.cardId,
          tick: hud.tick,
          ...(logical ? { deployX: logical.x, deployY: logical.y } : {}),
        });
      }
    };

    root.addEventListener('pointerup', finishPointer);
    root.addEventListener('pointercancel', () => {
      const wasDragging = isDragging;
      pointerId = null;
      isDragging = false;
      root.classList.remove('draft-card--dragging');
      this.hideCardPreview();
      if (wasDragging) {
        this.onDragPreview?.(null);
      }
    });
    return { root, iconWrap, titleEl, costBadgeEl, subtitleEl, metaEl, dodgeEl, blackoutMaskEl };
  }

  private updateCardNode(
    node: CardNode,
    card: CardOption,
    slotIndex: number,
    hud: HudViewModel,
    isCombatDeploy: boolean,
  ): void {
    setText(node.titleEl, card.title);
    setText(node.subtitleEl, card.subtitle);
    setText(node.metaEl, this.formatCardMeta(card));

    const overheatTax = (hud.deployOverheatStacks ?? 0) * DEPLOY_OVERHEAT_TAX_PER_STACK;
    const effectiveCost =
      card.cost !== undefined ? card.cost + overheatTax : undefined;

    // 发光宝石费用角标（过热时实时反映加税后的费用并变绯红提醒）
    if (effectiveCost !== undefined) {
      node.costBadgeEl.style.display = 'inline-block';
      setText(node.costBadgeEl, `${effectiveCost}`);
    } else {
      node.costBadgeEl.style.display = 'none';
    }

    // COMBAT 阶段能量不足：灰态边框 + 半透明禁用视觉（仅视觉，不修改任何战斗数值）
    const deployEnergy = hud.player.deployEnergy ?? 0;
    const insufficient =
      isCombatDeploy && effectiveCost !== undefined && effectiveCost > deployEnergy;

    const blackedOut =
      card.isBlackedOut ||
      hud.activeScams.some(
        (scam) => scam.type === 'INK_BLACKOUT_CARD' && scam.cardId === card.cardId,
      );
    node.blackoutMaskEl.style.display = blackedOut ? 'flex' : 'none';

    // RUNAWAY_CARD：严格使用事件给定的 nextNormX / nextNormY，组件内不做任何随机
    const runaway = hud.activeScams.find(
      (scam) => scam.type === 'RUNAWAY_CARD' && scam.cardId === card.cardId,
    );
    let normX = SLOT_NORM_X[Math.min(slotIndex, SLOT_NORM_X.length - 1)];
    let normY = SLOT_NORM_Y;
    let isRunaway = false;
    if (runaway && runaway.type === 'RUNAWAY_CARD') {
      normX = runaway.nextNormX;
      normY = runaway.nextNormY;
      isRunaway = true;
    }
    node.root.style.left = toPercentString(normX);
    node.root.style.top = toPercentString(normY);

    const series = card.unitId ? card.unitId.charAt(0) : 'E';
    const theme = SERIES_FRAME_COLORS[series] ?? SERIES_FRAME_COLORS.E;
    let borderColor: string = theme.border;
    if (isRunaway) borderColor = C.gold;
    else if (insufficient) borderColor = DISABLED_BORDER;
    node.root.style.borderColor = borderColor;
    node.root.style.zIndex = isRunaway ? '8' : '4';
    node.root.style.opacity = insufficient ? '0.52' : '1';
    node.root.style.cursor = insufficient ? 'not-allowed' : 'pointer';
    node.root.classList.toggle('draft-card--ready', !insufficient && !blackedOut);

    if (effectiveCost !== undefined) {
      node.costBadgeEl.style.background = insufficient
        ? DISABLED_BORDER
        : overheatTax > 0
          ? `linear-gradient(135deg,#ff4d6d,${C.gold})`
          : `radial-gradient(circle at 30% 30%,#fff4c2 0%,${C.gold} 55%,#c47d14 100%)`;
      node.costBadgeEl.style.color = insufficient ? '#c9c6dd' : '#120d22';
    }

    if (isRunaway) {
      const remainingDodges = Math.max(0, card.dodgeRemaining);
      node.dodgeEl.style.display = 'block';
      setText(
        node.dodgeEl,
        remainingDodges > 0 ? `长腿躲避中 · 还可躲 ${remainingDodges} 次` : '长腿躲避中',
      );
    } else {
      node.dodgeEl.style.display = 'none';
    }
  }

  private formatCardMeta(card: CardOption): string {
    if (card.actionType === 'DRAW_SYSTEM') {
      return card.systemId !== null ? `残缺系统 ${card.systemId}` : '残缺系统';
    }
    if (card.actionType === 'DOUBLE') {
      return `翻倍 +${card.spawnCount} · 战力 ${card.powerScore}`;
    }
    if (card.actionType === 'EVOLVE') {
      return `进化 · 战力 ${card.powerScore}`;
    }
    if (card.subtitle.includes('兵力')) {
      return `战力 ${card.powerScore}`;
    }
    return `兵力 +${card.spawnCount} · 战力 ${card.powerScore}`;
  }
}
