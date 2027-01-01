import type { MetaUiCommand, CompendiumViewModel } from '@/types';
import { createCharacterPortraitCanvas } from '../art';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C, createPixelIconCanvas } from './pixelCanvas';

export interface AnomalyCompendiumOptions {
  readonly onCommand: (cmd: MetaUiCommand) => void;
}

type CompendiumTab = 'UNIT' | 'BOSS' | 'SYSTEM';
type SeriesFilter = 'ALL' | 'A' | 'B' | 'C' | 'D' | 'E';

const TABS: readonly { readonly key: CompendiumTab; readonly label: string }[] = [
  { key: 'UNIT', label: '异常兵种' },
  { key: 'BOSS', label: '废案 Boss' },
  { key: 'SYSTEM', label: '残缺系统' },
];

const SERIES_FILTERS: readonly SeriesFilter[] = ['ALL', 'A', 'B', 'C', 'D', 'E'];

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

function lockedFilterIcon(canvas: HTMLCanvasElement): void {
  canvas.style.filter = 'grayscale(1) brightness(0.35) opacity(0.72)';
}

/**
 * 异常图鉴面板（像素故障风）：
 * 3 页签——30 兵种（A~E 系列筛选）/ 8 Boss / 8 系统；
 * 每个条目内嵌 createPixelIconCanvas 像素预览，未解锁条目呈暗灰剪影；
 * 点击条目回调 SELECT_COMPENDIUM_ENTRY，关闭按钮回调 CLOSE_META_PANEL。
 */
