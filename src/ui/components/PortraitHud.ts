import type {
  BattlePhase,
  HudSideView,
  HudViewModel,
  PlayerCommand,
  SystemSlotEvaluation,
  UiAnchorSlot,
} from '@/types';
import {
  BASE_MAX_HP,
  DEPLOY_ENERGY_MAX,
  DEPLOY_OVERHEAT_TAX_PER_STACK,
  MAX_HEARTS,
  PROSPERITY_MAX,
  TICK_RATE,
} from '@/types';
import { drawBossCutinPortrait, createCharacterPortraitCanvas } from '../art';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';
import { RevolverRoulettePanel } from './RevolverRoulettePanel';

export type PortraitMetaTarget =
  | 'TERMINAL'
  | 'COMPENDIUM'
  | 'DECK_BUILDER'
  | 'DEATH_GALLERY'
  | 'MULTIPLAYER'
  | 'UPDATE_CHECK';

export interface PortraitHudOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
  readonly onToggleMute?: () => boolean;
  readonly onOpenMeta?: (target: PortraitMetaTarget) => void;
  readonly debugVisible?: boolean;
}

const MODE_BUTTONS: readonly { id: string; label: string }[] = [
  { id: 'SIEGE_NIGHTMARE', label: '🔥围城' },
  { id: 'PVP_STANDARD', label: '⚔标准' },
];

const SURFACE_BOSS_BUTTONS: readonly { id: string; label: string }[] = [
  { id: 'BOSS_LANDLADY', label: '✂ 记仇老板娘' },
  { id: 'BOSS_BRANCH', label: '🌿 坏档枯枝' },
  { id: 'BOSS_TYRANT', label: '🚪 堵门暴君' },
  { id: 'BOSS_LOOM', label: '🧵 因果织布机' },
];

const ULTIMATE_BOSS_BUTTONS: readonly { id: string; label: string }[] = [
  { id: 'BOSS_HIVE', label: '👁 废案母巢' },
  { id: 'BOSS_PSEUDO_GOD', label: '⚡ Lv.9999伪神' },
  { id: 'BOSS_PARADOX_BOX', label: '▣ 嵌套悖论箱' },
  { id: 'BOSS_ABSOLUTE_NUM', label: '✊ 绝对数值体' },
];

const ARCHIVE_MENU_BUTTONS: readonly { target: PortraitMetaTarget; label: string }[] = [
  { target: 'MULTIPLAYER', label: '🌐 邀请联机' },
  { target: 'COMPENDIUM', label: '📖 异常图鉴' },
  { target: 'DECK_BUILDER', label: '🃏 卡组构筑' },
  { target: 'DEATH_GALLERY', label: '🎐 陈列室' },
  { target: 'UPDATE_CHECK', label: '🔄 检查更新' },
  { target: 'TERMINAL', label: '🖥 核验终端' },
];

const PHASE_LABELS: Readonly<Record<BattlePhase, string>> = {
  PREP: '来袭警报',
  DRAFT: '选牌阶段',
  COMBAT: '战斗阶段',
  BOSS_INTERVENTION: 'Boss 介入',
  ROUND_RESULT: '回合结算',
  MATCH_END: '整局结束',
};

/** 底部实时部署能量条格数 */
const ENERGY_SEGMENTS = 10;

interface SidePanelRefs {
  readonly root: HTMLDivElement;
  readonly label: HTMLSpanElement;
  readonly hearts: readonly HTMLSpanElement[];
  readonly unitCount: HTMLSpanElement;
  readonly emergencyBadge: HTMLSpanElement;
  readonly hpText: HTMLSpanElement;
  readonly hpFill: HTMLDivElement;
  readonly prosperityValue: HTMLSpanElement;
  readonly prosperityFill: HTMLDivElement;
  readonly prosperityRow: HTMLDivElement;
}

interface EnergyBarRefs {
  readonly root: HTMLDivElement;
  readonly segments: readonly HTMLDivElement[];
  readonly fills: readonly HTMLDivElement[];
  readonly text: HTMLSpanElement;
  readonly statusEl: HTMLSpanElement;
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
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return (value * 100) / max;
}

function createSidePanel(kind: 'enemy' | 'player'): SidePanelRefs {
  const isEnemy = kind === 'enemy';
  const accent = isEnemy ? C.crimson : C.cyan;
  const accentDim = isEnemy ? C.crimsonDim : C.cyanDim;

  const root = createEl(
    'div',
    `position:relative;flex:1;min-width:0;box-sizing:border-box;padding:5px 7px 5px;background:linear-gradient(180deg,rgba(32,24,62,0.94) 0%,rgba(14,10,30,0.96) 100%);border:1.5px solid ${accent};box-shadow:inset 0 1px 0 rgba(255,255,255,0.16),inset 0 0 0 1px rgba(255,209,102,0.28),0 4px 14px rgba(0,0,0,0.62);pointer-events:none;`,
  );
  root.className = isEnemy ? 'hud-side hud-side--enemy' : 'hud-side hud-side--player';

  // 四角精致炼金铆钉
  for (const corner of [
    'left:-2px;top:-2px;',
    'right:-2px;top:-2px;',
    'left:-2px;bottom:-2px;',
    'right:-2px;bottom:-2px;',
  ]) {
    root.append(
      createEl(
        'span',
        `position:absolute;${corner}width:4px;height:4px;background:${C.gold};transform:rotate(45deg);pointer-events:none;`,
      ),
    );
  }

  // 第一行：阵营名 + 血量数值
  const titleRow = createEl('div', 'display:flex;align-items:center;gap:4px;line-height:1.2;');
  const label = createEl(
    'span',
    `flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;color:${isEnemy ? '#ff8fa3' : C.cyan};letter-spacing:0.5px;text-shadow:1px 1px 0 ${C.bgDeep};`,
    '',
  );
  const hpText = createEl(
    'span',
    `flex:none;font-size:10px;font-weight:700;color:${isEnemy ? '#ffd0d8' : C.cyan};white-space:nowrap;font-variant-numeric:tabular-nums;text-shadow:1px 1px 0 ${C.bgDeep};`,
    '',
  );
  titleRow.append(label, hpText);

  // 紧凑血条
  const hpTrack = createEl(
    'div',
    `position:relative;margin-top:3px;height:12px;box-sizing:border-box;background:${C.bgDeep};border:1px solid ${accent};overflow:hidden;`,
  );
  const hpFill = createEl(
    'div',
    `height:100%;width:0%;background:repeating-linear-gradient(90deg,rgba(0,0,0,0) 0 6px,rgba(0,0,0,0.22) 6px 8px),linear-gradient(90deg,${isEnemy ? `${C.crimson},#ff7a3d` : `${C.cyan},#3b8cff`});transition:width 0.12s linear;`,
  );
  hpTrack.append(hpFill);

  // 第二行：心数像素图标 + 兵力角标 + 基地半血应急脉冲徽章
  const badgeRow = createEl('div', 'display:flex;align-items:center;gap:4px;margin-top:3px;');
  const heartsWrap = createEl(
    'span',
    'display:inline-flex;align-items:center;gap:1px;line-height:1;flex:none;',
  );
  const hearts: HTMLSpanElement[] = [];
  for (let i = 0; i < MAX_HEARTS; i += 1) {
    const heart = createEl(
      'span',
      `font-size:10px;line-height:1;color:#3a3558;text-shadow:1px 1px 0 ${C.bgDeep};`,
      '♡',
    );
    hearts.push(heart);
    heartsWrap.append(heart);
  }
  const unitCount = createEl(
    'span',
    `padding:1px 3px;box-sizing:border-box;border:1px solid ${accentDim};background:${C.bgOuter};color:${C.text};font-size:9px;font-weight:700;white-space:nowrap;`,
    '',
  );
  const emergencyBadge = createEl(
    'span',
    `display:none;padding:1px 3px;box-sizing:border-box;border:1px solid ${C.bgDeep};background:${C.gold};color:${C.bgDeep};font-size:9px;font-weight:700;white-space:nowrap;box-shadow:1px 1px 0 ${C.bgDeep};`,
    '应急脉冲',
  );
  badgeRow.append(heartsWrap, unitCount, emergencyBadge);

  // 第三行：紧凑顺境值条
  const prosperityRow = createEl(
    'div',
    `position:relative;display:flex;align-items:center;gap:4px;margin-top:3px;${isEnemy ? '' : 'pointer-events:auto;'}`,
  );
  const prosperityLabel = createEl(
    'span',
    `font-size:9px;color:${C.textDim};white-space:nowrap;letter-spacing:0.5px;`,
    '顺境',
  );
  const prosperityTrack = createEl(
    'div',
    `flex:1;height:7px;box-sizing:border-box;background:${C.bgDeep};border:1px solid ${accentDim};overflow:hidden;`,
  );
  const prosperityFill = createEl(
    'div',
    `height:100%;width:0%;background:linear-gradient(90deg,${C.gold},#ff7a3d);transition:width 0.12s linear;`,
  );
  prosperityTrack.append(prosperityFill);
  const prosperityValue = createEl(
    'span',
    `font-size:9px;color:${C.gold};white-space:nowrap;font-variant-numeric:tabular-nums;`,
    '',
  );
  prosperityRow.append(prosperityLabel, prosperityTrack, prosperityValue);

  root.append(titleRow, hpTrack, badgeRow, prosperityRow);

  return {
    root,
    label,
    hearts,
    unitCount,
    emergencyBadge,
    hpText,
    hpFill,
    prosperityValue,
    prosperityFill,
    prosperityRow,
  };
}

