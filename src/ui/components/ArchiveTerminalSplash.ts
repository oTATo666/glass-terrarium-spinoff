import type { PlayerProfileState } from '@/types';
import { UNIT_CONFIG_MAP } from '@/data';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C, createPixelIconCanvas } from './pixelCanvas';

export type TerminalAction =
  | { readonly type: 'START_SCENARIO'; readonly scenario: string }
  | { readonly type: 'OPEN_META'; readonly target: 'COMPENDIUM' | 'DECK_BUILDER' | 'DEATH_GALLERY' };

export interface ArchiveTerminalSplashOptions {
  readonly onAction: (action: TerminalAction) => void;
}

const SURFACE_BOSSES: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'BOSS_LANDLADY', label: '✂ 记仇老板娘' },
  { id: 'BOSS_BRANCH', label: '🌿 坏档枯枝' },
  { id: 'BOSS_TYRANT', label: '🚪 堵门暴君' },
  { id: 'BOSS_LOOM', label: '🧵 因果织布机' },
];

const CROSS_BOSSES: readonly { readonly id: string; readonly label: string }[] = [
  { id: 'BOSS_HIVE', label: '👁 废案母巢' },
  { id: 'BOSS_PSEUDO_GOD', label: '⚡ Lv.9999伪神' },
  { id: 'BOSS_PARADOX_BOX', label: '▣ 嵌套悖论箱' },
  { id: 'BOSS_ABSOLUTE_NUM', label: '✊ 绝对数值体' },
];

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
 * 「存档核验终端 // 零号切面」首屏覆盖层：
 * - 暗调琉璃炼金 × 绯红故障终端质感，严禁 innerHTML 与原生随机/时间；
 * - 实时呈现玩家档案统计与当前出战 4~6 张卡组图标；
 * - 提供阴间围城 / 自定义标准战 / 图鉴 / 卡组构筑 / 陈列室 / 8 大 Boss 快捷演武入口。
 */
export class ArchiveTerminalSplash {
  readonly element: HTMLDivElement;
  private readonly onAction: (action: TerminalAction) => void;
  private readonly statsEl: HTMLDivElement;
  private readonly deckRowEl: HTMLDivElement;

