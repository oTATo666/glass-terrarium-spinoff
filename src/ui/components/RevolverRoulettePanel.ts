import type {
  PlayerCommand,
  RouletteActionType,
  RouletteChamberSlotState,
  RouletteViewModel,
} from '@/types';
import {
  ROULETTE_CHAMBER_COUNT,
  ROULETTE_MANUAL_RELOAD_ENERGY_COST,
  TICK_RATE,
} from '@/types';
import { PIXEL_FONT_FAMILY, PIXEL_UI_COLORS as C } from './pixelCanvas';

export interface RevolverRoulettePanelOptions {
  readonly onCommand: (cmd: PlayerCommand) => void;
  readonly onClose: () => void;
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

/**
 * 恶魔左轮 · 琉璃俄罗斯轮盘浮层面板
 * - 116×116（2× HiDPI 232×232）Canvas 旋转 6 膛弹巢，零 ctx.filter / 零 shadowBlur；
 * - 零 innerHTML / 零 backdrop-filter / 零原生随机与时间；
 * - 完整呈现：实弹/空包剩余数、安全率百分比、连胜计数、偷看/锯管/洗膛/换弹道具与双开火按钮。
 */
export class RevolverRoulettePanel {
  readonly element: HTMLDivElement;
  private readonly panelEl: HTMLDivElement;
  private readonly onCommand: (cmd: PlayerCommand) => void;
  private readonly onClose: () => void;
  private readonly magBadgeEl: HTMLSpanElement;
  private readonly cylinderCanvas: HTMLCanvasElement;
  private readonly cylinderCtx: CanvasRenderingContext2D | null;
  private readonly countEl: HTMLDivElement;
  private readonly oddsEl: HTMLDivElement;
  private readonly streakEl: HTMLDivElement;
  private readonly peekBtn: HTMLButtonElement;
  private readonly sawBtn: HTMLButtonElement;
  private readonly spinBtn: HTMLButtonElement;
  private readonly reloadBtn: HTMLButtonElement;
  private readonly outcomeEl: HTMLDivElement;
  private readonly shootEnemyBtn: HTMLButtonElement;
  private readonly shootEnemySubEl: HTMLSpanElement;
  private readonly shootSelfBtn: HTMLButtonElement;
  private readonly shootSelfSubEl: HTMLSpanElement;

  private isOpen = false;
  private latestTick = 0;
  private latestVm: RouletteViewModel | null = null;
  private lastDrumAngle = 0;
  private lastRenderMag = 0;
  private lastActionSeenTick = -1;
  private spinBurstFrames = 0;
  private visualAccumMs = 0;

  constructor(options: RevolverRoulettePanelOptions) {
    this.onCommand = options.onCommand;
    this.onClose = options.onClose;

    this.element = createEl(
      'div',
      `position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(7,6,15,0.62);pointer-events:auto;z-index:48;font-family:${PIXEL_FONT_FAMILY};color:${C.text};`,
    );
    this.element.className = 'roulette-backdrop';

    this.panelEl = createEl(
      'div',
      `position:relative;width:90%;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:11px 11px 10px;border-radius:6px;background:linear-gradient(180deg,rgba(32,18,46,0.98) 0%,rgba(12,8,24,0.99) 100%);border:2px solid ${C.gold};box-shadow:inset 0 1px 0 rgba(255,255,255,0.2),inset 0 0 0 1px rgba(255,46,85,0.45),0 14px 44px rgba(0,0,0,0.88);font-family:${PIXEL_FONT_FAMILY};color:${C.text};pointer-events:auto;`,
    );
    this.panelEl.className = 'roulette-panel';
    this.element.append(this.panelEl);

    // 顶栏：标题 + 弹匣号 + 收起按钮
    const header = createEl(
      'div',
      `display:flex;align-items:center;gap:6px;padding-bottom:6px;border-bottom:1px solid rgba(255,209,102,0.28);`,
    );
    const title = createEl(
      'div',
      `flex:1;min-width:0;font-size:13px;font-weight:700;color:${C.gold};letter-spacing:0.8px;text-shadow:1px 0 ${C.crimson};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      '🔫 恶魔左轮 · 琉璃轮盘',
    );
    this.magBadgeEl = createEl(
      'span',
      `padding:2px 6px;border:1px solid ${C.cyanDim};background:${C.bgDeep};color:${C.cyan};font-size:9px;font-weight:700;white-space:nowrap;`,
      '第 1 弹匣',
    );
    const closeBtn = createEl(
      'button',
      `padding:2px 7px;border:1.5px solid ${C.crimson};background:${C.bgPanel};color:#ffd0d8;font-family:inherit;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;`,
      '✕ 收起',
    );
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => {
      this.hide();
      this.onClose();
    });
    header.append(title, this.magBadgeEl, closeBtn);