function createEnergyBar(): EnergyBarRefs {
  const root = createEl(
    'div',
    `position:absolute;left:8px;right:8px;bottom:8px;box-sizing:border-box;padding:6px 8px;background:rgba(11,10,24,0.95);border:2px solid ${C.gold};box-shadow:2px 2px 0 ${C.bgDeep};pointer-events:none;`,
  );
  const row = createEl('div', 'display:flex;align-items:center;gap:5px;');
  const label = createEl(
    'span',
    `font-size:9px;font-weight:700;color:${C.gold};white-space:nowrap;letter-spacing:0.5px;text-shadow:1px 1px 0 ${C.bgDeep};`,
    '部署能量',
  );
  const segmentsWrap = createEl('div', 'flex:1;display:flex;gap:2px;height:11px;');
  const segments: HTMLDivElement[] = [];
  const fills: HTMLDivElement[] = [];
  for (let i = 0; i < ENERGY_SEGMENTS; i += 1) {
    const segment = createEl(
      'div',
      `flex:1;position:relative;height:100%;box-sizing:border-box;background:${C.bgDeep};border:1px solid #2c2850;overflow:hidden;`,
    );
    const fill = createEl(
      'div',
      `height:100%;width:0%;background:${C.gold};transition:width 0.08s linear;`,
    );
    segment.append(fill);
    segments.push(segment);
    fills.push(fill);
    segmentsWrap.append(segment);
  }
  const text = createEl(
    'span',
    `font-size:10px;font-weight:700;color:${C.gold};white-space:nowrap;font-variant-numeric:tabular-nums;min-width:44px;text-align:right;text-shadow:1px 1px 0 ${C.bgDeep};`,
    '0/100',
  );
  const statusEl = createEl(
    'span',
    `font-size:9px;font-weight:700;color:${C.crimson};white-space:nowrap;display:none;`,
    '',
  );
  row.append(label, segmentsWrap, statusEl, text);
  root.append(row);
  return { root, segments, fills, text, statusEl };
}

/**
 * 9:16 竖屏 HUD（暗调蓝紫玻璃温室 × 绯红故障像素风）：
 * - 顶部紧凑双 1000 血条面板（我方冷青 / 敌方绯红）、心数像素图标、兵力角标、基地半血应急脉冲徽章；
 * - 紧凑顺境值条与阶段/回合徽章、绯红故障风格 Boss 血条/章节横幅/即死红线预警条；
 * - 底部 10 格像素实时部署能量条（缺省 0/100）。
 * 按冻结契约：所有数值只读渲染自 HudViewModel，组件内部不计算任何战斗/概率/顺境/能量回复/血量互换；
 * 血条互换期间仅切换 .hud-hp-swapped class，不弹任何剧透文字。
 */
export class PortraitHud {
  readonly element: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly anchors = new Map<UiAnchorSlot, HTMLElement>();
  private readonly enemyBar: SidePanelRefs;
  private readonly playerBar: SidePanelRefs;
  private readonly energyBar: EnergyBarRefs;
  private readonly phaseEl: HTMLSpanElement;
  private readonly countdownEl: HTMLSpanElement;
  private readonly bossPanelEl: HTMLDivElement;
  private readonly bossNameEl: HTMLDivElement;
  private readonly bossStageBadgeEl: HTMLSpanElement;
  private readonly bossSegments: readonly HTMLDivElement[];
  private readonly bossHpTextEl: HTMLDivElement;
  private readonly bossMechanicHintEl: HTMLDivElement;
  private readonly bossIntermissionWrapEl: HTMLDivElement;
  private readonly bossIntermissionFillEl: HTMLDivElement;
  private readonly bossIntermissionTextEl: HTMLDivElement;
  private readonly chapterBannerEl: HTMLDivElement;
  private readonly redlineBarEl: HTMLDivElement;
  private readonly counterBannerEl: HTMLDivElement;
  private readonly cutinOverlayEl: HTMLDivElement;
  private readonly cutinPortraitCanvas: HTMLCanvasElement;
  private readonly cutinTitleEl: HTMLDivElement;
  private readonly cutinSubtitleEl: HTMLDivElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly notarizeBtn: HTMLButtonElement;
  private readonly redactionBtn: HTMLButtonElement;
  private readonly rouletteBtn: HTMLButtonElement;
  private readonly overdraftBtn: HTMLButtonElement;
  private readonly roulettePanel: RevolverRoulettePanel;
  private readonly onToggleMute: (() => boolean) | null;
  private readonly onOpenMeta: ((target: PortraitMetaTarget) => void) | null;
  private readonly modeButtons = new Map<string, HTMLButtonElement>();
  private readonly ultimateMenuEl: HTMLDivElement;
  private readonly ultimateToggleBtn: HTMLButtonElement;
  private readonly ultimateButtons = new Map<string, HTMLButtonElement>();
  private readonly archiveMenuEl: HTMLDivElement;
  private readonly archiveToggleBtn: HTMLButtonElement;
  private readonly systemSlotsBarEl: HTMLDivElement;
  private lastSystemSlotsKey = '';
  private ultimateMenuOpen = false;
  private archiveMenuOpen = false;
  private readonly briefingEl: HTMLDivElement;
  private readonly briefingTitleEl: HTMLDivElement;
  private readonly briefingSubtitleEl: HTMLDivElement;
  private readonly briefingEntriesEl: HTMLDivElement;
  private readonly briefingHintEl: HTMLDivElement;
  private readonly briefingStartBtn: HTMLButtonElement;
  private lastBriefingKey = '';
  private latestHud: HudViewModel | null = null;
  private lastPhase: BattlePhase | null = null;
  private readonly modeBarEl: HTMLDivElement;
  private readonly handleOutsideClick = (event: PointerEvent): void => {
    if (!this.ultimateMenuOpen && !this.archiveMenuOpen) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (
      this.modeBarEl.contains(target) ||
      this.ultimateMenuEl.contains(target) ||
      this.archiveMenuEl.contains(target)
    ) {
      return;
    }
    this.ultimateMenuOpen = false;
    this.archiveMenuOpen = false;
    this.ultimateMenuEl.style.display = 'none';
    this.archiveMenuEl.style.display = 'none';
  };

