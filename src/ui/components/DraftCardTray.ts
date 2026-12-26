import type { CardOption, HudViewModel, PlayerCommand, UiAnchorSlot } from '@/types';

export interface DraftCardTrayOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
}

const SLOT_ANCHORS: readonly UiAnchorSlot[] = ['CARD_SLOT_0', 'CARD_SLOT_1', 'CARD_SLOT_2'];
const SLOT_NORM_X: readonly number[] = [0.17, 0.5, 0.83];
const SLOT_NORM_Y = 0.78;
const MAX_CARD_SLOTS = 3;

interface CardNode {
  readonly root: HTMLDivElement;
  readonly titleEl: HTMLDivElement;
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
 * 三选一卡牌槽与刷新按钮：
 * - 渲染 hud.draftCards（最多 3 槽）并暴露 CARD_SLOT_0 ~ CARD_SLOT_2 锚点 DOM；
 * - 支持 isBlackedOut / INK_BLACKOUT_CARD 墨水涂黑盲选遮罩；
 * - 支持 RUNAWAY_CARD：严格按事件给定的 nextNormX / nextNormY 平移躲避，组件内绝不自行随机。
 */
export class DraftCardTray {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly anchors = new Map<UiAnchorSlot, HTMLElement>();
  private readonly cardNodes = new Map<string, CardNode>();
  private readonly cardLayer: HTMLDivElement;
  private readonly refreshBtn: HTMLButtonElement;
  private latestHud: HudViewModel | null = null;

  constructor(options: DraftCardTrayOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      'position:absolute;inset:0;pointer-events:none;font-family:inherit;color:#e8f1ee;',
    );
    this.element.className = 'draft-card-tray';

    // 3 个固定卡槽锚点（供 UI_HIDDEN_AVATAR 挂载）
    SLOT_ANCHORS.forEach((slot, index) => {
      const anchor = createEl(
        'div',
        `position:absolute;left:${toPercentString(SLOT_NORM_X[index])};top:${toPercentString(SLOT_NORM_Y)};width:27%;height:12%;transform:translate(-50%,-50%);pointer-events:auto;border-radius:10px;`,
      );
      anchor.setAttribute('data-ui-anchor', slot);
      this.anchors.set(slot, anchor);
      this.element.append(anchor);
    });

    this.cardLayer = createEl('div', 'position:absolute;inset:0;pointer-events:none;');
    this.element.append(this.cardLayer);

    this.refreshBtn = createEl(
      'button',
      'position:absolute;left:50%;top:65%;transform:translate(-50%,-50%);pointer-events:auto;padding:6px 16px;border-radius:999px;border:1px solid rgba(154,214,198,0.55);background:rgba(16,32,30,0.92);color:#c8f3e6;font-size:11px;font-weight:700;cursor:pointer;z-index:6;',
      '刷新卡池',
    );
    this.refreshBtn.type = 'button';
    this.refreshBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'REFRESH_DRAFT', tick: hud.tick });
    });
    this.element.append(this.refreshBtn);
  }

  /** 渲染一帧只读 HUD 视图模型中的三选一卡牌与诈骗状态 */
  render(hud: HudViewModel): void {
    this.latestHud = hud;

    const isDraftPhase = hud.phase === 'DRAFT';
    this.refreshBtn.disabled = !isDraftPhase;
    this.refreshBtn.style.display = isDraftPhase ? 'block' : 'none';

    const seen = new Set<string>();
    hud.draftCards.forEach((card, index) => {
      if (index >= MAX_CARD_SLOTS) return;
      let node = this.cardNodes.get(card.cardId);
      if (!node) {
        node = this.createCardNode(card);
        this.cardNodes.set(card.cardId, node);
        this.cardLayer.append(node.root);
      }
      seen.add(card.cardId);
      this.updateCardNode(node, card, index, hud);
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
      'position:absolute;left:50%;top:78%;width:27%;min-height:92px;transform:translate(-50%,-50%);box-sizing:border-box;padding:8px 7px;border-radius:12px;background:linear-gradient(180deg,rgba(24,44,40,0.96),rgba(14,26,24,0.96));border:1px solid rgba(154,214,198,0.5);color:#e8f1ee;pointer-events:auto;cursor:pointer;overflow:hidden;transition:left 0.16s linear,top 0.16s linear,border-color 0.16s linear;z-index:4;',
    );
    root.className = 'draft-card';
    const titleEl = createEl(
      'div',
      'font-size:12px;font-weight:700;line-height:1.25;color:#c8f3e6;',
      card.title,
    );
    const subtitleEl = createEl(
      'div',
      'margin-top:3px;font-size:9px;line-height:1.35;color:#9bb8b1;',
      card.subtitle,
    );
    const metaEl = createEl('div', 'margin-top:4px;font-size:9px;font-weight:700;color:#ffd76a;', '');
    const dodgeEl = createEl(
      'div',
      'margin-top:3px;font-size:9px;color:#ffb36b;display:none;',
      '',
    );
    const blackoutMaskEl = createEl(
      'div',
      'position:absolute;inset:0;display:none;align-items:center;justify-content:center;text-align:center;padding:6px;box-sizing:border-box;background:rgba(6,6,8,0.97);color:#cfcfcf;font-size:10px;font-weight:700;line-height:1.4;z-index:2;',
      '墨水涂黑 · 盲选',
    );
    root.append(titleEl, subtitleEl, metaEl, dodgeEl, blackoutMaskEl);
    root.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'SELECT_CARD', cardId: card.cardId, tick: hud.tick });
    });
    return { root, titleEl, subtitleEl, metaEl, dodgeEl, blackoutMaskEl };
  }

  private updateCardNode(
    node: CardNode,
    card: CardOption,
    slotIndex: number,
    hud: HudViewModel,
  ): void {
    setText(node.titleEl, card.title);
    setText(node.subtitleEl, card.subtitle);
    setText(node.metaEl, this.formatCardMeta(card));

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
    node.root.style.borderColor = isRunaway
      ? 'rgba(255,170,120,0.95)'
      : 'rgba(154,214,198,0.5)';
    node.root.style.zIndex = isRunaway ? '8' : '4';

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
