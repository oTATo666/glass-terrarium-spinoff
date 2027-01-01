import type { DeckBuilderViewModel, MetaUiCommand, UnitConfig, UnitId } from '@/types';
import { validateDeck } from '@/data/deckValidation';
import { createCharacterPortraitCanvas } from '../art';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface DeckBuilderPanelOptions {
  readonly onCommand: (cmd: MetaUiCommand) => void;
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

/**
 * 卡组构筑面板（像素故障风）：
 * 4~6 张自由配卡网格，内嵌像素头像与金色 deployCost 费用角标；
 * 实时调用 validateDeck 校验合法性并展示提示；
 * 点击兵种回调 TOGGLE_DECK_UNIT，重置回调 RESET_DEFAULT_DECK，确认回调 CONFIRM_DECK（非法时禁用）。
 */
export class DeckBuilderPanel {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: MetaUiCommand) => void;
  private readonly summaryEl: HTMLDivElement;
  private readonly countEl: HTMLDivElement;
  private readonly statusEl: HTMLDivElement;
  private readonly gridEl: HTMLDivElement;
  private readonly confirmBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;

  constructor(options: DeckBuilderPanelOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;flex-direction:column;box-sizing:border-box;padding:12px 10px;background:radial-gradient(circle at 50% 0%,${C.bgMid} 0%,${C.bgOuter} 62%,${C.bgDeep} 100%);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;z-index:24;overflow:hidden;`,
    );
    this.element.className = 'deck-builder-panel';

    const header = createEl(
      'div',
      `flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1.5px solid ${C.goldDim};`,
    );
    this.summaryEl = createEl(
      'div',
      `font-size:14px;font-weight:700;color:${C.gold};letter-spacing:1px;text-shadow:1px 0 ${C.crimson};`,
      '卡组构筑 · 4~6 张出战卡',
    );
    this.countEl = createEl(
      'div',
      `font-size:11px;font-weight:700;color:${C.cyan};letter-spacing:0.5px;margin-left:auto;`,
      '已选 0 / 6',
    );
    const closeBtn = createEl(
      'button',
      `flex:none;min-height:36px;min-width:56px;padding:4px 9px;border:1.5px solid ${C.crimson};background:${C.bgPanel};color:${C.crimson};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '关闭',
    );
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-meta-action', 'CLOSE_META_PANEL');
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onCommand({ type: 'CLOSE_META_PANEL' });
    });
    header.append(this.summaryEl, this.countEl, closeBtn);

    const statusBar = createEl(
      'div',
      `flex:none;margin-top:8px;padding:7px 9px;border:1.5px solid ${C.cyanDim};background:${C.bgPanel};box-shadow:2px 2px 0 ${C.bgDeep};`,
    );
    this.statusEl = createEl(
      'div',
      `font-size:10px;line-height:1.45;color:${C.textDim};word-break:break-word;`,
      '',
    );
    this.statusEl.setAttribute('data-deck-status', 'pending');
    statusBar.append(this.statusEl);

    const scrollHint = createEl(
      'div',
      `flex:none;margin-top:6px;padding:3px 6px;font-size:9.5px;color:${C.gold};text-align:center;background:rgba(20,16,42,0.85);border:1px solid rgba(255,209,102,0.28);`,
      '↓ 上下滑动浏览全部 30 张异常兵种 · 点击选入 / 移出卡组',
    );

    this.gridEl = createEl(
      'div',
      `margin-top:8px;flex:1 1 0;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:7px;padding:2px 4px 16px 2px;align-content:start;overscroll-behavior:contain;`,
    );

    const footer = createEl(
      'div',
      `flex:none;display:flex;gap:8px;margin-top:6px;padding-top:8px;border-top:1.5px solid ${C.goldDim};background:${C.bgOuter};z-index:2;`,
    );
    this.resetBtn = createEl(
      'button',
      `flex:1;min-height:40px;padding:9px 4px;border:1.5px solid ${C.purple};background:${C.bgPanel};color:${C.purple};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '重置默认卡组',
    );
    this.resetBtn.type = 'button';
    this.resetBtn.setAttribute('data-meta-action', 'RESET_DEFAULT_DECK');
    this.resetBtn.addEventListener('click', () => {
      this.onCommand({ type: 'RESET_DEFAULT_DECK' });
    });
    this.confirmBtn = createEl(
      'button',
      `flex:1;min-height:40px;padding:9px 4px;border:1.5px solid ${C.gold};background:${C.bgPanel};color:${C.gold};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '确认出战卡组',
    );
    this.confirmBtn.type = 'button';
    this.confirmBtn.setAttribute('data-meta-action', 'CONFIRM_DECK');
    this.confirmBtn.addEventListener('click', () => {
      if (this.confirmBtn.disabled) return;
      this.onCommand({ type: 'CONFIRM_DECK' });
    });
    footer.append(this.resetBtn, this.confirmBtn);

    this.element.append(header, statusBar, scrollHint, this.gridEl, footer);
  }

  /** 渲染卡组构筑视图模型（tick 参数兼容统一渲染签名） */
  render(vm: DeckBuilderViewModel, _tick = 0): void {
    this.element.style.display = 'flex';
    const unitMap = new Map<UnitId, UnitConfig>();
    for (const unit of vm.allUnits) unitMap.set(unit.id, unit);
    const unlocked = new Set(vm.unlockedUnitIds);
    const selected = new Set(vm.selectedDeckUnitIds);
    const validation = validateDeck(vm.selectedDeckUnitIds, vm.unlockedUnitIds, unitMap);

    this.countEl.textContent = `已选 ${validation.count} / ${vm.maxDeckSize}（下限 ${vm.minDeckSize}）`;
    this.statusEl.textContent = validation.valid
      ? `卡组合法：${validation.count} 张兵种已就绪，可以确认出战。`
      : validation.reason ?? '卡组尚未通过校验。';
    this.statusEl.style.color = validation.valid ? C.cyan : C.crimson;
    this.statusEl.setAttribute('data-deck-status', validation.valid ? 'valid' : 'invalid');
    this.confirmBtn.disabled = !validation.valid;
    this.confirmBtn.style.opacity = validation.valid ? '1' : '0.42';
    this.confirmBtn.style.cursor = validation.valid ? 'pointer' : 'not-allowed';

    this.gridEl.replaceChildren();
    for (const unit of vm.allUnits) {
      if (unit.draftWeight <= 0) continue;
      const isSelected = selected.has(unit.id);
      const isUnlocked = unlocked.has(unit.id);
      const icon = createCharacterPortraitCanvas(unit.spriteId ?? unit.id, 34);
      if (!isUnlocked) {
        icon.style.opacity = '0.32';
      }

      const tile = createEl(
        'button',
        `position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:7px 5px 6px;border:2px solid ${isSelected ? C.gold : isUnlocked ? C.cyanDim : '#3d3a5a'};background:${isSelected ? 'linear-gradient(180deg,#2a2246 0%,#0e0a1e 100%)' : `linear-gradient(180deg,${C.bgPanel} 0%,${C.bgDeep} 100%)`};color:${C.text};font-family:inherit;cursor:${isUnlocked || isSelected ? 'pointer' : 'not-allowed'};box-shadow:${isSelected ? `0 0 0 1px ${C.gold},2px 2px 0 ${C.bgDeep}` : `2px 2px 0 ${C.bgDeep}`};opacity:${isUnlocked || isSelected ? '1' : '0.55'};`,
      );
      tile.type = 'button';
      tile.className = 'deck-unit-tile';
      tile.setAttribute('data-unit-id', unit.id);
      tile.setAttribute('data-selected', isSelected ? 'true' : 'false');
      tile.setAttribute('data-unlocked', isUnlocked ? 'true' : 'false');
      tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      tile.disabled = !isUnlocked && !isSelected;

      const costBadge = createEl(
        'span',
        `position:absolute;top:3px;right:3px;min-width:18px;padding:1px 3px;text-align:center;font-size:9px;font-weight:700;color:${C.bgDeep};background:${C.gold};border:1px solid ${C.bgDeep};`,
        `${unit.deployCost ?? 0}`,
      );
      costBadge.className = 'deploy-cost-badge';
      costBadge.setAttribute('data-deploy-cost', String(unit.deployCost ?? 0));

      const iconWrap = createEl(
        'div',
        `display:flex;align-items:center;justify-content:center;width:36px;height:36px;background:${C.bgMid};border:1px solid ${isSelected ? C.gold : C.cyanDim};`,
      );
      iconWrap.append(icon);

      const nameEl = createEl(
        'div',
        `font-size:10px;font-weight:700;line-height:1.25;text-align:center;color:${isUnlocked ? C.text : C.textMuted};word-break:break-all;`,
        unit.name,
      );
      const roleEl = createEl(
        'div',
        `font-size:8px;line-height:1.25;text-align:center;color:${C.textMuted};word-break:break-all;`,
        isSelected ? '已编入卡组' : isUnlocked ? unit.role : '未解锁',
      );

      tile.append(costBadge, iconWrap, nameEl, roleEl);
      tile.addEventListener('click', () => {
        this.onCommand({ type: 'TOGGLE_DECK_UNIT', unitId: unit.id });
      });
      this.gridEl.append(tile);
    }
  }
}