  constructor(options: PortraitHudOptions) {
    this.onCommand = options.onCommand;
    this.onToggleMute = options.onToggleMute ?? null;
    this.onOpenMeta = options.onOpenMeta ?? null;
    this.element = createEl(
      'div',
      `position:absolute;inset:0;pointer-events:none;font-family:${PIXEL_FONT_FAMILY};color:${C.text};font-size:11px;line-height:1.25;font-variant-numeric:tabular-nums;`,
    );
    this.element.className = 'portrait-hud';

    // 顶部：紧凑双 1000 血条面板（我方左 / 敌方右）
    const topHud = createEl(
      'div',
      `position:absolute;left:0;right:0;top:0;padding:6px 8px 8px;box-sizing:border-box;display:flex;align-items:stretch;gap:6px;background:linear-gradient(180deg,rgba(11,10,24,0.97) 0%,rgba(11,10,24,0.86) 78%,rgba(11,10,24,0) 100%);pointer-events:none;`,
    );
    this.playerBar = createSidePanel('player');
    this.enemyBar = createSidePanel('enemy');
    topHud.append(this.playerBar.root, this.enemyBar.root);
    this.element.append(topHud);

    // 锚点：我方血条角落（供 UI_HIDDEN_AVATAR 挂载；无化身时透明不遮挡数值）
    const hpCornerAnchor = createEl(
      'div',
      'position:absolute;right:5px;top:22px;width:30px;height:30px;box-sizing:border-box;background:transparent;pointer-events:none;z-index:6;',
    );
    hpCornerAnchor.setAttribute('data-ui-anchor', 'HP_BAR_CORNER');
    this.playerBar.root.append(hpCornerAnchor);
    this.anchors.set('HP_BAR_CORNER', hpCornerAnchor);

    // 锚点：我方顺境值条
    const prosperityRowEl = this.playerBar.prosperityRow;
    prosperityRowEl.setAttribute('data-ui-anchor', 'PROSPERITY_BAR');
    this.anchors.set('PROSPERITY_BAR', prosperityRowEl);

    // 顶部主模式切换栏：4 键热区全部 >= 40px 高，字号清晰防误触
    const modeBar = createEl(
      'div',
      `position:absolute;left:8px;top:84px;display:flex;align-items:center;gap:4px;pointer-events:auto;z-index:7;white-space:nowrap;`,
    );
    this.modeBarEl = modeBar;
    const modeBtnBase = `min-height:40px;height:40px;padding:0 8px;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:0;font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:1px 1px 0 ${C.bgDeep};white-space:nowrap;`;
    for (const item of MODE_BUTTONS) {
      const btn = createEl(
        'button',
        `${modeBtnBase}border:2px solid ${C.cyanDim};background:${C.bgOuter};color:${C.textDim};`,
        item.label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.ultimateMenuOpen = false;
        this.archiveMenuOpen = false;
        this.ultimateMenuEl.style.display = 'none';
        this.archiveMenuEl.style.display = 'none';
        const hud = this.latestHud;
        this.onCommand({ type: 'SWITCH_SCENARIO', scenario: item.id, tick: hud?.tick ?? 0 });
      });
      this.modeButtons.set(item.id, btn);
      modeBar.append(btn);
    }

    this.ultimateToggleBtn = createEl(
      'button',
      `${modeBtnBase}border:2px solid ${C.goldDim};background:#211238;color:${C.gold};`,
      '🌌8Boss▾',
    );
    this.ultimateToggleBtn.type = 'button';
    this.ultimateToggleBtn.addEventListener('click', () => {
      this.ultimateMenuOpen = !this.ultimateMenuOpen;
      this.archiveMenuOpen = false;
      this.ultimateMenuEl.style.display = this.ultimateMenuOpen ? 'grid' : 'none';
      this.archiveMenuEl.style.display = 'none';
    });
    modeBar.append(this.ultimateToggleBtn);

    this.archiveToggleBtn = createEl(
      'button',
      `${modeBtnBase}border:2px solid ${C.cyanDim};background:#122238;color:${C.cyan};`,
      '📂档案▾',
    );
    this.archiveToggleBtn.type = 'button';
    this.archiveToggleBtn.addEventListener('click', () => {
      this.archiveMenuOpen = !this.archiveMenuOpen;
      this.ultimateMenuOpen = false;
      this.archiveMenuEl.style.display = this.archiveMenuOpen ? 'flex' : 'none';
      this.ultimateMenuEl.style.display = 'none';
    });
    modeBar.append(this.archiveToggleBtn);
    this.element.append(modeBar);

