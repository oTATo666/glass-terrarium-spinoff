import type { CardOption, HudViewModel, PlayerCommand, UiAnchorSlot } from '@/types';
import { REFRESH_DRAFT_ENERGY_COST } from '@/types';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C, createPixelIconCanvas } from './pixelCanvas';

export interface DraftCardTrayOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
}

const SLOT_ANCHORS: readonly UiAnchorSlot[] = ['CARD_SLOT_0', 'CARD_SLOT_1', 'CARD_SLOT_2'];
const SLOT_NORM_X: readonly number[] = [0.17, 0.5, 0.83];
const SLOT_NORM_Y = 0.835;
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
  private readonly anchors = new Map<UiAnchorSlot, HTMLElement>();
  private readonly cardNodes = new Map<string, CardNode>();
  private readonly cardLayer: HTMLDivElement;
  private readonly refreshBtn: HTMLButtonElement;
  private readonly refreshLabelEl: HTMLSpanElement;
  private readonly refreshCostEl: HTMLSpanElement;
  private latestHud: HudViewModel | null = null;

  constructor(options: DraftCardTrayOptions) {
    this.onCommand = options.onCommand;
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

    this.refreshBtn = createEl(
      'button',
      `position:absolute;left:50%;top:71%;transform:translate(-50%,-50%);pointer-events:auto;display:flex;align-items:center;gap:5px;padding:4px 10px;border-radius:0;border:2px solid ${C.cyan};background:${C.bgMid};color:${C.cyan};font-family:inherit;font-size:10px;font-weight:700;line-height:1.2;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};z-index:6;white-space:nowrap;`,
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
      const hud = this.latestHud;
      if (!hud) return;
      const isDraftPhase = hud.phase === 'DRAFT';
      const isRealtimeDeploy =
        (hud.phase === 'COMBAT' || hud.phase === 'PREP') && hud.realTimeDeployEnabled === true;
      if (!isDraftPhase && !isRealtimeDeploy) return;
      this.onCommand({ type: 'REFRESH_DRAFT', tick: hud.tick });
    });
    this.element.append(this.refreshBtn);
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
  }

  /** 暴露 CARD_SLOT_0 ~ CARD_SLOT_2 锚点 DOM */
  getAnchorElement(slot: UiAnchorSlot): HTMLElement | null {
    return this.anchors.get(slot) ?? null;
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    this.cardNodes.clear();
    this.element.remove();
  }

  private createCardNode(card: CardOption): CardNode {
    const root = createEl(
      'div',
      `position:absolute;left:50%;top:78%;width:28%;min-height:104px;transform:translate(-50%,-50%);box-sizing:border-box;padding:6px 6px 5px;border-radius:0;background:${C.bgMid};border:2px solid ${C.cyan};box-shadow:2px 2px 0 ${C.bgDeep};color:${C.text};pointer-events:auto;cursor:pointer;overflow:hidden;transition:left 0.16s linear,top 0.16s linear,border-color 0.12s linear,opacity 0.12s linear;z-index:4;font-family:inherit;`,
    );
    root.className = 'draft-card';

    const topRow = createEl('div', 'display:flex;align-items:flex-start;gap:4px;');
    const iconWrap = createEl(
      'div',
      `width:32px;height:32px;flex:none;box-sizing:border-box;background:${C.bgOuter};border:1px solid ${C.cyanDim};display:flex;align-items:center;justify-content:center;overflow:hidden;`,
    );
    const iconCanvas = createPixelIconCanvas(card.spriteId ?? card.unitId ?? '', 2);
    iconWrap.append(iconCanvas);

    const titleEl = createEl(
      'div',
      `flex:1;min-width:0;font-size:11px;font-weight:700;line-height:1.25;color:${C.cyan};word-break:break-all;text-shadow:1px 1px 0 ${C.bgDeep};`,
      card.title,
    );
    const costBadgeEl = createEl(
      'span',
      `flex:none;min-width:18px;padding:1px 4px;box-sizing:border-box;background:${C.gold};border:1px solid ${C.bgDeep};color:${C.bgDeep};font-size:10px;font-weight:700;line-height:1.2;text-align:center;box-shadow:1px 1px 0 ${C.bgDeep};font-variant-numeric:tabular-nums;`,
      '',
    );
    topRow.append(iconWrap, titleEl, costBadgeEl);

    const subtitleEl = createEl(
      'div',
      `margin-top:4px;font-size:9px;line-height:1.35;color:${C.textDim};`,
      card.subtitle,
    );
    const metaEl = createEl(
      'div',
      `margin-top:3px;font-size:9px;font-weight:700;color:${C.gold};font-variant-numeric:tabular-nums;`,
      '',
    );
    const dodgeEl = createEl(
      'div',
      `margin-top:2px;font-size:9px;font-weight:700;color:${C.crimson};display:none;`,
      '',
    );
    const blackoutMaskEl = createEl(
      'div',
      `position:absolute;inset:0;display:none;align-items:center;justify-content:center;text-align:center;padding:6px;box-sizing:border-box;background:repeating-linear-gradient(0deg,rgba(7,6,15,0.98) 0 6px,rgba(21,19,43,0.98) 6px 8px);color:${C.textDim};font-size:10px;font-weight:700;line-height:1.4;z-index:3;`,
      '墨水涂黑 · 盲选',
    );

    root.append(topRow, subtitleEl, metaEl, dodgeEl, blackoutMaskEl);
    root.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      if (hud.phase === 'DRAFT') {
        this.onCommand({ type: 'SELECT_CARD', cardId: card.cardId, tick: hud.tick });
      } else if (
        (hud.phase === 'COMBAT' || hud.phase === 'PREP') &&
        hud.realTimeDeployEnabled === true
      ) {
        this.onCommand({ type: 'DEPLOY_CARD', cardId: card.cardId, tick: hud.tick });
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

    // 金色费用角标
    if (card.cost !== undefined) {
      node.costBadgeEl.style.display = 'inline-block';
      setText(node.costBadgeEl, `${card.cost}`);
    } else {
      node.costBadgeEl.style.display = 'none';
    }

    // COMBAT 阶段能量不足：灰态边框 + 半透明禁用视觉（仅视觉，不修改任何战斗数值）
    const deployEnergy = hud.player.deployEnergy ?? 0;
    const insufficient =
      isCombatDeploy && card.cost !== undefined && card.cost > deployEnergy;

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

    let borderColor: string = C.cyan;
    if (isRunaway) borderColor = C.gold;
    else if (insufficient) borderColor = DISABLED_BORDER;
    node.root.style.borderColor = borderColor;
    node.root.style.zIndex = isRunaway ? '8' : '4';
    node.root.style.opacity = insufficient ? '0.55' : '1';
    node.root.style.filter = insufficient ? 'grayscale(0.85)' : 'none';
    node.root.style.cursor = insufficient ? 'not-allowed' : 'pointer';

    if (card.cost !== undefined) {
      node.costBadgeEl.style.background = insufficient ? DISABLED_BORDER : C.gold;
      node.costBadgeEl.style.color = insufficient ? '#c9c6dd' : C.bgDeep;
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
    return `兵力 +${card.spawnCount} · 战力 ${card.powerScore}`;
  }
}