export class AnomalyCompendium {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: MetaUiCommand) => void;
  private readonly tabButtons = new Map<CompendiumTab, HTMLButtonElement>();
  private readonly seriesRow: HTMLDivElement;
  private readonly seriesButtons = new Map<SeriesFilter, HTMLButtonElement>();
  private readonly gridEl: HTMLDivElement;
  private readonly countEl: HTMLDivElement;
  private readonly emptyEl: HTMLDivElement;
  private activeTab: CompendiumTab = 'UNIT';
  private activeSeries: SeriesFilter = 'ALL';
  private latestVm: CompendiumViewModel | null = null;

  constructor(options: AnomalyCompendiumOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;flex-direction:column;box-sizing:border-box;padding:12px 10px;background:radial-gradient(circle at 50% 0%,${C.bgMid} 0%,${C.bgOuter} 62%,${C.bgDeep} 100%);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;z-index:24;overflow:hidden;`,
    );
    this.element.className = 'anomaly-compendium';

    const header = createEl(
      'div',
      `flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1.5px solid ${C.cyanDim};`,
    );
    const title = createEl(
      'div',
      `font-size:14px;font-weight:700;color:${C.cyan};letter-spacing:1px;text-shadow:1px 0 ${C.crimson};`,
      '异常图鉴 · 废案档案室',
    );
    const closeBtn = createEl(
      'button',
      `flex:none;min-height:36px;min-width:56px;padding:5px 10px;border:1.5px solid ${C.crimson};background:${C.bgPanel};color:${C.crimson};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '关闭',
    );
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-meta-action', 'CLOSE_META_PANEL');
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onCommand({ type: 'CLOSE_META_PANEL' });
    });
    header.append(title, closeBtn);

    const tabRow = createEl('div', 'flex:none;display:flex;gap:6px;margin-top:8px;');
    for (const tab of TABS) {
      const btn = createEl(
        'button',
        `flex:1;min-height:36px;padding:7px 4px;border:1.5px solid ${C.purpleDim};background:${C.bgPanel};color:${C.textDim};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
        tab.label,
      );
      btn.type = 'button';
      btn.setAttribute('data-compendium-tab', tab.key);
      btn.addEventListener('click', () => {
        this.activeTab = tab.key;
        this.refresh();
      });
      this.tabButtons.set(tab.key, btn);
      tabRow.append(btn);
    }

    this.seriesRow = createEl('div', 'flex:none;display:flex;gap:4px;margin-top:7px;flex-wrap:wrap;');
    for (const series of SERIES_FILTERS) {
      const btn = createEl(
        'button',
        `padding:4px 8px;min-height:30px;border:1.5px solid ${C.cyanDim};background:${C.bgDeep};color:${C.textDim};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;`,
        series === 'ALL' ? '全部' : `${series} 系`,
      );
      btn.type = 'button';
      btn.setAttribute('data-series-filter', series);
      btn.addEventListener('click', () => {
        this.activeSeries = series;
        this.refresh();
      });
      this.seriesButtons.set(series, btn);
      this.seriesRow.append(btn);
    }

    this.countEl = createEl(
      'div',
      `flex:none;margin-top:7px;font-size:10px;color:${C.textMuted};letter-spacing:0.5px;`,
      '',
    );
    this.emptyEl = createEl(
      'div',
      `display:none;padding:24px 0;text-align:center;font-size:11px;color:${C.textMuted};`,
      '当前筛选下没有可展示的图鉴条目。',
    );
    this.gridEl = createEl(
      'div',
      `margin-top:8px;flex:1 1 0;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;padding:2px 4px 16px 0;align-content:start;overscroll-behavior:contain;`,
    );

    this.element.append(header, tabRow, this.seriesRow, this.countEl, this.emptyEl, this.gridEl);
  }

  /** 渲染图鉴视图模型（tick 参数兼容统一渲染签名） */
  render(vm: CompendiumViewModel, _tick = 0): void {
    this.latestVm = vm;
    this.element.style.display = 'flex';
    this.refresh();
  }

  private refresh(): void {
    for (const [key, btn] of this.tabButtons) {
      const active = key === this.activeTab;
      btn.style.borderColor = active ? C.gold : C.purpleDim;
      btn.style.color = active ? C.gold : C.textDim;
      btn.style.background = active ? C.bgMid : C.bgPanel;
    }
    this.seriesRow.style.display = this.activeTab === 'UNIT' ? 'flex' : 'none';
    for (const [key, btn] of this.seriesButtons) {
      const active = key === this.activeSeries;
      btn.style.borderColor = active ? C.cyan : C.cyanDim;
      btn.style.color = active ? C.cyan : C.textDim;
    }

    const vm = this.latestVm;
    this.gridEl.replaceChildren();
    if (vm === null) {
      this.countEl.textContent = '';
      this.emptyEl.style.display = 'block';
      return;
    }

    if (this.activeTab === 'UNIT') {
      const unlocked = new Set(vm.unlockedUnitIds);
      const units = vm.units.filter(
        (unit) =>
          unit.draftWeight > 0 && (this.activeSeries === 'ALL' || unit.series === this.activeSeries),
      );
      const unlockedCount = units.filter((unit) => unlocked.has(unit.id)).length;
      this.countEl.textContent = `兵种 ${units.length} 条 · 已解锁 ${unlockedCount} / ${units.length} · 点击条目查看机制`;
      for (const unit of units) {
        const isUnlocked = unlocked.has(unit.id);
        const icon = createCharacterPortraitCanvas(unit.spriteId ?? unit.id, 34);
        if (!isUnlocked) lockedFilterIcon(icon);
        const card = this.createEntryCard('UNIT', unit.id, unit.name, `${unit.role} · 费用 ${unit.deployCost ?? 0}`, icon, isUnlocked, [
          `机制：${unit.mechanismSummary}`,
          `反制：${unit.counterSummary}`,
        ]);
        this.gridEl.append(card);
      }
      this.emptyEl.style.display = units.length === 0 ? 'block' : 'none';
      return;
    }

    if (this.activeTab === 'BOSS') {
      const encountered = new Set(vm.encounteredBossIds);
      const bosses = vm.bosses;
      const foundCount = bosses.filter((boss) => encountered.has(boss.id)).length;
      this.countEl.textContent = `Boss ${bosses.length} 尊 · 已遭遇 ${foundCount} / ${bosses.length} · 点击条目查看战法`;
      for (const boss of bosses) {
        const isUnlocked = encountered.has(boss.id);
        const spriteId = boss.spriteId ?? boss.id;
        const icon = createPixelIconCanvas(spriteId, 2);
        icon.style.width = '34px';
        icon.style.height = '34px';
        icon.style.display = 'block';
        if (!isUnlocked) lockedFilterIcon(icon);
        const card = this.createEntryCard('BOSS', boss.id, `${boss.name} · ${boss.subtitle}`, boss.tier === 'CROSS_TIMELINE' ? '跨时间线 · 零号切面' : '表层废案', icon, isUnlocked, [
          `机制：${boss.mechanismSummary}`,
          `反制：${boss.counterSummary}`,
        ]);
        this.gridEl.append(card);
      }
      this.emptyEl.style.display = bosses.length === 0 ? 'block' : 'none';
      return;
    }

    const unlockedSystems = new Set(vm.unlockedSystemIds);
    const systems = vm.systems;
    const ownedCount = systems.filter((system) => unlockedSystems.has(system.id)).length;
    this.countEl.textContent = `残缺系统 ${systems.length} 个 · 已解锁 ${ownedCount} / ${systems.length} · 点击条目查看代价`;
    for (const system of systems) {
      const isUnlocked = unlockedSystems.has(system.id);
      const icon = createPixelIconCanvas('PROP_ANTI_GIMMICK', 2);
      if (!isUnlocked) lockedFilterIcon(icon);
      const card = this.createEntryCard('SYSTEM', system.id, `${system.id} · ${system.name}`, '残缺系统', icon, isUnlocked, [
        `正效果：${system.positiveSummary}`,
        `副作用：${system.drawbackSummary}`,
        ...(system.flavorText ? [`吐槽：${system.flavorText}`] : []),
        ...(system.triggerHint ? [`触发：${system.triggerHint}`] : []),
      ]);
      this.gridEl.append(card);
    }
    this.emptyEl.style.display = systems.length === 0 ? 'block' : 'none';
  }

  private createEntryCard(
    entryKind: 'UNIT' | 'BOSS' | 'SYSTEM',
    entryId: string,
    titleText: string,
    subtitleText: string,
    icon: HTMLCanvasElement,
    unlocked: boolean,
    lines: readonly string[],
  ): HTMLButtonElement {
    const card = createEl(
      'button',
      `display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:5px;padding:8px;border:1.5px solid ${unlocked ? C.cyanDim : '#3d3a5a'};background:linear-gradient(180deg,${C.bgPanel} 0%,${C.bgDeep} 100%);color:${C.text};font-family:inherit;text-align:left;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};height:auto;min-height:0;align-self:stretch;overflow:visible;`,
    );
    card.type = 'button';
    card.className = 'compendium-entry';
    card.setAttribute('data-entry-kind', entryKind);
    card.setAttribute('data-entry-id', entryId);
    card.setAttribute('data-locked', unlocked ? 'false' : 'true');

    const lockedTitle =
      entryKind === 'BOSS'
        ? '未知废案 Boss · ？？？'
        : entryKind === 'SYSTEM'
          ? '未知残缺系统 · ？？？'
          : '未知异常体 · ？？？';

    const iconRow = createEl('div', 'display:flex;align-items:flex-start;gap:7px;');
    const iconWrap = createEl(
      'div',
      `width:40px;height:40px;display:flex;align-items:center;justify-content:center;flex:none;overflow:hidden;background:${C.bgMid};border:1px solid ${unlocked ? C.cyanDim : '#3d3a5a'};`,
    );
    iconWrap.append(icon);
    const titleWrap = createEl('div', 'flex:1;display:flex;flex-direction:column;gap:3px;min-width:0;');
    const titleEl = createEl(
      'div',
      `font-size:11px;font-weight:700;color:${unlocked ? C.text : C.textMuted};line-height:1.3;word-break:break-word;`,
      unlocked ? titleText : lockedTitle,
    );
    const subtitleEl = createEl(
      'div',
      `font-size:9.5px;color:${unlocked ? C.gold : C.textMuted};line-height:1.35;white-space:normal;word-break:break-word;`,
      subtitleText,
    );
    titleWrap.append(titleEl, subtitleEl);
    iconRow.append(iconWrap, titleWrap);
    card.append(iconRow);

    for (const line of lines) {
      const lineEl = createEl(
        'div',
        `font-size:9.5px;line-height:1.42;color:${unlocked ? C.textDim : C.textMuted};white-space:normal;word-break:break-word;`,
        unlocked ? line : '【档案未解锁】',
      );
      card.append(lineEl);
    }

    card.addEventListener('click', () => {
      this.onCommand({ type: 'SELECT_COMPENDIUM_ENTRY', entryKind, entryId });
    });
    return card;
  }
}