    // 主体：左 6 膛旋转弹巢 + 右遥测与道具
    const body = createEl('div', 'display:flex;align-items:center;gap:10px;');

    const drumWrap = createEl(
      'div',
      `flex:none;width:118px;height:118px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle,#241536 0%,#0b0714 78%);border:1.5px solid rgba(255,209,102,0.45);border-radius:6px;`,
    );
    this.cylinderCanvas = document.createElement('canvas');
    this.cylinderCanvas.width = 232;
    this.cylinderCanvas.height = 232;
    this.cylinderCanvas.style.cssText = 'width:116px;height:116px;display:block;';
    this.cylinderCtx = this.cylinderCanvas.getContext('2d');
    drumWrap.append(this.cylinderCanvas);

    const sideCol = createEl('div', 'flex:1;min-width:0;display:flex;flex-direction:column;gap:5px;');
    this.countEl = createEl(
      'div',
      `font-size:12px;font-weight:700;color:${C.text};font-variant-numeric:tabular-nums;`,
      '🔴 实弹 ×2  ⚪ 空包 ×4',
    );
    this.oddsEl = createEl(
      'div',
      `padding:3px 6px;border:1px solid ${C.cyanDim};background:${C.bgDeep};font-size:9px;font-weight:700;color:${C.cyan};text-align:center;font-variant-numeric:tabular-nums;`,
      '对己安全率 67% · 实弹命中率 33%',
    );
    this.streakEl = createEl(
      'div',
      `display:none;font-size:9px;font-weight:700;color:${C.gold};text-align:center;`,
      '',
    );

    const toolGrid = createEl('div', 'display:grid;grid-template-columns:1fr 1fr;gap:4px;');
    this.peekBtn = this.makeToolBtn('🔍 偷看 (1)', C.cyan, 'PEEK');
    this.sawBtn = this.makeToolBtn('🪚 锯管 (1)', C.crimson, 'SAW');
    this.spinBtn = this.makeToolBtn('🔄 洗膛 (2)', C.purple, 'SPIN');
    this.reloadBtn = this.makeToolBtn(`♻ 换弹(${ROULETTE_MANUAL_RELOAD_ENERGY_COST})`, C.gold, 'RELOAD');
    toolGrid.append(this.peekBtn, this.sawBtn, this.spinBtn, this.reloadBtn);

    sideCol.append(this.countEl, this.oddsEl, this.streakEl, toolGrid);
    body.append(drumWrap, sideCol);

    // 结果反馈条
    this.outcomeEl = createEl(
      'div',
      `padding:5px 8px;min-height:20px;box-sizing:border-box;border:1px solid rgba(255,209,102,0.3);background:${C.bgDeep};font-size:10px;line-height:1.35;color:${C.textDim};text-align:center;`,
      '选好赌注：对敌轰出实弹重创，对己空包狂暴 +55 能量！',
    );

    // 双核心扳机按钮
    const triggerRow = createEl('div', 'display:grid;grid-template-columns:1fr 1fr;gap:8px;');

