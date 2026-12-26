import type {
  EntityRenderItem,
  IRendererBridge,
  PlayerCommand,
  RenderSnapshot,
  UiAnchorSlot,
  VisualCueEvent,
  ZoneState,
} from '@/types';
import { COORD_SCALE, STAGE_HEIGHT, STAGE_WIDTH } from '@/types';
import { UNIT_CONFIG_MAP } from '@/data';
import {
  DraftCardTray,
  PortraitHud,
  ScamOverlayRenderer,
  SettlementModal,
} from './components';

const ZONE_STYLES: Readonly<Record<ZoneState['type'], { fill: string; stroke: string; label: string }>> = {
  PUDDLE: { fill: 'rgba(62, 168, 198, 0.22)', stroke: 'rgba(110, 214, 240, 0.65)', label: '积水' },
  SILENCE: { fill: 'rgba(155, 165, 178, 0.18)', stroke: 'rgba(200, 210, 224, 0.55)', label: '静音' },
  ANTI_GIMMICK: { fill: 'rgba(255, 212, 110, 0.15)', stroke: 'rgba(255, 224, 130, 0.78)', label: '禁花活' },
  READ_ONLY: { fill: 'rgba(180, 120, 255, 0.16)', stroke: 'rgba(210, 170, 255, 0.72)', label: '只读区' },
  INK_BLACKOUT: { fill: 'rgba(10, 10, 14, 0.68)', stroke: 'rgba(90, 90, 105, 0.85)', label: '墨水' },
  REDLINE_LOCK: { fill: 'rgba(210, 26, 36, 0.28)', stroke: 'rgba(255, 92, 92, 0.92)', label: '即死封锁' },
  PARADOX_ROOM: { fill: 'rgba(120, 60, 190, 0.18)', stroke: 'rgba(205, 135, 255, 0.7)', label: '悖论房' },
  SAVE_POINT: { fill: 'rgba(110, 240, 190, 0.18)', stroke: 'rgba(130, 250, 200, 0.8)', label: '存档点' },
  GRAVITY_PULL: { fill: 'rgba(255, 130, 90, 0.18)', stroke: 'rgba(255, 160, 110, 0.82)', label: '引力场' },
};

/**
 * 浏览器 Canvas 9:16 渲染桥接层（实现 IRendererBridge）。
 * 内部托管 DeepSeek 的 4 个 UI 组件（PortraitHud / DraftCardTray / ScamOverlayRenderer / SettlementModal），
 * 仅消费核心只读 RenderSnapshot 并通过 commandSink 回传 PlayerCommand。
 */
export class WebCanvasRenderer implements IRendererBridge {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hudRoot: HTMLElement;
  private commandSink: ((cmd: PlayerCommand) => void) | null = null;
  private latestSnapshot: RenderSnapshot | null = null;

  private hud: PortraitHud | null = null;
  private draftTray: DraftCardTray | null = null;
  private scamOverlay: ScamOverlayRenderer | null = null;
  private settlementModal: SettlementModal | null = null;

