import type { PlayerCommand, RoundSettlementView, SystemId } from '@/types';
import { SYSTEM_CONFIG_MAP } from '@/data/systems';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface SettlementModalOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
}

const LINE_STYLE = `margin-top:5px;font-size:11px;line-height:1.45;color:${C.textDim};`;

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

/**
 * 回合 / 整局结算弹窗（暗调蓝紫玻璃温室 × 绯红故障像素风）：
 * 胜负、心数、MVP 兵种、顺境值变化与制裁提示、内鬼称号、败者 3 选 1 残缺系统槽、
 * 失败者陈列室词条与 START_NEXT_ROUND 按钮。只读渲染 RoundSettlementView。
 */
export class SettlementModal {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly titleEl: HTMLDivElement;
  private readonly resultEl: HTMLDivElement;
  private readonly heartsEl: HTMLDivElement;
  private readonly mvpEl: HTMLDivElement;
  private readonly prosperityEl: HTMLDivElement;
  private readonly sanctionEl: HTMLDivElement;
  private readonly traitorEl: HTMLDivElement;
  private readonly exhibitEl: HTMLDivElement;
  private readonly systemsTitleEl: HTMLDivElement;
  private readonly systemsContainerEl: HTMLDivElement;
  private readonly startBtn: HTMLButtonElement;
  private renderedSystemsKey = '';
  private currentTick = 0;