    this.shootEnemyBtn = createEl(
      'button',
      `display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 6px;border-radius:4px;border:2px solid ${C.crimson};background:linear-gradient(180deg,#5e1328 0%,#2c0a18 100%);color:#ffe6ec;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,0.2),0 3px 10px rgba(255,46,85,0.32);`,
    );
    this.shootEnemyBtn.type = 'button';
    const enemyMain = createEl('span', '', '🔫 轰击敌方');
    this.shootEnemySubEl = createEl(
      'span',
      `font-size:8.5px;font-weight:400;color:#ffc1cf;`,
      '实弹-260 / 空包敌+15能',
    );
    this.shootEnemyBtn.append(enemyMain, this.shootEnemySubEl);
    this.shootEnemyBtn.addEventListener('click', () => this.dispatch('SHOOT_ENEMY'));

    this.shootSelfBtn = createEl(
      'button',
      `display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 6px;border-radius:4px;border:2px solid ${C.gold};background:linear-gradient(180deg,#3d2b10 0%,#1d140a 100%);color:${C.gold};font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,0.2),0 3px 10px rgba(255,209,102,0.28);`,
    );
    this.shootSelfBtn.type = 'button';
    const selfMain = createEl('span', '', '💀 对己开火');
    this.shootSelfSubEl = createEl(
      'span',
      `font-size:8.5px;font-weight:400;color:#ffe6a8;`,
      '空包+55能+狂暴 / 实弹-150血',
    );
    this.shootSelfBtn.append(selfMain, this.shootSelfSubEl);
    this.shootSelfBtn.addEventListener('click', () => this.dispatch('SHOOT_SELF'));

    triggerRow.append(this.shootEnemyBtn, this.shootSelfBtn);
    this.panelEl.append(header, body, this.outcomeEl, triggerRow);
  }

  private makeToolBtn(label: string, accent: string, action: RouletteActionType): HTMLButtonElement {
    const btn = createEl(
      'button',
      `padding:4px 3px;border-radius:3px;border:1.5px solid ${accent};background:${C.bgMid};color:${accent};font-family:inherit;font-size:9px;font-weight:700;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`,
      label,
    );
    btn.type = 'button';
    btn.addEventListener('click', () => this.dispatch(action));
    return btn;
  }

  private dispatch(action: RouletteActionType): void {
    if (action === 'SPIN' || action === 'RELOAD') {
      this.spinBurstFrames = 14;
    }
    this.onCommand({ type: 'ROULETTE_ACTION', action, tick: this.latestTick });
  }

  isVisible(): boolean {
    return this.isOpen;
  }

  toggle(): boolean {
    this.isOpen = !this.isOpen;
    this.element.style.display = this.isOpen ? 'flex' : 'none';
    return this.isOpen;
  }

  show(): void {
    this.isOpen = true;
    this.element.style.display = 'flex';
  }

  hide(): void {
    this.isOpen = false;
    this.element.style.display = 'none';
  }

  /** 60fps 纯视觉旋转更新（暂停时仍保持丝滑弹巢转动） */
  renderVisualFrame(dtMs: number): void {
    if (!this.isOpen || !this.latestVm) return;
    this.visualAccumMs += Math.max(0, Math.min(50, dtMs));
    if (this.visualAccumMs < 14) return;
    this.visualAccumMs = 0;
    this.drawCylinder(this.latestVm, this.latestTick);
  }

