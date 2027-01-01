import type { DeathGalleryViewModel, MetaUiCommand } from '@/types';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C, createPixelIconCanvas } from './pixelCanvas';

export interface DeathGalleryPanelOptions {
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
 * 失败者陈列室面板（像素故障风）：
 * 晴天娃娃像素徽章墙（内嵌 PROP_TERU_DOLL 像素头像）+ 按 totalDeaths 解锁的 [墨水涂黑] 废案碎片墙；
 * 点击已解锁晴天娃娃回调 SELECT_EXHIBIT，关闭按钮回调 CLOSE_META_PANEL。
 */
export class DeathGalleryPanel {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: MetaUiCommand) => void;
  private readonly deathsEl: HTMLDivElement;
  private readonly exhibitWallEl: HTMLDivElement;
  private readonly fragmentWallEl: HTMLDivElement;
  private readonly fragmentCountEl: HTMLDivElement;

  constructor(options: DeathGalleryPanelOptions) {
    this.onCommand = options.onCommand;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;flex-direction:column;box-sizing:border-box;padding:12px 10px;background:radial-gradient(circle at 50% 0%,#241b33 0%,${C.bgOuter} 62%,${C.bgDeep} 100%);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;z-index:24;overflow:hidden;`,
    );
    this.element.className = 'death-gallery-panel';

    const header = createEl(
      'div',
      `flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1.5px solid ${C.crimsonDim};`,
    );
    const title = createEl(
      'div',
      `font-size:14px;font-weight:700;color:${C.crimson};letter-spacing:1px;text-shadow:1px 0 ${C.gold};`,
      '失败者陈列室 · 晴天娃娃墙',
    );
    const closeBtn = createEl(
      'button',
      `flex:none;min-height:36px;min-width:56px;padding:5px 10px;border:1.5px solid ${C.cyan};background:${C.bgPanel};color:${C.cyan};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '关闭',
    );
    closeBtn.type = 'button';
    closeBtn.setAttribute('data-meta-action', 'CLOSE_META_PANEL');
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.onCommand({ type: 'CLOSE_META_PANEL' });
    });
    header.append(title, closeBtn);

    this.deathsEl = createEl(
      'div',
      `flex:none;margin-top:7px;font-size:11px;font-weight:700;color:${C.gold};letter-spacing:0.5px;`,
      '累计离谱死亡：0 次',
    );

    const scrollBodyEl = createEl(
      'div',
      `margin-top:8px;flex:1 1 0;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:2px 4px 18px 0;overscroll-behavior:contain;`,
    );

    const exhibitTitle = createEl(
      'div',
      `font-size:11px;font-weight:700;color:${C.purple};letter-spacing:0.5px;`,
      '晴天娃娃徽章墙',
    );
    this.exhibitWallEl = createEl(
      'div',
      `display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:7px;align-content:start;`,
    );

    this.fragmentCountEl = createEl(
      'div',
      `margin-top:4px;font-size:11px;font-weight:700;color:${C.cyan};letter-spacing:0.5px;`,
      '废案碎片墙',
    );
    this.fragmentWallEl = createEl(
      'div',
      `display:flex;flex-direction:column;gap:6px;`,
    );

    scrollBodyEl.append(
      exhibitTitle,
      this.exhibitWallEl,
      this.fragmentCountEl,
      this.fragmentWallEl,
    );
    this.element.append(header, this.deathsEl, scrollBodyEl);
  }

  /** 渲染陈列室视图模型（tick 参数兼容统一渲染签名） */
  render(vm: DeathGalleryViewModel, _tick = 0): void {
    this.element.style.display = 'flex';
    const unlockedExhibits = new Set(vm.unlockedExhibitIds);
    const unlockedFragments = new Set(vm.unlockedFragmentIds);
    this.deathsEl.textContent = `累计离谱死亡：${vm.totalDeaths} 次 · 晴天娃娃 ${vm.exhibits.filter((e) => unlockedExhibits.has(e.id)).length} / ${vm.exhibits.length} 已归档`;

    this.exhibitWallEl.replaceChildren();
    for (const exhibit of vm.exhibits) {
      const isUnlocked = unlockedExhibits.has(exhibit.id);
      const icon = createPixelIconCanvas('PROP_TERU_DOLL', 2);
      if (!isUnlocked) {
        icon.style.filter = 'grayscale(1) brightness(0.32) opacity(0.7)';
      }

      const card = createEl(
        'button',
        `display:flex;align-items:flex-start;gap:7px;padding:7px;border:1.5px solid ${isUnlocked ? C.goldDim : '#3d3a5a'};background:linear-gradient(180deg,${C.bgPanel} 0%,${C.bgDeep} 100%);color:${C.text};font-family:inherit;text-align:left;cursor:${isUnlocked ? 'pointer' : 'not-allowed'};box-shadow:2px 2px 0 ${C.bgDeep};opacity:${isUnlocked ? '1' : '0.62'};`,
      );
      card.type = 'button';
      card.className = 'exhibit-card';
      card.setAttribute('data-exhibit-id', exhibit.id);
      card.setAttribute('data-locked', isUnlocked ? 'false' : 'true');
      card.disabled = !isUnlocked;

      const iconWrap = createEl(
        'div',
        `width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;background:${C.bgMid};border:1px solid ${isUnlocked ? C.goldDim : '#3d3a5a'};`,
      );
      iconWrap.append(icon);
      const body = createEl('div', 'display:flex;flex-direction:column;gap:3px;min-width:0;');
      const itemTitle = createEl(
        'div',
        `font-size:10px;font-weight:700;line-height:1.3;color:${isUnlocked ? C.gold : C.textMuted};word-break:break-all;`,
        isUnlocked ? exhibit.title : '晴天娃娃 No.？？？ · 未归档',
      );
      const tagEl = createEl(
        'div',
        `font-size:8px;color:${isUnlocked ? C.crimson : C.textMuted};`,
        isUnlocked ? `死因：${exhibit.causeTag}` : '死因：？？？',
      );
      const descEl = createEl(
        'div',
        `font-size:9px;line-height:1.4;color:${isUnlocked ? C.textDim : C.textMuted};word-break:break-word;`,
        isUnlocked ? exhibit.description : '【数据未解锁】',
      );
      body.append(itemTitle, tagEl, descEl);
      card.append(iconWrap, body);
      card.addEventListener('click', () => {
        if (!isUnlocked) return;
        this.onCommand({ type: 'SELECT_EXHIBIT', exhibitId: exhibit.id });
      });
      this.exhibitWallEl.append(card);
    }

    let unlockedFragmentCount = 0;
    this.fragmentWallEl.replaceChildren();
    for (const fragment of vm.fragments) {
      const isUnlocked =
        unlockedFragments.has(fragment.id) || vm.totalDeaths >= fragment.unlockDeathCount;
      if (isUnlocked) unlockedFragmentCount += 1;
      const card = createEl(
        'div',
        `padding:8px 9px;border:1.5px solid ${isUnlocked ? C.cyanDim : '#3d3a5a'};background:${isUnlocked ? `linear-gradient(180deg,${C.bgPanel} 0%,${C.bgDeep} 100%)` : 'repeating-linear-gradient(135deg,#141126 0px,#141126 6px,#0b0918 6px,#0b0918 12px)'};box-shadow:2px 2px 0 ${C.bgDeep};`,
      );
      card.className = 'fragment-card';
      card.setAttribute('data-fragment-id', fragment.id);
      card.setAttribute('data-locked', isUnlocked ? 'false' : 'true');

      const head = createEl(
        'div',
        `display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px;font-weight:700;color:${isUnlocked ? C.cyan : C.textMuted};`,
      );
      const titleEl = createEl(
        'span',
        'word-break:break-all;',
        isUnlocked ? `${fragment.title} · ${fragment.locationTag}` : `碎片 ${fragment.id} · [墨水涂黑]`,
      );
      const unlockEl = createEl(
        'span',
        `flex:none;font-size:9px;color:${isUnlocked ? C.gold : C.textMuted};`,
        isUnlocked ? '已还原' : `死亡 ${vm.totalDeaths}/${fragment.unlockDeathCount}`,
      );
      head.append(titleEl, unlockEl);

      const bodyEl = createEl(
        'div',
        `margin-top:5px;font-size:9px;line-height:1.5;color:${isUnlocked ? C.textDim : C.textMuted};word-break:break-word;`,
        isUnlocked
          ? `${fragment.redactedText}\n线索：${fragment.teaserHook}`
          : `[墨水涂黑][墨水涂黑][墨水涂黑] —— 累计离谱死亡达到 ${fragment.unlockDeathCount} 次后显影。`,
      );
      card.append(head, bodyEl);
      this.fragmentWallEl.append(card);
    }

    this.fragmentCountEl.textContent = `废案碎片墙 · 已显影 ${unlockedFragmentCount} / ${vm.fragments.length}（累计死亡 ${vm.totalDeaths} 次）`;
  }
}