  constructor(options: ArchiveTerminalSplashOptions) {
    this.onAction = options.onAction;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;flex-direction:column;justify-content:space-between;box-sizing:border-box;padding:16px 14px 14px;background:radial-gradient(circle at 50% 14%,rgba(46,24,78,0.97) 0%,rgba(12,10,26,0.98) 58%,rgba(6,5,14,0.99) 100%);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;z-index:26;overflow:auto;`,
    );
    this.element.className = 'archive-terminal-splash';

    // 顶部终端徽标与标题
    const hero = createEl('div', 'text-align:center;');
    const tag = createEl(
      'div',
      `display:inline-block;padding:2px 8px;border:1px solid ${C.crimson};background:rgba(74,10,26,0.65);color:${C.gold};font-size:9px;font-weight:700;letter-spacing:1.2px;`,
      'ARCHIVE TERMINAL · 零号切面存档核验',
    );
    const title = createEl(
      'div',
      `margin-top:8px;font-size:21px;font-weight:700;color:${C.text};letter-spacing:1.4px;text-shadow:2px 0 ${C.crimson},-2px 0 ${C.cyan};`,
      '琉璃箱庭：废案回收站',
    );
    const sub = createEl(
      'div',
      `margin-top:4px;font-size:10px;color:${C.cyan};letter-spacing:0.6px;`,
      '30 异常兵种 · 8 残缺系统 · 8 大多阶段机制 Boss',
    );
    hero.append(tag, title, sub);

    // 实时存档核验卡片
    const profileCard = createEl(
      'div',
      `margin-top:12px;padding:10px 10px 9px;background:linear-gradient(180deg,rgba(24,20,48,0.92),rgba(11,9,24,0.95));border:1.5px solid ${C.goldDim};box-shadow:inset 0 0 0 1px rgba(98,230,216,0.22),0 6px 20px rgba(0,0,0,0.65);`,
    );
    const cardHead = createEl(
      'div',
      `font-size:10px;font-weight:700;color:${C.gold};letter-spacing:0.6px;padding-bottom:5px;border-bottom:1px solid rgba(255,209,102,0.24);`,
      '▌ 档案核验摘要 · STATUS: VERIFIED',
    );
    this.statsEl = createEl(
      'div',
      `margin-top:6px;display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:10px;color:${C.textDim};font-variant-numeric:tabular-nums;`,
    );
    const deckHead = createEl(
      'div',
      `margin-top:8px;font-size:9px;color:${C.cyan};font-weight:700;`,
      '当前出战卡组（可在「卡组构筑」调整 4~6 张）',
    );
    this.deckRowEl = createEl('div', 'margin-top:5px;display:flex;flex-wrap:wrap;gap:5px;');
    profileCard.append(cardHead, this.statsEl, deckHead, this.deckRowEl);

    // 主模式入口
    const ctaWrap = createEl('div', 'margin-top:12px;display:flex;flex-direction:column;gap:7px;');
    const siegeBtn = createEl(
      'button',
      `width:100%;padding:11px 10px;border:2px solid ${C.gold};background:linear-gradient(90deg,#5f1024,#911635,#5f1024);color:${C.gold};font-family:inherit;font-size:13px;font-weight:700;letter-spacing:1px;cursor:pointer;box-shadow:0 0 18px rgba(255,46,85,0.35),2px 3px 0 ${C.bgDeep};`,
      '🔥 进入阴间围城（绝境反杀）',
    );
    siegeBtn.type = 'button';
    siegeBtn.addEventListener('click', () =>
      this.onAction({ type: 'START_SCENARIO', scenario: 'SIEGE_NIGHTMARE' }),
    );

    const pvpBtn = createEl(
      'button',
      `width:100%;padding:8px 10px;border:1.5px solid ${C.cyan};background:linear-gradient(90deg,#10263b,#183a54);color:${C.cyan};font-family:inherit;font-size:11px;font-weight:700;letter-spacing:0.6px;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
      '⚔ 自定义卡组 · 标准对推战',
    );
    pvpBtn.type = 'button';
    pvpBtn.addEventListener('click', () =>
      this.onAction({ type: 'START_SCENARIO', scenario: 'PVP_STANDARD' }),
    );
    ctaWrap.append(siegeBtn, pvpBtn);

    // 局外三面板快捷栏
    const metaRow = createEl('div', 'margin-top:10px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;');
    const metaButtons: readonly { target: 'COMPENDIUM' | 'DECK_BUILDER' | 'DEATH_GALLERY'; label: string; color: string }[] = [
      { target: 'COMPENDIUM', label: '📖 异常图鉴', color: C.cyan },
      { target: 'DECK_BUILDER', label: '🃏 卡组构筑', color: C.gold },
      { target: 'DEATH_GALLERY', label: '🎐 陈列室', color: C.crimson },
    ];
    for (const item of metaButtons) {
      const btn = createEl(
        'button',
        `padding:8px 4px;border:1.5px solid ${item.color};background:${C.bgPanel};color:${item.color};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};`,
        item.label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => this.onAction({ type: 'OPEN_META', target: item.target }));
      metaRow.append(btn);
    }

    // 8 大 Boss 快捷演武网格
    const bossBox = createEl(
      'div',
      `margin-top:12px;padding:8px;background:rgba(12,9,24,0.88);border:1.5px solid ${C.purpleDim};`,
    );
    bossBox.append(
      createEl(
        'div',
        `font-size:9px;font-weight:700;color:${C.purple};letter-spacing:0.6px;margin-bottom:6px;`,
        '▌ 8 大多阶段 Boss 直通演武（左：表层 2~3 阶 · 右：跨线终极 3 阶）',
      ),
    );
    const bossCols = createEl('div', 'display:grid;grid-template-columns:1fr 1fr;gap:5px;');
    const makeBossBtn = (id: string, label: string, isCross: boolean): HTMLButtonElement => {
      const btn = createEl(
        'button',
        `padding:5px 6px;border:1px solid ${isCross ? C.crimson : C.cyanDim};background:${isCross ? '#260d24' : '#131d36'};color:${isCross ? '#ffd0dc' : C.text};font-family:inherit;font-size:9px;font-weight:700;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
        label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => this.onAction({ type: 'START_SCENARIO', scenario: id }));
      return btn;
    };
    for (let i = 0; i < 4; i += 1) {
      bossCols.append(
        makeBossBtn(SURFACE_BOSSES[i].id, SURFACE_BOSSES[i].label, false),
        makeBossBtn(CROSS_BOSSES[i].id, CROSS_BOSSES[i].label, true),
      );
    }
    bossBox.append(bossCols);

    const footer = createEl(
      'div',
      `margin-top:10px;text-align:center;font-size:9px;color:${C.textMuted};`,
      '提示：对局内顶部「📂档案▾」可随时返回核验终端 / 图鉴 / 卡组构筑',
    );

    const topGroup = createEl('div', '');
    topGroup.append(hero, profileCard, ctaWrap, metaRow, bossBox);
    this.element.append(topGroup, footer);
  }

  render(profile: PlayerProfileState): void {
    this.element.style.display = 'flex';
    this.statsEl.replaceChildren(
      createEl('span', `color:${C.cyan};`, `已归档兵种：${profile.unlockedUnitIds.length} / 30`),
      createEl('span', `color:${C.purple};`, `遭遇 Boss：${profile.encounteredBossIds.length} / 8`),
      createEl('span', `color:${C.gold};`, `残缺系统：${profile.unlockedSystemIds.length} / 8`),
      createEl('span', `color:${C.crimson};`, `累计离谱死亡：${profile.totalDeaths} 次`),
    );

    this.deckRowEl.replaceChildren();
    for (const unitId of profile.selectedDeckUnitIds) {
      const cfg = UNIT_CONFIG_MAP.get(unitId);
      const chip = createEl(
        'div',
        `display:flex;align-items:center;gap:4px;padding:2px 5px;background:${C.bgMid};border:1px solid ${C.goldDim};font-size:9px;color:${C.text};`,
      );
      const icon = createPixelIconCanvas(cfg?.spriteId ?? unitId, 1);
      icon.style.width = '20px';
      icon.style.height = '20px';
      chip.append(icon, createEl('span', '', cfg?.name ?? unitId));
      this.deckRowEl.append(chip);
    }
  }

  hide(): void {
    this.element.style.display = 'none';
  }
}