  render(vm: RouletteViewModel | undefined, tick: number, playerEnergy = 0): void {
    this.latestTick = tick;
    this.latestVm = vm ?? null;
    if (!vm || !this.isOpen) {
      this.element.style.display = 'none';
      return;
    }
    this.element.style.display = 'flex';

    if (vm.magazineIndex !== this.lastRenderMag) {
      this.lastRenderMag = vm.magazineIndex;
      this.spinBurstFrames = 10;
    }
    if (vm.lastActionTick !== this.lastActionSeenTick) {
      this.lastActionSeenTick = vm.lastActionTick;
      if (vm.lastOutcomeText?.includes('洗膛')) {
        this.spinBurstFrames = 14;
      }
    }

    setText(this.magBadgeEl, `第 ${vm.magazineIndex} 弹匣`);
    setText(this.countEl, `🔴 实弹 ×${vm.liveRemaining}  ⚪ 空包 ×${vm.blankRemaining}`);

    const totalLeft = vm.liveRemaining + vm.blankRemaining;
    if (vm.reloadTicksRemaining > 0) {
      const sec = Math.max(1, Math.ceil(vm.reloadTicksRemaining / TICK_RATE));
      setText(this.oddsEl, `♻ 自动装填中 · 剩余 ${sec}s`);
      this.oddsEl.style.borderColor = C.gold;
      this.oddsEl.style.color = C.gold;
    } else if (totalLeft > 0) {
      const safePct = Math.round((vm.blankRemaining * 100) / totalLeft);
      const livePct = Math.round((vm.liveRemaining * 100) / totalLeft);
      setText(this.oddsEl, `对己安全率 ${safePct}% · 实弹命中率 ${livePct}%`);
      this.oddsEl.style.borderColor = safePct >= 60 ? C.cyanDim : C.crimson;
      this.oddsEl.style.color = safePct >= 60 ? C.cyan : '#ff99ae';
    }

    if (vm.streakCount >= 1) {
      this.streakEl.style.display = 'block';
      setText(this.streakEl, `🔥 赌命连胜 ×${vm.streakCount}`);
    } else {
      this.streakEl.style.display = 'none';
    }

    const canFire = vm.cooldownTicks <= 0 && vm.reloadTicksRemaining <= 0 && totalLeft > 0;
    const isPeekedAlready =
      vm.currentIndex < ROULETTE_CHAMBER_COUNT &&
      (vm.chambers[vm.currentIndex] === 'PEEKED_LIVE' ||
        vm.chambers[vm.currentIndex] === 'PEEKED_BLANK');

    setText(this.peekBtn, `🔍 偷看 (${vm.peekUsesRemaining})`);
    this.peekBtn.disabled = vm.peekUsesRemaining <= 0 || isPeekedAlready || totalLeft <= 0;
    this.peekBtn.style.opacity = this.peekBtn.disabled ? '0.4' : '1';

    setText(this.sawBtn, vm.sawedOffActive ? '🪚 已锯管!' : `🪚 锯管 (${vm.sawUsesRemaining})`);
    this.sawBtn.disabled = vm.sawUsesRemaining <= 0 || vm.sawedOffActive || totalLeft <= 0;
    this.sawBtn.style.opacity = this.sawBtn.disabled && !vm.sawedOffActive ? '0.4' : '1';

    setText(this.spinBtn, `🔄 洗膛 (${vm.spinUsesRemaining})`);
    this.spinBtn.disabled = vm.spinUsesRemaining <= 0 || vm.cooldownTicks > 0 || totalLeft <= 0;
    this.spinBtn.style.opacity = this.spinBtn.disabled ? '0.4' : '1';

    const freeReload = vm.currentIndex >= ROULETTE_CHAMBER_COUNT;
    const canManualReload =
      freeReload || (vm.currentIndex >= 3 && playerEnergy >= ROULETTE_MANUAL_RELOAD_ENERGY_COST);
    setText(
      this.reloadBtn,
      freeReload ? '♻ 立即装填' : `♻ 换弹(${ROULETTE_MANUAL_RELOAD_ENERGY_COST})`,
    );
    this.reloadBtn.disabled = !canManualReload;
    this.reloadBtn.style.opacity = canManualReload ? '1' : '0.38';

    setText(
      this.shootEnemySubEl,
      vm.sawedOffActive ? '锯管实弹-520! / 空包敌+15能' : '实弹-260 / 空包敌+15能',
    );
    setText(
      this.shootSelfSubEl,
      vm.sawedOffActive ? '空包+70能+狂暴 / 实弹-240血' : '空包+55能+狂暴 / 实弹-150血',
    );
    this.shootEnemyBtn.disabled = !canFire;
    this.shootSelfBtn.disabled = !canFire;
    this.shootEnemyBtn.style.opacity = canFire ? '1' : '0.45';
    this.shootSelfBtn.style.opacity = canFire ? '1' : '0.45';

    if (vm.lastOutcomeText) {
      setText(this.outcomeEl, vm.lastOutcomeText);
      const toneColor =
        vm.lastOutcomeTone === 'JACKPOT'
          ? C.gold
          : vm.lastOutcomeTone === 'DANGER'
            ? '#ff7a95'
            : vm.lastOutcomeTone === 'BLANK'
              ? C.cyan
              : C.textDim;
      this.outcomeEl.style.color = toneColor;
      this.outcomeEl.style.borderColor =
        vm.lastOutcomeTone === 'JACKPOT'
          ? C.gold
          : vm.lastOutcomeTone === 'DANGER'
            ? C.crimson
            : 'rgba(255,209,102,0.3)';
    }

    this.drawCylinder(vm, tick);
  }