    // 8 大 Boss 2 列分组下拉（左：表层 4 Boss / 右：跨线 4 终极）
    this.ultimateMenuEl = createEl(
      'div',
      `position:absolute;left:16px;top:128px;display:none;grid-template-columns:1fr 1fr;gap:4px 6px;padding:6px;background:rgba(14,9,28,0.98);border:1.5px solid ${C.gold};box-shadow:0 6px 20px rgba(0,0,0,0.85);pointer-events:auto;z-index:45;`,
    );
    this.ultimateMenuEl.append(
      createEl('div', `font-size:9px;color:${C.cyan};font-weight:700;text-align:center;`, '表层 Boss'),
      createEl('div', `font-size:9px;color:${C.crimson};font-weight:700;text-align:center;`, '跨线终极'),
    );
    const makeBossItem = (item: { id: string; label: string }, isCross: boolean): HTMLButtonElement => {
      const btn = createEl(
        'button',
        `min-height:36px;padding:4px 8px;border:1px solid ${isCross ? C.crimson : C.cyanDim};background:${isCross ? '#2b0d24' : C.bgMid};color:${C.text};font-family:inherit;font-size:10.5px;font-weight:700;text-align:left;cursor:pointer;white-space:nowrap;`,
        item.label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.ultimateMenuOpen = false;
        this.ultimateMenuEl.style.display = 'none';
        const hud = this.latestHud;
        this.onCommand({ type: 'SWITCH_SCENARIO', scenario: item.id, tick: hud?.tick ?? 0 });
      });
      this.ultimateButtons.set(item.id, btn);
      return btn;
    };
    for (let i = 0; i < 4; i += 1) {
      this.ultimateMenuEl.append(
        makeBossItem(SURFACE_BOSS_BUTTONS[i], false),
        makeBossItem(ULTIMATE_BOSS_BUTTONS[i], true),
      );
    }
    this.element.append(this.ultimateMenuEl);

    // 档案与局外面板下拉
    this.archiveMenuEl = createEl(
      'div',
      `position:absolute;left:140px;top:128px;display:none;flex-direction:column;gap:4px;padding:5px;background:rgba(14,9,28,0.98);border:1.5px solid ${C.cyan};box-shadow:0 6px 20px rgba(0,0,0,0.85);pointer-events:auto;z-index:45;`,
    );
    for (const item of ARCHIVE_MENU_BUTTONS) {
      const btn = createEl(
        'button',
        `min-height:36px;padding:4px 10px;border:1px solid ${C.cyanDim};background:${C.bgMid};color:${C.text};font-family:inherit;font-size:10.5px;font-weight:700;text-align:left;cursor:pointer;white-space:nowrap;`,
        item.label,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        this.archiveMenuOpen = false;
        this.archiveMenuEl.style.display = 'none';
        this.onOpenMeta?.(item.target);
      });
      this.archiveMenuEl.append(btn);
    }
    this.element.append(this.archiveMenuEl);

    // 残缺系统槽位紧凑胶囊条（与左侧阶段徽章及右侧 2x 按钮同行居中，零重叠）
    this.systemSlotsBarEl = createEl(
      'div',
      `position:absolute;left:162px;right:94px;top:130px;display:none;align-items:center;justify-content:center;gap:3px;pointer-events:none;z-index:5;overflow:hidden;white-space:nowrap;`,
    );
    this.element.append(this.systemSlotsBarEl);

    // 顶部左侧：回合/阶段 + 倒计时像素徽章（与右侧加速按钮错开）
    const centerInfo = createEl(
      'div',
      `position:absolute;left:8px;top:130px;display:flex;align-items:center;gap:5px;padding:4px 8px;background:${C.bgMid};border:2px solid ${C.cyan};box-shadow:2px 2px 0 ${C.bgDeep};font-size:10px;white-space:nowrap;z-index:4;`,
    );
    this.phaseEl = createEl(
      'span',
      `color:${C.cyan};font-weight:700;letter-spacing:0.4px;`,
      '',
    );
    this.countdownEl = createEl('span', `color:${C.gold};font-weight:700;`, '');
    centerInfo.append(this.phaseEl, this.countdownEl);
    this.element.append(centerInfo);

    // 暗调琉璃 3 段 Boss 血条面板（P1 | P2 | P3 + 幕间返场倒计时条）
    this.bossPanelEl = createEl(
      'div',
      `position:absolute;left:5%;right:5%;top:192px;display:none;box-sizing:border-box;padding:6px 8px;background:linear-gradient(180deg,rgba(38,18,52,0.96) 0%,rgba(15,8,28,0.97) 100%);border:1.5px solid ${C.crimson};box-shadow:inset 0 1px 0 rgba(255,255,255,0.16),inset 0 0 0 1px rgba(255,209,102,0.34),0 6px 18px rgba(0,0,0,0.72);z-index:10;`,
    );
    const bossTopRow = createEl('div', 'display:flex;align-items:center;justify-content:space-between;gap:6px;');
    this.bossNameEl = createEl(
      'div',
      `font-size:11px;font-weight:700;color:#ffe4ea;letter-spacing:0.5px;text-shadow:1px 0 ${C.cyan},-1px 0 ${C.crimson};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      '',
    );
    this.bossStageBadgeEl = createEl(
      'span',
      `flex:none;padding:1px 5px;background:${C.bgDeep};border:1px solid ${C.gold};color:${C.gold};font-size:9px;font-weight:700;white-space:nowrap;`,
      'P1/3',
    );
    bossTopRow.append(this.bossNameEl, this.bossStageBadgeEl);

    const segRow = createEl('div', 'margin-top:4px;display:flex;gap:3px;height:10px;');
    const bossSegments: HTMLDivElement[] = [];
    for (let i = 0; i < 3; i += 1) {
      const track = createEl(
        'div',
        `flex:1;height:100%;box-sizing:border-box;background:${C.bgDeep};border:1px solid rgba(255,46,85,0.65);overflow:hidden;`,
      );
      const fill = createEl(
        'div',
        `height:100%;width:100%;background:linear-gradient(90deg,${C.crimson},#ff7a3d,${C.gold});transition:width 0.1s linear;`,
      );
      fill.className = 'alchemy-shimmer';
      track.append(fill);
      segRow.append(track);
      bossSegments.push(fill);
    }
    this.bossSegments = bossSegments;

    this.bossHpTextEl = createEl(
      'div',
      `margin-top:2px;font-size:9px;color:#ffd0d8;text-align:right;font-variant-numeric:tabular-nums;`,
      '',
    );

    this.bossMechanicHintEl = createEl(
      'div',
      `margin-top:3px;font-size:9px;line-height:1.35;color:${C.cyan};white-space:normal;word-break:break-word;`,
      '',
    );

    this.bossIntermissionWrapEl = createEl('div', 'margin-top:4px;display:none;');
    this.bossIntermissionTextEl = createEl(
      'div',
      `font-size:9px;color:${C.gold};font-weight:700;text-align:center;`,
      '',
    );
    const interTrack = createEl(
      'div',
      `margin-top:2px;height:5px;background:${C.bgDeep};border:1px solid ${C.gold};overflow:hidden;`,
    );
    this.bossIntermissionFillEl = createEl(
      'div',
      `height:100%;width:100%;background:linear-gradient(90deg,${C.cyan},${C.gold});transition:width 0.08s linear;`,
    );
    interTrack.append(this.bossIntermissionFillEl);
    this.bossIntermissionWrapEl.append(this.bossIntermissionTextEl, interTrack);

    this.bossPanelEl.append(
      bossTopRow,
      segRow,
      this.bossHpTextEl,
      this.bossMechanicHintEl,
      this.bossIntermissionWrapEl,
    );
    this.element.append(this.bossPanelEl);

    // 章节名横幅（紧贴 3 段 Boss 血条面板正下方，绝不压盖）
    this.chapterBannerEl = createEl(
      'div',
      `position:absolute;left:50%;top:302px;transform:translateX(-50%);width:88%;box-sizing:border-box;display:none;padding:4px 8px;background:rgba(21,16,42,0.94);border:1.5px solid ${C.gold};box-shadow:0 2px 10px rgba(0,0,0,0.65);color:${C.gold};font-size:11px;font-weight:700;text-align:center;letter-spacing:0.6px;text-shadow:1px 0 ${C.crimson},-1px 0 ${C.cyan};z-index:9;`,
    );
    this.element.append(this.chapterBannerEl);

    // 即死红线预警条
    this.redlineBarEl = createEl(
      'div',
      `position:absolute;left:50%;top:332px;transform:translateX(-50%);width:90%;box-sizing:border-box;display:none;padding:5px 10px;background:rgba(74,10,26,0.94);border:1.5px solid ${C.crimson};box-shadow:0 2px 12px rgba(255,46,85,0.45);color:#ffe8ec;font-size:10px;font-weight:700;text-align:center;letter-spacing:0.5px;z-index:12;`,
    );
    this.element.append(this.redlineBarEl);

    // 顶部血条互换「盖章公证」绯红印章（HP_BAR_SWAP 生效时闪现，每波限 1 次）
    this.notarizeBtn = createEl(
      'button',
      `position:absolute;left:50%;top:28px;transform:translateX(-50%);display:none;padding:3px 9px;border-radius:3px;border:2px solid ${C.gold};background:linear-gradient(90deg,#7a1026,#c41d3d);color:${C.gold};font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;pointer-events:auto;box-shadow:0 0 14px rgba(255,46,85,0.75);z-index:22;white-space:nowrap;`,
      '印 · 盖章公证',
    );
    this.notarizeBtn.type = 'button';
    this.notarizeBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud || !hud.hpSwapScamId) return;
      this.onCommand({ type: 'HIJACK_SCAM', scamId: hud.hpSwapScamId, tick: hud.tick });
    });
    this.element.append(this.notarizeBtn);

    // 静音切换小图标（40×40 热区，无调试按钮时贴右对齐，有调试按钮时贴其左侧）
    this.muteBtn = createEl(
      'button',
      `position:absolute;right:${options.debugVisible ? '86px' : '8px'};top:84px;width:40px;height:40px;line-height:36px;padding:0;border-radius:2px;border:1.5px solid ${C.cyanDim};background:${C.bgOuter};color:${C.cyan};font-family:inherit;font-size:14px;cursor:pointer;pointer-events:auto;z-index:8;`,
      '🔊',
    );
    this.muteBtn.type = 'button';
    this.muteBtn.title = '切换程序化音效静音';
    this.muteBtn.addEventListener('click', () => {
      if (!this.onToggleMute) return;
      const muted = this.onToggleMute();
      setText(this.muteBtn, muted ? '🔇' : '🔊');
      this.muteBtn.style.borderColor = muted ? C.crimson : C.cyanDim;
    });
    this.element.append(this.muteBtn);

    // Boss 进场 / 撤退 / 进化破屏 Cut-in 横幅（严格位于 bossPanel + chapterBanner 下方，0px 重叠）
    this.cutinOverlayEl = createEl(
      'div',
      `position:absolute;left:0;right:0;top:326px;display:none;align-items:center;gap:10px;padding:7px 14px;box-sizing:border-box;background:linear-gradient(90deg,rgba(9,6,18,0.96) 0%,rgba(66,12,34,0.94) 55%,rgba(9,6,18,0.92) 100%);border-top:2px solid ${C.gold};border-bottom:2px solid ${C.crimson};box-shadow:0 0 24px rgba(255,46,85,0.45);pointer-events:none;z-index:58;`,
    );
    this.cutinPortraitCanvas = document.createElement('canvas');
    this.cutinPortraitCanvas.width = 136;
    this.cutinPortraitCanvas.height = 136;
    this.cutinPortraitCanvas.style.cssText = `width:68px;height:68px;flex:none;border:2px solid ${C.gold};box-shadow:0 0 12px rgba(255,46,85,0.5);background:${C.bgDeep};`;
    const cutinTextCol = createEl('div', 'flex:1;min-width:0;');
    this.cutinTitleEl = createEl(
      'div',
      `font-size:17px;font-weight:700;color:${C.gold};letter-spacing:1.2px;text-shadow:2px 0 ${C.crimson},-1px 0 ${C.cyan};`,
      '',
    );
    this.cutinSubtitleEl = createEl(
      'div',
      `margin-top:4px;font-size:10px;color:#ffd0d8;font-weight:700;letter-spacing:0.4px;`,
      '',
    );
    cutinTextCol.append(this.cutinTitleEl, this.cutinSubtitleEl);
    this.cutinOverlayEl.append(this.cutinPortraitCanvas, cutinTextCol);
    this.element.append(this.cutinOverlayEl);

    // 中央概念反制大字横幅（z-index 60，高于假广告弹窗，确保反制高光绝不被遮挡）
    this.counterBannerEl = createEl(
      'div',
      `position:absolute;left:4%;right:4%;top:38.5%;transform:translateY(-50%);box-sizing:border-box;display:none;padding:9px 10px;background:rgba(7,6,15,0.94);border:2px solid ${C.crimson};box-shadow:0 0 0 2px ${C.cyan},4px 4px 0 ${C.bgDeep};color:${C.gold};font-size:13px;font-weight:700;text-align:center;letter-spacing:0.6px;text-shadow:1px 1px 0 ${C.crimson};pointer-events:none;z-index:60;`,
    );
    this.element.append(this.counterBannerEl);

    // 来袭警报 / 备战波次预览面板（PREP 阶段显示）
    this.briefingEl = createEl(
      'div',
      `position:absolute;left:6%;right:6%;top:23%;display:none;box-sizing:border-box;padding:10px 10px 9px;background:rgba(15,10,28,0.96);border:2px solid ${C.crimson};box-shadow:4px 4px 0 ${C.bgDeep};pointer-events:auto;z-index:15;text-align:center;`,
    );
    this.briefingTitleEl = createEl(
      'div',
      `font-size:13px;font-weight:700;color:${C.gold};letter-spacing:0.8px;text-shadow:1px 0 ${C.crimson},-1px 0 ${C.cyan};`,
      '',
    );
    this.briefingSubtitleEl = createEl(
      'div',
      `margin-top:3px;font-size:10px;color:#ffd0d8;font-weight:700;`,
      '',
    );
    this.briefingEntriesEl = createEl(
      'div',
      'display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:8px;',
    );
    this.briefingHintEl = createEl(
      'div',
      `margin-top:8px;padding:4px 6px;background:${C.bgDeep};border:1px solid ${C.cyanDim};color:${C.cyan};font-size:9px;line-height:1.35;`,
      '',
    );
    this.briefingStartBtn = createEl(
      'button',
      `margin-top:8px;padding:5px 14px;border-radius:0;border:2px solid ${C.bgDeep};background:${C.gold};color:${C.bgDeep};font-family:inherit;font-size:11px;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 ${C.crimson};`,
      '⚔ 立即开战',
    );
    this.briefingStartBtn.type = 'button';
    this.briefingStartBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'START_COMBAT_NOW', tick: hud.tick });
    });
    this.briefingEl.append(
      this.briefingTitleEl,
      this.briefingSubtitleEl,
      this.briefingEntriesEl,
      this.briefingHintEl,
      this.briefingStartBtn,
    );
    this.element.append(this.briefingEl);

    // 2 倍速按钮（锚点：SPEED_BTN，位于右侧与左侧阶段徽章同行错开）
    const speedAnchor = createEl(
      'div',
      'position:absolute;right:8px;top:130px;pointer-events:auto;z-index:6;',
    );
    speedAnchor.setAttribute('data-ui-anchor', 'SPEED_BTN');
    this.speedBtn = createEl(
      'button',
      `display:block;padding:4px 8px;border-radius:0;border:2px solid ${C.cyan};background:${C.bgMid};color:${C.cyan};font-family:inherit;font-size:10px;font-weight:700;line-height:1.2;cursor:pointer;box-shadow:2px 2px 0 ${C.bgDeep};white-space:nowrap;`,
      '2x加速 关',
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

    // 桌边禁忌道具栏（位于卡槽下方、能量条正上方）：红笔 / 恶魔左轮轮盘 / 透支
    const deskBar = createEl(
      'div',
      'position:absolute;left:8px;right:8px;bottom:44px;display:flex;justify-content:space-between;gap:5px;pointer-events:none;z-index:10;',
    );
    this.redactionBtn = createEl(
      'button',
      `flex:1;padding:3px 4px;border-radius:3px;border:1.5px solid ${C.crimson};background:linear-gradient(90deg,rgba(62,12,28,0.94),rgba(26,12,34,0.94));color:#ffd6de;font-family:inherit;font-size:9.5px;font-weight:700;cursor:pointer;pointer-events:auto;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      '✒ 红笔 (1)',
    );
    this.redactionBtn.type = 'button';
    this.redactionBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'USE_DESK_TOOL', toolId: 'REDACTION', tick: hud.tick });
    });

    this.rouletteBtn = createEl(
      'button',
      `flex:1.18;padding:3px 4px;border-radius:3px;border:1.5px solid ${C.gold};background:linear-gradient(90deg,rgba(78,24,42,0.96),rgba(54,34,14,0.96));color:${C.gold};font-family:inherit;font-size:9.5px;font-weight:700;cursor:pointer;pointer-events:auto;box-shadow:inset 0 1px 0 rgba(255,255,255,0.2),0 2px 10px rgba(255,209,102,0.28);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      '🔫 轮盘 2🔴4⚪',
    );
    this.rouletteBtn.type = 'button';
    this.rouletteBtn.addEventListener('click', () => {
      const opened = this.roulettePanel.toggle();
      const hud = this.latestHud;
      if (opened && hud) {
        this.roulettePanel.render(hud.roulette, hud.tick, hud.player.deployEnergy ?? 0);
      }
    });

    this.overdraftBtn = createEl(
      'button',
      `flex:1;padding:3px 4px;border-radius:3px;border:1.5px solid ${C.goldDim};background:linear-gradient(90deg,rgba(56,38,12,0.94),rgba(26,18,36,0.94));color:${C.gold};font-family:inherit;font-size:9.5px;font-weight:700;cursor:pointer;pointer-events:auto;box-shadow:0 2px 8px rgba(0,0,0,0.65);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      '⛓ 透支 (1)',
    );
    this.overdraftBtn.type = 'button';
    this.overdraftBtn.addEventListener('click', () => {
      const hud = this.latestHud;
      if (!hud) return;
      this.onCommand({ type: 'USE_DESK_TOOL', toolId: 'OVERDRAFT', tick: hud.tick });
    });
    deskBar.append(this.redactionBtn, this.rouletteBtn, this.overdraftBtn);
    this.element.append(deskBar);

    // 恶魔左轮 · 琉璃俄罗斯轮盘浮层面板
    this.roulettePanel = new RevolverRoulettePanel({
      onCommand: (cmd) => this.onCommand(cmd),
      onClose: () => {
        this.rouletteBtn.style.borderColor = C.gold;
      },
    });
    this.element.append(this.roulettePanel.element);

    // 底部：10 格像素实时部署能量条
    this.energyBar = createEnergyBar();
    this.element.append(this.energyBar.root);
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', this.handleOutsideClick);
    }
  }

  /** 60fps 视觉刷新入口（转发给旋转六膛弹巢面板） */
  renderVisualFrame(dtMs: number): void {
    this.roulettePanel.renderVisualFrame(dtMs);
  }

  setDebugVisible(visible: boolean): void {
    this.muteBtn.style.right = visible ? '86px' : '8px';
  }

  /** 渲染一帧只读 HUD 视图模型 */
  render(hud: HudViewModel): void {
    this.latestHud = hud;

    this.renderSide(this.enemyBar, hud.enemy);
    this.renderSide(this.playerBar, hud.player);
    this.renderEnergy(hud);
    this.renderDeskTools(hud);

    setText(this.phaseEl, `第 ${hud.round} 回合 · ${PHASE_LABELS[hud.phase]}`);
    const showCountdown =
      (hud.phase === 'PREP' || hud.phase === 'DRAFT') && hud.countdownDisplayedSec > 0;
    this.countdownEl.style.display = showCountdown ? 'inline' : 'none';
    if (showCountdown) {
      setText(this.countdownEl, `倒计时 ${hud.countdownDisplayedSec}s`);
    }

    // 同步顶部主模式按钮高亮态（联机 PVP_ONLINE 下锁定模式与加速按钮，防误切回单机）
    const activeMode = hud.activeScenarioId ?? 'SIEGE_NIGHTMARE';
    const isOnline = activeMode === 'PVP_ONLINE';
    if (this.lastPhase !== null && this.lastPhase !== hud.phase) {
      this.ultimateMenuOpen = false;
      this.archiveMenuOpen = false;
      this.ultimateMenuEl.style.display = 'none';
      this.archiveMenuEl.style.display = 'none';
    }
    this.lastPhase = hud.phase;

    for (const [id, btn] of this.modeButtons) {
      const selected = id === activeMode;
      btn.disabled = isOnline;
      btn.style.opacity = isOnline ? '0.42' : '1';
      btn.style.cursor = isOnline ? 'not-allowed' : 'pointer';
      btn.style.borderColor = selected
        ? id === 'SIEGE_NIGHTMARE'
          ? C.crimson
          : C.cyan
        : C.cyanDim;
      btn.style.background = selected
        ? id === 'SIEGE_NIGHTMARE'
          ? '#3a0a16'
          : '#163042'
        : C.bgOuter;
      this.modeButtons.get(id)!.style.color = selected ? C.gold : C.textDim;
    }
    const isUltimateSelected =
      SURFACE_BOSS_BUTTONS.some((u) => u.id === activeMode) ||
      ULTIMATE_BOSS_BUTTONS.some((u) => u.id === activeMode);
    this.ultimateToggleBtn.disabled = isOnline;
    this.ultimateToggleBtn.style.opacity = isOnline ? '0.42' : '1';
    this.ultimateToggleBtn.style.cursor = isOnline ? 'not-allowed' : 'pointer';
    this.ultimateToggleBtn.style.borderColor = isUltimateSelected ? C.crimson : C.goldDim;
    this.ultimateToggleBtn.style.background = isUltimateSelected ? '#451234' : '#211238';
    this.speedBtn.disabled = isOnline;
    this.speedBtn.style.opacity = isOnline ? '0.42' : '1';
    this.speedBtn.style.cursor = isOnline ? 'not-allowed' : 'pointer';
    for (const [id, btn] of this.ultimateButtons) {
      btn.style.borderColor = id === activeMode ? C.gold : C.purple;
      btn.style.color = id === activeMode ? C.gold : C.text;
    }
    this.renderSystemSlots(hud.systemSlotEvaluations ?? []);

    // 渲染来袭警报 / 备战预览面板
    const briefing = hud.waveBriefing ?? null;
    if (hud.phase === 'PREP' && briefing !== null) {
      this.briefingEl.style.display = 'block';
      setText(this.briefingTitleEl, briefing.title);
      setText(this.briefingSubtitleEl, briefing.subtitle);
      setText(this.briefingHintEl, briefing.counterHint);
      setText(this.briefingStartBtn, `⚔ 立即开战 (${briefing.countdownSec}s)`);

      const key = `${hud.round}:${briefing.entries.map((e) => `${e.unitId}x${e.count}`).join(',')}`;
      if (key !== this.lastBriefingKey) {
        this.lastBriefingKey = key;
        const nodes: HTMLElement[] = [];
        for (const entry of briefing.entries) {
          const chip = createEl(
            'div',
            `display:flex;align-items:center;gap:4px;padding:3px 6px;background:${entry.isBoss ? '#2c0f2e' : C.bgMid};border:1px solid ${entry.isBoss ? C.purple : C.crimson};font-size:10px;color:${entry.isBoss ? C.gold : C.text};font-weight:700;`,
          );
          const icon = createCharacterPortraitCanvas(entry.spriteId, 28, hud.tick);
          icon.style.border = `1px solid ${entry.isBoss ? C.purple : C.goldDim}`;
          const label = createEl('span', '', `${entry.name} ×${entry.count}`);
          chip.append(icon, label);
          nodes.push(chip);
        }
        this.briefingEntriesEl.replaceChildren(...nodes);
      }
    } else {
      this.briefingEl.style.display = 'none';
    }

    if (hud.bossName !== null) {
      this.bossPanelEl.style.display = 'block';
      const phaseIdx = hud.bossPhaseIndex ?? 1;
      const maxPhases = Math.max(1, hud.bossMaxPhases ?? 3);
      const phaseHp = hud.bossDisplayedHp;
      const phaseMaxHp = hud.bossMaxHp > 0 ? hud.bossMaxHp : 1;
      const stageState = hud.bossStageState ?? 'ENGAGED';

      setText(this.bossNameEl, hud.bossName);
      setText(
        this.bossStageBadgeEl,
        stageState === 'INTERMISSION'
          ? '幕间休整'
          : stageState === 'RETREATING'
            ? '撤退中'
            : stageState === 'RETURNING'
              ? '进化返场!'
              : `P${phaseIdx}/${maxPhases}`,
      );

      for (let i = 0; i < this.bossSegments.length; i += 1) {
        const segNum = i + 1;
        const track = this.bossSegments[i].parentElement;
        if (track) {
          track.style.display = segNum <= maxPhases ? 'block' : 'none';
        }
        if (segNum < phaseIdx) {
          setWidthPercent(this.bossSegments[i], 0);
        } else if (segNum === phaseIdx) {
          setWidthPercent(
            this.bossSegments[i],
            stageState === 'INTERMISSION' || stageState === 'RETREATING'
              ? 0
              : ratioPercent(phaseHp, phaseMaxHp),
          );
        } else {
          setWidthPercent(this.bossSegments[i], 100);
        }
      }

      setText(
        this.bossHpTextEl,
        stageState === 'INTERMISSION'
          ? `下一阶段：${hud.bossNextPhaseTitle ?? ''}`
          : `P${phaseIdx} HP ${phaseHp}/${hud.bossMaxHp}`,
      );
      setText(this.bossMechanicHintEl, hud.bossMechanicHint ?? '');
      this.bossMechanicHintEl.style.display = hud.bossMechanicHint ? 'block' : 'none';

      if (stageState === 'INTERMISSION' && (hud.bossIntermissionTicksRemaining ?? 0) > 0) {
        const rem = hud.bossIntermissionTicksRemaining ?? 0;
        const maxT = Math.max(1, hud.bossIntermissionMaxTicks ?? 160);
        const sec = Math.max(0, Math.ceil(rem / TICK_RATE));
        this.bossIntermissionWrapEl.style.display = 'block';
        setText(
          this.bossIntermissionTextEl,
          `穹顶幕间休整 · ${hud.bossNextPhaseTitle ?? '进化返场'} 倒计时 ${sec}s（点穹顶裂隙可提前震落！）`,
        );
        setWidthPercent(this.bossIntermissionFillEl, ratioPercent(rem, maxT));
      } else {
        this.bossIntermissionWrapEl.style.display = 'none';
        setText(this.bossIntermissionTextEl, '');
        setWidthPercent(this.bossIntermissionFillEl, 0);
      }
    } else {
      this.bossPanelEl.style.display = 'none';
      this.bossIntermissionWrapEl.style.display = 'none';
      setText(this.bossIntermissionTextEl, '');
    }

    // 破屏 Cut-in 横幅
    const cutinText = hud.bossCutinText ?? null;
    if (cutinText !== null && hud.bossId) {
      this.cutinOverlayEl.style.display = 'flex';
      setText(this.cutinTitleEl, cutinText);
      setText(this.cutinSubtitleEl, hud.bossCutinSubtitle ?? '');
      drawBossCutinPortrait(
        this.cutinPortraitCanvas,
        hud.bossId,
        hud.bossPhaseIndex ?? 1,
        hud.tick,
      );
    } else {
      this.cutinOverlayEl.style.display = 'none';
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
      // 基于逻辑 tick 的确定性故障闪烁（不使用任何原生时间 API）
      this.redlineBarEl.style.background = hud.tick % 10 < 5 ? '#6b1024' : '#3a0a16';
    } else {
      this.redlineBarEl.style.display = 'none';
    }

    // 中央概念反制横幅（当 Cut-in 同时出现时自动下移错开，绝不打架互盖）
    const hasCutin = cutinText !== null && Boolean(hud.bossId);
    const counterText = hud.counterBannerText ?? null;
    if (counterText !== null && counterText.length > 0) {
      const jitterX = hud.tick % 4 < 2 ? -1 : 1;
      this.counterBannerEl.style.display = 'block';
      this.counterBannerEl.style.top = hasCutin ? '428px' : '360px';
      this.counterBannerEl.style.transform = `translate(${jitterX}px, 0)`;
      setText(this.counterBannerEl, counterText);
    } else {
      this.counterBannerEl.style.display = 'none';
    }

    // 血条互换「盖章公证」印章显隐
    const showNotarize = hud.hpSwapNotarizeAvailable === true && Boolean(hud.hpSwapScamId);
    this.notarizeBtn.style.display = showNotarize ? 'block' : 'none';

    // 血条互换期间不弹任何剧透文字，仅切换 .hud-hp-swapped 供轻量视觉故障效果使用
    this.element.classList.toggle('hud-hp-swapped', hud.isHpSwapped);

    const enemySpeedScam = hud.activeScams.some(
      (scam) => scam.type === 'UNILATERAL_SPEED_UP' && scam.targetFaction === 'ENEMY',
    );
    if (enemySpeedScam) {
      const shakeX = hud.tick % 2 === 0 ? -1 : 1;
      setText(this.speedBtn, '2x [敌方专属!]');
      this.speedBtn.setAttribute('aria-pressed', 'true');
      this.speedBtn.style.background = '#4a0b1d';
      this.speedBtn.style.color = C.gold;
      this.speedBtn.style.borderColor = C.crimson;
      this.speedBtn.style.transform = `translate(${shakeX}px, 0)`;
    } else {
      setText(this.speedBtn, hud.speed2xActive ? '2x加速 开' : '2x加速 关');
      this.speedBtn.setAttribute('aria-pressed', hud.speed2xActive ? 'true' : 'false');
      this.speedBtn.style.transform = 'none';
      if (hud.speed2xActive) {
        this.speedBtn.style.background = C.cyan;
        this.speedBtn.style.color = C.bgOuter;
        this.speedBtn.style.borderColor = C.gold;
      } else {
        this.speedBtn.style.background = C.bgMid;
        this.speedBtn.style.color = C.cyan;
        this.speedBtn.style.borderColor = C.cyan;
      }
    }
  }

  /** 暴露锚点 DOM（SPEED_BTN / HP_BAR_CORNER / PROSPERITY_BAR）供 UI_HIDDEN_AVATAR 挂载 */
  getAnchorElement(slot: UiAnchorSlot): HTMLElement | null {
    return this.anchors.get(slot) ?? null;
  }

  mount(container: HTMLElement): void {
    container.append(this.element);
  }

  destroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this.handleOutsideClick);
    }
    this.element.remove();
  }

  private renderSide(refs: SidePanelRefs, side: HudSideView): void {
    setText(refs.label, side.label);
    for (let i = 0; i < refs.hearts.length; i += 1) {
      const heart = refs.hearts[i];
      const filled = i < side.hearts;
      setText(heart, filled ? '♥' : '♡');
      heart.style.color = filled ? C.crimson : '#3a3558';
    }
    setText(refs.unitCount, `兵力 ${side.unitCount}`);

    const pulseReady = side.emergencyPulseReady === true;
    const pulseFlashing = pulseReady && (side.emergencyPulseFlashTicks ?? 0) > 0;
    refs.emergencyBadge.style.display = pulseReady ? 'inline-block' : 'none';
    if (pulseReady) {
      setText(refs.emergencyBadge, pulseFlashing ? '脉冲爆发' : '应急脉冲');
      refs.emergencyBadge.style.background = pulseFlashing ? C.crimson : C.gold;
      refs.emergencyBadge.style.color = pulseFlashing ? '#ffffff' : C.bgDeep;
    }

    const maxHp = side.maxHp > 0 ? side.maxHp : BASE_MAX_HP;
    setText(refs.hpText, `${side.hp}/${side.maxHp > 0 ? side.maxHp : BASE_MAX_HP}`);
    setWidthPercent(refs.hpFill, ratioPercent(side.hp, maxHp));
    setText(refs.prosperityValue, `${side.prosperity.value}/${PROSPERITY_MAX}`);
    setWidthPercent(refs.prosperityFill, ratioPercent(side.prosperity.value, PROSPERITY_MAX));
  }

  private renderEnergy(hud: HudViewModel): void {
    const side = hud.player;
    const rawMax = side.deployEnergyMax ?? DEPLOY_ENERGY_MAX;
    const energyMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : DEPLOY_ENERGY_MAX;
    const rawEnergy = side.deployEnergy ?? 0;
    const energy = Number.isFinite(rawEnergy)
      ? Math.max(0, Math.min(energyMax, rawEnergy))
      : 0;
    const ratio = energy / energyMax;
    const lockTicks = hud.energyLockTicks ?? 0;
    const overheatStacks = hud.deployOverheatStacks ?? 0;

    for (let i = 0; i < this.energyBar.fills.length; i += 1) {
      const segmentRatio = Math.max(0, Math.min(1, ratio * ENERGY_SEGMENTS - i));
      setWidthPercent(this.energyBar.fills[i], segmentRatio * 100);
      this.energyBar.fills[i].style.background = lockTicks > 0 ? '#777294' : C.gold;
      this.energyBar.segments[i].style.borderColor =
        lockTicks > 0 ? '#ff2e55' : segmentRatio > 0 ? C.gold : '#2c2850';
    }

    if (lockTicks > 0) {
      const sec = Math.max(1, Math.ceil(lockTicks / TICK_RATE));
      this.energyBar.statusEl.style.display = 'inline';
      this.energyBar.statusEl.style.color = C.crimson;
      setText(this.energyBar.statusEl, `⛓锁定${sec}s`);
    } else if (overheatStacks > 0) {
      this.energyBar.statusEl.style.display = 'inline';
      this.energyBar.statusEl.style.color = '#ff8a4c';
      setText(this.energyBar.statusEl, `🔥过热+${overheatStacks * DEPLOY_OVERHEAT_TAX_PER_STACK}`);
    } else {
      this.energyBar.statusEl.style.display = 'none';
    }
    setText(this.energyBar.text, `${energy}/${energyMax}`);
  }

  private renderDeskTools(hud: HudViewModel): void {
    const tools = hud.deskTools ?? [];
    const redaction = tools.find((t) => t.toolId === 'REDACTION');
    const overdraft = tools.find((t) => t.toolId === 'OVERDRAFT');

    const redUses = redaction?.usesRemaining ?? 0;
    this.redactionBtn.disabled = redUses <= 0;
    this.redactionBtn.style.opacity = redUses > 0 ? '1' : '0.42';
    setText(this.redactionBtn, redUses > 0 ? `✒ 红笔 (${redUses})` : '✒ 已划掉');

    const ovUses = overdraft?.usesRemaining ?? 0;
    this.overdraftBtn.disabled = ovUses <= 0;
    this.overdraftBtn.style.opacity = ovUses > 0 ? '1' : '0.42';
    setText(this.overdraftBtn, ovUses > 0 ? `⛓ 透支 (${ovUses})` : '⛓ 已透支');

    const r = hud.roulette;
    if (hud.phase === 'ROUND_RESULT' || hud.phase === 'MATCH_END') {
      this.roulettePanel.hide();
    }
    const canUseRoulette = hud.phase === 'COMBAT' || hud.phase === 'PREP';
    this.rouletteBtn.disabled = !canUseRoulette || !r;
    this.rouletteBtn.style.opacity = canUseRoulette && r ? '1' : '0.42';
    if (r) {
      if (r.reloadTicksRemaining > 0) {
        const sec = Math.max(1, Math.ceil(r.reloadTicksRemaining / TICK_RATE));
        setText(this.rouletteBtn, `♻ 装填 ${sec}s`);
      } else {
        setText(
          this.rouletteBtn,
          r.sawedOffActive
            ? `🪚 轮盘 ${r.liveRemaining}🔴${r.blankRemaining}⚪`
            : `🔫 轮盘 ${r.liveRemaining}🔴${r.blankRemaining}⚪`,
        );
      }
      this.rouletteBtn.style.borderColor = r.sawedOffActive
        ? hud.tick % 4 < 2
          ? C.crimson
          : C.gold
        : this.roulettePanel.isVisible()
          ? C.cyan
          : C.gold;
      this.roulettePanel.render(r, hud.tick, hud.player.deployEnergy ?? 0);
    }
  }

  private renderSystemSlots(evals: readonly SystemSlotEvaluation[]): void {
    if (evals.length === 0) {
      this.systemSlotsBarEl.style.display = 'none';
      if (this.lastSystemSlotsKey !== '') {
        this.lastSystemSlotsKey = '';
        this.systemSlotsBarEl.replaceChildren();
      }
      return;
    }
    const key = evals
      .map((e) => `${e.systemId}:${e.effectivenessBps}:${e.disabledByBoss ? 1 : 0}`)
      .join(',');
    this.systemSlotsBarEl.style.display = 'flex';
    if (key === this.lastSystemSlotsKey) return;
    this.lastSystemSlotsKey = key;

    const nodes: HTMLElement[] = [];
    for (const item of evals) {
      const conflicted = item.conflictedWith.length > 0;
      const border = item.disabledByBoss
        ? '#555270'
        : conflicted
          ? C.crimson
          : C.cyanDim;
      const color = item.disabledByBoss ? '#807c99' : conflicted ? '#ff8fa3' : C.cyan;
      const decor = item.disabledByBoss ? 'text-decoration:line-through;' : '';
      const label = item.disabledByBoss
        ? `${item.systemId}✕`
        : conflicted
          ? `${item.systemId}⚡`
          : item.systemId;
      const pill = createEl(
        'span',
        `padding:1px 4px;border:1px solid ${border};background:rgba(11,10,24,0.92);color:${color};font-size:8px;font-weight:700;${decor}`,
        label,
      );
      nodes.push(pill);
    }
    this.systemSlotsBarEl.replaceChildren(...nodes);
  }
}