  constructor(options: SettlementModalOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(7,6,15,0.82);pointer-events:auto;z-index:30;font-family:${PIXEL_FONT_FAMILY};color:${C.text};`,
    );
    this.element.className = 'settlement-modal';

    const panel = createEl(
      'div',
      `width:88%;max-height:84%;overflow:auto;box-sizing:border-box;padding:14px 12px 12px;border-radius:4px;background:linear-gradient(180deg,rgba(32,22,60,0.97) 0%,rgba(12,9,26,0.98) 100%);border:1.5px solid ${C.gold};box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),inset 0 0 0 1px rgba(98,230,216,0.36),0 14px 42px rgba(0,0,0,0.88);`,
    );
    this.titleEl = createEl(
      'div',
      `font-size:14px;font-weight:700;color:${C.cyan};text-align:center;letter-spacing:1px;text-shadow:1px 0 ${C.crimson},-1px 0 ${C.gold};`,
      '',
    );
    this.resultEl = createEl(
      'div',
      `margin-top:6px;font-size:13px;font-weight:700;text-align:center;color:${C.cyan};letter-spacing:1px;`,
      '',
    );
    this.heartsEl = createEl('div', LINE_STYLE, '');
    this.mvpEl = createEl('div', LINE_STYLE, '');
    this.prosperityEl = createEl('div', LINE_STYLE, '');
    this.sanctionEl = createEl(
      'div',
      `${LINE_STYLE}display:none;color:${C.gold};font-weight:700;`,
      '',
    );
    this.traitorEl = createEl('div', `${LINE_STYLE}display:none;color:${C.crimson};`, '');
    this.exhibitEl = createEl('div', `${LINE_STYLE}display:none;color:${C.purple};`, '');
    this.systemsTitleEl = createEl(
      'div',
      `margin-top:10px;font-size:11px;font-weight:700;color:${C.gold};display:none;letter-spacing:0.5px;`,
      '败者三选一 · 残缺系统',
    );
    this.systemsContainerEl = createEl(
      'div',
      'margin-top:6px;display:none;flex-direction:column;gap:6px;',
    );
    this.startBtn = createEl(
      'button',
      `margin-top:12px;width:100%;padding:9px 0;border-radius:0;border:2px solid ${C.cyan};background:${C.bgPanel};color:${C.cyan};font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};letter-spacing:1px;`,
      '进入下一回合',
    );
    this.startBtn.type = 'button';
    this.startBtn.addEventListener('click', () => {
      this.onCommand({ type: 'START_NEXT_ROUND', tick: this.currentTick });
    });

    panel.append(
      this.titleEl,
      this.resultEl,
      this.heartsEl,
      this.mvpEl,
      this.prosperityEl,
      this.sanctionEl,
      this.traitorEl,
      this.exhibitEl,
      this.systemsTitleEl,
      this.systemsContainerEl,
      this.startBtn,
    );
    this.element.append(panel);
  }

  /** 渲染结算视图；view 为 null 时隐藏弹窗 */
  render(view: RoundSettlementView | null, tick: number): void {
    this.currentTick = tick;
    if (view === null) {
      this.element.style.display = 'none';
      this.renderedSystemsKey = '';
      return;
    }
    this.element.style.display = 'flex';

    setText(
      this.titleEl,
      view.matchEnded ? `整局结算 · 第 ${view.round} 回合` : `第 ${view.round} 回合结算`,
    );

    const resultText = view.matchEnded
      ? view.didWin
        ? '整局胜利'
        : '整局落败'
      : view.didWin
        ? '本回合胜利'
        : '本回合落败';
    setText(this.resultEl, resultText);
    this.resultEl.style.color = view.didWin ? C.cyan : C.crimson;
    this.resultEl.style.textShadow = view.didWin
      ? `1px 1px 0 ${C.bgDeep}`
      : `1px 0 ${C.gold},-1px 0 ${C.cyan}`;

    setText(this.heartsEl, `心数：我方 ${view.playerHearts} / 敌方 ${view.enemyHearts}`);
    const mvpName = view.mvpUnitName ?? view.mvpUnitId;
    setText(this.mvpEl, `MVP 兵种：${mvpName ?? '暂无'}`);
    const deltaText = view.prosperityDelta >= 0 ? `+${view.prosperityDelta}` : `${view.prosperityDelta}`;
    setText(this.prosperityEl, `顺境值变化：${deltaText}`);

    if (view.sanctionLabel !== null) {
      this.sanctionEl.style.display = 'block';
      setText(this.sanctionEl, `顺境制裁：${view.sanctionLabel}`);
    } else {
      this.sanctionEl.style.display = 'none';
    }

    if (view.traitorLabel !== null) {
      this.traitorEl.style.display = 'block';
      setText(this.traitorEl, `内鬼称号：${view.traitorLabel}`);
    } else {
      this.traitorEl.style.display = 'none';
    }

    if (view.exhibitTitle !== null) {
      this.exhibitEl.style.display = 'block';
      setText(this.exhibitEl, `失败者陈列室：${view.exhibitTitle}`);
    } else {
      this.exhibitEl.style.display = 'none';
    }

    // 败者 3 选 1 残缺系统槽：仅在候选集合变化时重建按钮
    const offered = view.offeredSystemIds;
    const offeredKey = offered.join('|');
    if (offeredKey !== this.renderedSystemsKey) {
      this.renderedSystemsKey = offeredKey;
      this.renderSystemButtons(offered);
    }
    const hasSystems = offered.length > 0;
    this.systemsTitleEl.style.display = hasSystems ? 'block' : 'none';
    this.systemsContainerEl.style.display = hasSystems ? 'flex' : 'none';

    setText(this.startBtn, view.matchEnded ? '重新开始' : '进入下一回合');
    this.startBtn.style.borderColor = view.matchEnded ? C.gold : C.cyan;
    this.startBtn.style.color = view.matchEnded ? C.gold : C.cyan;
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    this.element.remove();
  }

  private renderSystemButtons(systemIds: readonly SystemId[]): void {
    this.systemsContainerEl.replaceChildren();
    for (const systemId of systemIds) {
      const config = SYSTEM_CONFIG_MAP.get(systemId);
      const btn = createEl(
        'button',
        `width:100%;box-sizing:border-box;padding:7px 10px;border-radius:0;border:2px solid ${C.cyanDim};background:${C.bgPanel};color:${C.text};font-family:inherit;font-size:11px;font-weight:700;text-align:left;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
        config ? config.name : systemId,
      );
      btn.type = 'button';
      btn.setAttribute('data-system-id', systemId);
      if (config) {
        btn.title = `${config.positiveSummary} ${config.drawbackSummary}`;
      }
      btn.addEventListener('click', () => {
        this.onCommand({ type: 'SELECT_SYSTEM', systemId, tick: this.currentTick });
      });
      this.systemsContainerEl.append(btn);
    }
  }
}