  private drawCylinder(vm: RouletteViewModel, tick: number): void {
    const ctx = this.cylinderCtx;
    if (!ctx) return;

    const size = 232;
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    const activeSlot = Math.min(ROULETTE_CHAMBER_COUNT - 1, vm.currentIndex);
    const targetAngle = -(activeSlot * Math.PI * 2) / ROULETTE_CHAMBER_COUNT;
    let delta = targetAngle - this.lastDrumAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.lastDrumAngle += delta * 0.48;

    let extraSpin = 0;
    if (this.spinBurstFrames > 0) {
      extraSpin = this.spinBurstFrames * 0.42;
      this.spinBurstFrames -= 1;
    }

    // 锯短枪管高温警示弧
    if (vm.sawedOffActive) {
      ctx.save();
      ctx.strokeStyle = tick % 4 < 2 ? C.crimson : C.gold;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 102, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 旋转金属六膛弹巢
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.lastDrumAngle + extraSpin);

    const metalGrad = ctx.createRadialGradient(-20, -24, 12, 0, 0, 92);
    metalGrad.addColorStop(0, '#5a5475');
    metalGrad.addColorStop(0.55, '#2b2540');
    metalGrad.addColorStop(1, '#120d1f');
    ctx.fillStyle = metalGrad;
    ctx.strokeStyle = vm.sawedOffActive ? C.gold : '#a88a4a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 6 个凹槽齿边
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.28)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < ROULETTE_CHAMBER_COUNT; i += 1) {
      const midA = ((i + 0.5) * Math.PI * 2) / ROULETTE_CHAMBER_COUNT - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(midA) * 90, Math.sin(midA) * 90, 14, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 6 个弹仓绘制
    for (let i = 0; i < ROULETTE_CHAMBER_COUNT; i += 1) {
      const angle = (i * Math.PI * 2) / ROULETTE_CHAMBER_COUNT - Math.PI / 2;
      const rx = Math.cos(angle) * 53;
      const ry = Math.sin(angle) * 53;
      const state: RouletteChamberSlotState = vm.chambers[i] ?? 'UNKNOWN';

      ctx.save();
      ctx.translate(rx, ry);
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);

      if (state === 'PEEKED_LIVE') {
        ctx.fillStyle = '#ff2e55';
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (state === 'PEEKED_BLANK') {
        ctx.fillStyle = '#2d9d96';
        ctx.fill();
        ctx.strokeStyle = '#bffff8';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = '#e8ffff';
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (state === 'SPENT_LIVE') {
        ctx.fillStyle = '#240b16';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,46,85,0.45)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (state === 'SPENT_BLANK') {
        ctx.fillStyle = '#121520';
        ctx.fill();
        ctx.strokeStyle = 'rgba(130,150,185,0.35)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        const hole = ctx.createRadialGradient(-4, -4, 2, 0, 0, 20);
        hole.addColorStop(0, '#3a3454');
        hole.addColorStop(1, '#090612');
        ctx.fillStyle = hole;
        ctx.fill();
        ctx.strokeStyle = '#8b7448';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 中心退壳星轮
    ctx.fillStyle = '#d4af5f';
    ctx.strokeStyle = '#090612';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1a1226';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 顶部固定击锤准星（▼）
    ctx.save();
    ctx.fillStyle = vm.sawedOffActive ? C.crimson : C.gold;
    ctx.strokeStyle = '#090612';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, 30);
    ctx.lineTo(cx - 12, 8);
    ctx.lineTo(cx + 12, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