  private readonly handleCanvasClick = (event: MouseEvent): void => {
    if (!this.commandSink || !this.latestSnapshot) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const stageX = ((event.clientX - rect.left) / rect.width) * STAGE_WIDTH;
    const stageY = ((event.clientY - rect.top) / rect.height) * STAGE_HEIGHT;
    const logicalX = stageX * COORD_SCALE;
    const logicalY = stageY * COORD_SCALE;

    // 允许直接点击战场边缘的 Boss 隐藏化身（TIER: AVATAR / unitId: D01_MINION + layer BATTLEFIELD）
    for (const entity of this.latestSnapshot.entities) {
      if (entity.layer !== 'BATTLEFIELD') continue;
      const dx = logicalX - entity.pos.x;
      const dy = logicalY - entity.pos.y;
      if (dx * dx + dy * dy <= 520 * 520) {
        this.commandSink({
          type: 'CLICK_UI_AVATAR',
          avatarEntityId: entity.entityId,
          tick: this.latestSnapshot.tick,
        });
        return;
      }
    }
  };

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('WebCanvasRenderer: 无法获取 Canvas 2D 上下文');
    }
    this.canvas = canvas;
    this.ctx = context;
    this.hudRoot = hudRoot;
  }

  mount(commandSink: (cmd: PlayerCommand) => void): void {
    this.unmount();
    this.commandSink = commandSink;

    const forward = (cmd: PlayerCommand): void => {
      this.commandSink?.(cmd);
    };

    const hud = new PortraitHud({ onCommand: forward });
    const draftTray = new DraftCardTray({ onCommand: forward });
    const resolveAnchor = (slot: UiAnchorSlot): HTMLElement | null =>
      hud.getAnchorElement(slot) ?? draftTray.getAnchorElement(slot);
    const scamOverlay = new ScamOverlayRenderer({ onCommand: forward, resolveAnchor });
    const settlementModal = new SettlementModal({ onCommand: forward });

    this.hudRoot.replaceChildren();
    hud.mount(this.hudRoot);
    draftTray.mount(this.hudRoot);
    scamOverlay.mount(this.hudRoot);
    settlementModal.mount(this.hudRoot);

    this.hud = hud;
    this.draftTray = draftTray;
    this.scamOverlay = scamOverlay;
    this.settlementModal = settlementModal;

    this.canvas.addEventListener('click', this.handleCanvasClick);
  }

  render(snapshot: RenderSnapshot): void {
    this.latestSnapshot = snapshot;
    this.drawBattlefield(snapshot);

    this.hud?.render(snapshot.hud);
    this.draftTray?.render(snapshot.hud);
    this.scamOverlay?.render(snapshot.tick, snapshot.hud.activeScams);
    this.settlementModal?.render(snapshot.settlement, snapshot.tick);
  }

  unmount(): void {
    this.canvas.removeEventListener('click', this.handleCanvasClick);
    this.hud?.destroy();
    this.draftTray?.destroy();
    this.scamOverlay?.destroy();
    this.settlementModal?.destroy();
    this.hud = null;
    this.draftTray = null;
    this.scamOverlay = null;
    this.settlementModal = null;
    this.commandSink = null;
  }

  private drawBattlefield(snapshot: RenderSnapshot): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 1) 破损玻璃温室背景 + 中线
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    bgGrad.addColorStop(0, '#18141c');
    bgGrad.addColorStop(0.5, '#122120');
    bgGrad.addColorStop(1, '#102622');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 温室格子线
    ctx.strokeStyle = 'rgba(154, 214, 198, 0.08)';
    ctx.lineWidth = 2;
    for (let x = 150; x < STAGE_WIDTH; x += 150) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, STAGE_HEIGHT);
      ctx.stroke();
    }
    for (let y = 200; y < STAGE_HEIGHT; y += 200) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }

    // 中线分割
    ctx.strokeStyle = 'rgba(168, 226, 209, 0.22)';
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.moveTo(0, STAGE_HEIGHT / 2);
    ctx.lineTo(STAGE_WIDTH, STAGE_HEIGHT / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 温室顶部挂饰：晴天娃娃剪影
    this.drawHangingDolls(snapshot.tick);

    // 2) 绘制战场功能性区域
    for (const zone of snapshot.zones) {
      this.drawZone(zone);
    }

    // 3) 绘制战场实体（按 y 排序营造伪纵深）
    const fieldEntities = snapshot.entities
      .filter((entity) => entity.layer === 'BATTLEFIELD')
      .slice()
      .sort((a, b) => a.pos.y - b.pos.y);

    for (const entity of fieldEntities) {
      this.drawEntity(entity, snapshot.tick);
    }

    // 4) 绘制轻量飘字/提示特效
    for (const cue of snapshot.visualCues) {
      this.drawVisualCue(cue, snapshot.tick);
    }
  }

  private drawHangingDolls(tick: number): void {
    const ctx = this.ctx;
    const xs = [160, 320, 580, 740];
    for (let i = 0; i < xs.length; i += 1) {
      const sway = Math.sin(tick * 0.08 + i * 1.3) * 8;
      const x = xs[i];
      ctx.strokeStyle = 'rgba(220, 236, 230, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + sway, 105);
      ctx.stroke();

      ctx.fillStyle = 'rgba(235, 240, 238, 0.22)';
      ctx.beginPath();
      ctx.arc(x + sway, 118, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawZone(zone: ZoneState): void {
    const ctx = this.ctx;
    const style = ZONE_STYLES[zone.type];
    const cx = zone.center.x / COORD_SCALE;
    const cy = zone.center.y / COORD_SCALE;
    const r = zone.radius / COORD_SCALE;

    ctx.save();
    ctx.fillStyle = style.fill;
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.stroke;
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(style.label, cx, cy - r + 26);
    ctx.restore();
  }

  private drawEntity(entity: EntityRenderItem, tick: number): void {
    const ctx = this.ctx;
    const cx = entity.pos.x / COORD_SCALE;
    const cy = entity.pos.y / COORD_SCALE;

    const isBoss = entity.unitId.startsWith('BOSS_');
    const isPlayer = entity.faction === 'PLAYER';
    const baseRadius = isBoss ? 54 : entity.unitId === 'D01' ? 32 : entity.unitId === 'D01_MINION' ? 18 : 24;

    ctx.save();

    if (entity.lifecycle === 'REVIVING') {
      ctx.globalAlpha = 0.52;
    }

    // 主体配色
    let bodyColor = isPlayer ? '#63d6ac' : '#f07178';
    if (isBoss) bodyColor = entity.unitId === 'BOSS_HIVE' ? '#c864ff' : '#ff5370';
    if (entity.unitId === 'A05') bodyColor = '#ffcb6b';
    if (entity.unitId === 'B04') bodyColor = '#82aaff';
    if (entity.unitId === 'C03') bodyColor = '#f7f7f2';
    if (entity.unitId === 'C04') bodyColor = '#c3e88d';
    if (entity.unitId === 'E02') bodyColor = '#89ddff';

    // 无坐标态故障虚线框
    if (entity.isUncoordinated) {
      ctx.strokeStyle = tick % 8 < 4 ? 'rgba(200, 120, 255, 0.9)' : 'rgba(130, 240, 255, 0.7)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 灵魂锚点金环
    if (entity.isSoulAnchored) {
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 本体圆盘
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = isPlayer ? '#d8fff0' : '#ffd2d6';
    ctx.lineWidth = isBoss ? 5 : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 单位缩写 / 名字
    const cfg = UNIT_CONFIG_MAP.get(entity.unitId);
    const shortText = isBoss
      ? entity.unitId === 'BOSS_HIVE'
        ? '母巢'
        : '老板娘'
      : cfg
        ? cfg.name.slice(0, 2)
        : entity.unitId;
    ctx.fillStyle = '#0c1615';
    ctx.font = isBoss ? 'bold 24px sans-serif' : 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortText, cx, cy);

    // 复活读条虚环
    if (entity.lifecycle === 'REVIVING') {
      ctx.strokeStyle = '#ffe57f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 10, -Math.PI / 2, -Math.PI / 2 + ((tick % 60) / 60) * Math.PI * 2);
      ctx.stroke();
    }

    // 合体 ×10 角标
    if (entity.stackCount > 1) {
      ctx.fillStyle = '#1b1024';
      ctx.strokeStyle = '#ffd76a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cx + baseRadius - 18, cy - baseRadius - 12, 46, 26, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd76a';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText(`×${entity.stackCount}`, cx + baseRadius + 5, cy - baseRadius + 1);
    }

    // 血条
    const barW = isBoss ? 120 : 50;
    const barH = isBoss ? 10 : 6;
    const ratio = entity.maxHp > 0 ? Math.max(0, Math.min(1, entity.hp / entity.maxHp)) : 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(cx - barW / 2, cy - baseRadius - 16, barW, barH);
    ctx.fillStyle = isPlayer ? '#6fe3b6' : isBoss ? '#c864ff' : '#ff7a7a';
    ctx.fillRect(cx - barW / 2, cy - baseRadius - 16, barW * ratio, barH);

    ctx.restore();
  }

  private drawVisualCue(cue: VisualCueEvent, currentTick: number): void {
    if (!cue.pos || !cue.text) return;
    const age = currentTick - cue.tick;
    const progress = cue.durationTicks > 0 ? age / cue.durationTicks : 1;
    const alpha = Math.max(0, Math.min(1, 1 - progress * 0.85));
    const cx = cue.pos.x / COORD_SCALE;
    const cy = cue.pos.y / COORD_SCALE - age * 1.4;

    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = cue.type === 'COSMIC_PENALTY' || cue.type === 'REDLINE_WARNING'
      ? 'bold 26px sans-serif'
      : 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#09100f';
    ctx.fillText(cue.text, cx + 2, cy + 2);
    ctx.fillStyle =
      cue.type === 'ANCHOR_CHAIN'
        ? '#ffd76a'
        : cue.type === 'POSSESSION_SWAP'
          ? '#c3e88d'
          : cue.type === 'REWIND_RIPPLE'
            ? '#89ddff'
            : '#fff5e6';
    ctx.fillText(cue.text, cx, cy);
    ctx.restore();
  }
}
