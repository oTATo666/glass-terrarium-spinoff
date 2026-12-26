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
import { ENEMY_BASE_POS, PLAYER_BASE_POS } from '@/core';
import { getPixelSprite } from '@/data';
import {
  DraftCardTray,
  PIXEL_FONT_FAMILY,
  PIXEL_UI_COLORS as C,
  PortraitHud,
  ScamOverlayRenderer,
  SettlementModal,
  drawPixelSpriteToCanvas,
} from './components';

const ZONE_STYLES: Readonly<
  Record<ZoneState['type'], { fill: string; stroke: string; label: string; propId?: string }>
> = {
  PUDDLE: {
    fill: 'rgba(42, 143, 138, 0.24)',
    stroke: 'rgba(98, 230, 216, 0.72)',
    label: '积水',
    propId: 'PROP_PUDDLE',
  },
  SILENCE: {
    fill: 'rgba(130, 140, 178, 0.20)',
    stroke: 'rgba(180, 195, 232, 0.62)',
    label: '静音',
  },
  ANTI_GIMMICK: {
    fill: 'rgba(255, 209, 102, 0.14)',
    stroke: 'rgba(255, 209, 102, 0.85)',
    label: '禁花活',
    propId: 'PROP_ANTI_GIMMICK',
  },
  READ_ONLY: {
    fill: 'rgba(167, 139, 250, 0.18)',
    stroke: 'rgba(167, 139, 250, 0.78)',
    label: '只读区',
  },
  INK_BLACKOUT: {
    fill: 'rgba(7, 6, 15, 0.76)',
    stroke: 'rgba(109, 114, 153, 0.9)',
    label: '墨水',
  },
  REDLINE_LOCK: {
    fill: 'rgba(255, 46, 85, 0.24)',
    stroke: 'rgba(255, 46, 85, 0.95)',
    label: '即死封锁',
    propId: 'PROP_REDLINE_WARN',
  },
  PARADOX_ROOM: {
    fill: 'rgba(109, 75, 214, 0.20)',
    stroke: 'rgba(167, 139, 250, 0.82)',
    label: '悖论房',
  },
  SAVE_POINT: {
    fill: 'rgba(98, 230, 216, 0.18)',
    stroke: 'rgba(98, 230, 216, 0.85)',
    label: '存档点',
  },
  GRAVITY_PULL: {
    fill: 'rgba(255, 122, 61, 0.20)',
    stroke: 'rgba(255, 122, 61, 0.85)',
    label: '引力场',
  },
};

/**
 * 浏览器 Canvas 9:16 像素离屏缓存渲染桥接层（Phase 1.5 重做）。
 * - 暗调蓝紫玻璃温室 × 绯红故障像素风；
 * - 离屏缓存全部 21 组 PixelSpriteSpec（正常帧 + hitPalette 受击帧），全程禁用抗锯齿；
 * - 完整绘制双方 1000 血基地、2 帧动画兵种/Boss、场地道具、应急冲击波、晴天娃娃与 UI 组件。
 */
export class WebCanvasRenderer implements IRendererBridge {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hudRoot: HTMLElement;
  private readonly spriteCache = new Map<string, HTMLCanvasElement>();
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

    for (const entity of this.latestSnapshot.entities) {
      if (entity.layer !== 'BATTLEFIELD') continue;
      const dx = logicalX - entity.pos.x;
      const dy = logicalY - entity.pos.y;
      if (dx * dx + dy * dy <= 600 * 600) {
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
    this.ctx.imageSmoothingEnabled = false;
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
    this.ctx.imageSmoothingEnabled = false;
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

  private getCachedSpriteCanvas(
    spriteId: string,
    frameIndex: number,
    useHitPalette: boolean,
  ): HTMLCanvasElement | null {
    const spec = getPixelSprite(spriteId);
    if (!spec || spec.frames.length === 0) return null;
    const normalizedFrame = ((frameIndex % spec.frames.length) + spec.frames.length) % spec.frames.length;
    const key = `${spec.id}:${normalizedFrame}:${useHitPalette ? 'hit' : 'norm'}`;
    const cached = this.spriteCache.get(key);
    if (cached) return cached;

    const offscreen = document.createElement('canvas');
    drawPixelSpriteToCanvas(offscreen, spec, normalizedFrame, 1, useHitPalette);
    this.spriteCache.set(key, offscreen);
    return offscreen;
  }

  private drawPixelSprite(
    spriteId: string,
    cx: number,
    cy: number,
    drawScale: number,
    tick: number,
    options: {
      readonly useHitPalette?: boolean;
      readonly flipX?: boolean;
      readonly fastAnim?: boolean;
      readonly alpha?: number;
    } = {},
  ): boolean {
    const spec = getPixelSprite(spriteId);
    if (!spec) return false;
    const frameTicks = Math.max(
      2,
      options.fastAnim ? Math.floor(spec.frameTicks * 0.65) : spec.frameTicks,
    );
    const frameIndex = Math.floor(tick / frameTicks) % spec.frames.length;
    const offscreen = this.getCachedSpriteCanvas(
      spriteId,
      frameIndex,
      options.useHitPalette === true,
    );
    if (!offscreen) return false;

    const drawW = spec.width * drawScale;
    const drawH = spec.height * drawScale;
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (options.alpha !== undefined) ctx.globalAlpha = options.alpha;
    ctx.translate(Math.round(cx), Math.round(cy));
    if (options.flipX) ctx.scale(-1, 1);
    ctx.drawImage(offscreen, Math.round(-drawW / 2), Math.round(-drawH / 2), drawW, drawH);
    ctx.restore();
    return true;
  }

  private drawBattlefield(snapshot: RenderSnapshot): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 确定性像素微震屏（基于逻辑 tick，严禁原生随机/时间）
    const shakeTicks = snapshot.hud.screenShakeTicks ?? 0;
    const shakeX = shakeTicks > 0 ? ((snapshot.tick % 2 === 0 ? 1 : -1) * Math.min(6, shakeTicks)) : 0;
    const shakeY = shakeTicks > 0 ? ((snapshot.tick % 3 === 0 ? -1 : 1) * Math.min(5, shakeTicks)) : 0;
    ctx.save();
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // 1) 暗调蓝紫玻璃温室背景
    const bgGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    bgGrad.addColorStop(0, C.bgOuter);
    bgGrad.addColorStop(0.28, C.bgMid);
    bgGrad.addColorStop(0.68, C.bgPanel);
    bgGrad.addColorStop(1, C.bgOuter);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 温室穹顶拱筋暗纹
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.08)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(STAGE_WIDTH / 2, 1180, 620, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(STAGE_WIDTH / 2, 1180, 480, Math.PI, 0);
    ctx.stroke();

    // 冷青像素地砖网格（限定在主战场区域 200 ~ 1150）
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.11)';
    ctx.lineWidth = 2;
    for (let x = 90; x < STAGE_WIDTH; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 200);
      ctx.lineTo(x, 1140);
      ctx.stroke();
    }
    for (let y = 210; y <= 1110; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }

    // 扫描线微纹理
    ctx.fillStyle = 'rgba(7, 6, 15, 0.16)';
    for (let y = 0; y < STAGE_HEIGHT; y += 6) {
      ctx.fillRect(0, y, STAGE_WIDTH, 2);
    }

    // 绯红 / 冷青双线故障中线
    const midY = (ENEMY_BASE_POS.y + PLAYER_BASE_POS.y) / (2 * COORD_SCALE);
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.45)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.moveTo(0, midY - 2);
    ctx.lineTo(STAGE_WIDTH, midY - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, midY + 2);
    ctx.lineTo(STAGE_WIDTH, midY + 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 顶部晴天娃娃挂件（像素 PROP_TERU_DOLL）
    this.drawHangingDolls(snapshot.tick);

    // 2) 绘制战场区域与像素道具
    for (const zone of snapshot.zones) {
      this.drawZone(zone, snapshot.tick);
    }

    // 3) 绘制双方 1000 血像素基地
    this.drawBaseStructure('ENEMY', snapshot);
    this.drawBaseStructure('PLAYER', snapshot);

    // 4) 绘制战场像素单位与 Boss（按 y 排序营造伪纵深）
    const fieldEntities = snapshot.entities
      .filter((entity) => entity.layer === 'BATTLEFIELD')
      .slice()
      .sort((a, b) => a.pos.y - b.pos.y);

    for (const entity of fieldEntities) {
      this.drawEntity(entity, snapshot.tick);
    }

    // 5) 绘制冲击波、空投/裂隙特效，以及防重叠合并后的轻量飘字队列
    const textCues: VisualCueEvent[] = [];
    for (const cue of snapshot.visualCues) {
      if (cue.type === 'COUNTER_BANNER') continue;
      if (
        cue.type === 'BASE_PULSE' ||
        cue.type === 'PLAYER_DROP' ||
        cue.type === 'ENEMY_RIFT'
      ) {
        this.drawVisualCue(cue, snapshot.tick);
        if (cue.type === 'BASE_PULSE' && cue.text) {
          textCues.push(cue);
        }
      } else if (cue.text) {
        textCues.push(cue);
      }
    }
    this.drawMergedFloatingTexts(textCues, snapshot.tick);

    ctx.restore();
  }

  private drawMergedFloatingTexts(cues: readonly VisualCueEvent[], currentTick: number): void {
    interface MergedItem {
      readonly text: string;
      readonly type: VisualCueEvent['type'];
      readonly cx: number;
      readonly cy: number;
      readonly tick: number;
      readonly durationTicks: number;
      readonly priority: number;
      count: number;
    }

    const buckets = new Map<string, MergedItem>();
    for (const cue of cues) {
      if (!cue.pos || !cue.text) continue;
      const cx = cue.pos.x / COORD_SCALE;
      const cy = cue.pos.y / COORD_SCALE;
      const bucketKey = `${Math.floor(cx / 140)}:${Math.floor(cy / 80)}:${cue.text}`;
      const priority = cue.type === 'HIT_FLASH' ? 1 : 2;
      const existing = buckets.get(bucketKey);
      if (existing) {
        existing.count += 1;
        if (cue.tick > existing.tick) {
          buckets.set(bucketKey, {
            ...existing,
            tick: cue.tick,
            durationTicks: cue.durationTicks,
            priority: Math.max(existing.priority, priority),
          });
        }
      } else {
        buckets.set(bucketKey, {
          text: cue.text,
          type: cue.type,
          cx,
          cy,
          tick: cue.tick,
          durationTicks: cue.durationTicks,
          priority,
          count: 1,
        });
      }
    }

    const sorted = Array.from(buckets.values())
      .sort((a, b) => b.priority - a.priority || b.tick - a.tick)
      .slice(0, 10);

    const placed: { x: number; y: number }[] = [];
    const ctx = this.ctx;

    for (const item of sorted) {
      const age = currentTick - item.tick;
      const duration = Math.max(1, item.durationTicks);
      const progress = Math.max(0, Math.min(1, age / duration));
      const alpha = Math.max(0, Math.min(1, 1 - progress * 0.85));
      let ty = item.cy - age * 1.1;

      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collides = placed.some(
          (pos) => Math.abs(pos.x - item.cx) < 130 && Math.abs(pos.y - ty) < 26,
        );
        if (!collides) break;
        ty -= 28;
      }
      placed.push({ x: item.cx, y: ty });

      const label = item.count > 1 ? `${item.text} ×${item.count}` : item.text;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font =
        item.type === 'COSMIC_PENALTY' ||
        item.type === 'REDLINE_WARNING' ||
        item.type === 'BASE_PULSE'
          ? `bold 23px ${PIXEL_FONT_FAMILY}`
          : `bold 19px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.bgDeep;
      ctx.fillText(label, item.cx + 2, ty + 2);
      ctx.fillStyle =
        item.type === 'ANCHOR_CHAIN' || item.type === 'BASE_PULSE'
          ? C.gold
          : item.type === 'POSSESSION_SWAP'
            ? '#8dff5c'
            : item.type === 'REWIND_RIPPLE'
              ? C.cyan
              : item.type === 'REDLINE_WARNING'
                ? C.crimson
                : C.text;
      ctx.fillText(label, item.cx, ty);
      ctx.restore();
    }
  }

  private drawHangingDolls(tick: number): void {
    const ctx = this.ctx;
    const xs = [110, 270, 630, 790];
    for (let i = 0; i < xs.length; i += 1) {
      const sway = Math.round(Math.sin(tick * 0.08 + i * 1.4) * 6);
      const x = xs[i];
      ctx.strokeStyle = 'rgba(98, 230, 216, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 128);
      ctx.lineTo(x + sway, 178);
      ctx.stroke();
      this.drawPixelSprite('PROP_TERU_DOLL', x + sway, 198, 3, tick + i * 5);
    }
  }

  private drawBaseStructure(side: 'PLAYER' | 'ENEMY', snapshot: RenderSnapshot): void {
    const ctx = this.ctx;
    const pos = side === 'PLAYER' ? PLAYER_BASE_POS : ENEMY_BASE_POS;
    const cx = pos.x / COORD_SCALE;
    const cy = pos.y / COORD_SCALE;
    const spriteId = side === 'PLAYER' ? 'BASE_PLAYER' : 'BASE_ENEMY';
    const sideHud = side === 'PLAYER' ? snapshot.hud.player : snapshot.hud.enemy;
    const pulseReady = sideHud.emergencyPulseReady === true;
    const pulseFlash = (sideHud.emergencyPulseFlashTicks ?? 0) > 0;

    // 底座阴影
    ctx.fillStyle = 'rgba(7, 6, 15, 0.58)';
    ctx.fillRect(cx - 56, cy + 36, 112, 16);

    // 应急脉冲护盾像素虚框
    if (pulseReady || pulseFlash) {
      ctx.save();
      ctx.strokeStyle = pulseFlash ? C.crimson : side === 'PLAYER' ? C.cyan : C.gold;
      ctx.lineWidth = pulseFlash ? 5 : 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(cx - 60, cy - 60, 120, 120);
      ctx.restore();
    }

    this.drawPixelSprite(spriteId, cx, cy, 4, snapshot.tick, {
      useHitPalette: pulseFlash,
    });

    // 紧凑像素血量标签（直接挂基地上方/下方）
    const ratio = sideHud.maxHp > 0 ? Math.max(0, Math.min(1, sideHud.hp / sideHud.maxHp)) : 0;
    const barW = 104;
    const barY = side === 'PLAYER' ? cy + 54 : cy - 62;
    ctx.fillStyle = C.bgDeep;
    ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, 12);
    ctx.fillStyle = side === 'PLAYER' ? C.cyan : C.crimson;
    ctx.fillRect(cx - barW / 2, barY, Math.round(barW * ratio), 8);
  }

  private drawZone(zone: ZoneState, tick: number): void {
    const ctx = this.ctx;
    const style = ZONE_STYLES[zone.type];
    const cx = zone.center.x / COORD_SCALE;
    const cy = zone.center.y / COORD_SCALE;
    const r = zone.radius / COORD_SCALE;

    ctx.save();
    ctx.fillStyle = style.fill;
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = 3;
    ctx.setLineDash(zone.type === 'REDLINE_LOCK' ? [12, 6] : [10, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    if (style.propId) {
      this.drawPixelSprite(style.propId, cx, cy, 4, tick, { alpha: 0.72 });
    }

    ctx.fillStyle = style.stroke;
    ctx.font = `bold 18px ${PIXEL_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(style.label, cx, cy - r + 24);
    ctx.restore();
  }

  private drawEntity(entity: EntityRenderItem, tick: number): void {
    const ctx = this.ctx;
    const cx = entity.pos.x / COORD_SCALE;
    const cy = entity.pos.y / COORD_SCALE;
    const isBoss = entity.unitId.startsWith('BOSS_');
    const isPlayer = entity.faction === 'PLAYER';
    const spriteId = entity.spriteId ?? entity.unitId;
    const drawScale = isBoss ? 5 : entity.unitId === 'D01' ? 5 : entity.unitId === 'D01_MINION' ? 3 : 4;
    const halfH = (isBoss ? 24 : 16) * (drawScale / 2);

    // 移动时带轻微像素步频弹跳
    const bobOffset =
      entity.isMoving === true ? (Math.floor(tick / 4) % 2 === 0 ? -4 : 0) : 0;

    ctx.save();

    // 地面像素影
    ctx.fillStyle = 'rgba(7, 6, 15, 0.55)';
    const shadowW = isBoss ? 92 : 46;
    ctx.fillRect(cx - shadowW / 2, cy + halfH - 8, shadowW, 10);

    // 无坐标态紫青故障虚线框
    if (entity.isUncoordinated) {
      ctx.strokeStyle = tick % 8 < 4 ? C.purple : C.cyan;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.strokeRect(cx - halfH - 12, cy - halfH - 12, (halfH + 12) * 2, (halfH + 12) * 2);
      ctx.setLineDash([]);
    }

    // 技能/受击光环
    if ((entity.skillFlashTicks ?? 0) > 0) {
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - halfH - 6, cy - halfH - 6, (halfH + 6) * 2, (halfH + 6) * 2);
    }

    // 阵营脚底识别条
    ctx.fillStyle = isPlayer ? C.cyan : isBoss ? C.purple : C.crimson;
    ctx.fillRect(cx - (isBoss ? 44 : 22), cy + halfH - 6, isBoss ? 88 : 44, 4);

    // 核心像素模型绘制
    const drawn = this.drawPixelSprite(spriteId, cx, cy + bobOffset, drawScale, tick, {
      useHitPalette: (entity.hitFlashTicks ?? 0) > 0,
      flipX: entity.facingDir === -1,
      fastAnim: entity.isMoving === true,
      alpha: entity.lifecycle === 'REVIVING' ? 0.5 : 1,
    });

    if (!drawn) {
      // 极少数未命中像素表时的兜底像素方块
      ctx.fillStyle = isPlayer ? C.cyan : C.crimson;
      ctx.fillRect(cx - 22, cy - 22, 44, 44);
    }

    // 灵魂锚点像素图标浮标
    if (entity.isSoulAnchored) {
      this.drawPixelSprite('PROP_SOUL_ANCHOR', cx + halfH - 4, cy - halfH + 4, 2, tick);
    }

    // 复活读条像素进度条
    if (entity.lifecycle === 'REVIVING') {
      const p = (tick % 60) / 60;
      ctx.fillStyle = C.bgDeep;
      ctx.fillRect(cx - 26, cy + halfH + 4, 52, 8);
      ctx.fillStyle = C.gold;
      ctx.fillRect(cx - 24, cy + halfH + 6, Math.round(48 * p), 4);
    }

    // 合体 ×10 像素金角标
    if (entity.stackCount > 1) {
      const bx = cx + halfH - 18;
      const by = cy - halfH - 14;
      ctx.fillStyle = C.bgDeep;
      ctx.fillRect(bx, by, 48, 24);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, 48, 24);
      ctx.fillStyle = C.gold;
      ctx.font = `bold 16px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${entity.stackCount}`, bx + 24, by + 13);
    }

    // 锐利像素血条
    const barW = isBoss ? 124 : 52;
    const barH = isBoss ? 10 : 6;
    const ratio = entity.maxHp > 0 ? Math.max(0, Math.min(1, entity.hp / entity.maxHp)) : 0;
    const barY = cy - halfH - 18 + bobOffset;
    ctx.fillStyle = C.bgDeep;
    ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, barH + 4);
    ctx.fillStyle = isPlayer ? C.cyan : isBoss ? C.purple : C.crimson;
    ctx.fillRect(cx - barW / 2, barY, Math.round(barW * ratio), barH);

    ctx.restore();
  }

  private drawVisualCue(cue: VisualCueEvent, currentTick: number): void {
    if (!cue.pos) return;
    const age = currentTick - cue.tick;
    const duration = Math.max(1, cue.durationTicks);
    const progress = age / duration;
    const cx = cue.pos.x / COORD_SCALE;
    const cy = cue.pos.y / COORD_SCALE;
    const ctx = this.ctx;

    // 基地半血应急脉冲扩散波
    if (cue.type === 'BASE_PULSE') {
      const r = 60 + progress * 340;
      const alpha = Math.max(0, 1 - progress);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = C.crimson;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(10, r - 18), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 我方空投青色光柱 + 落地波纹
    if (cue.type === 'PLAYER_DROP') {
      const alpha = Math.max(0, 1 - progress);
      const beamW = Math.max(8, (1 - progress) * 56);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(98, 230, 216, 0.36)';
      ctx.fillRect(cx - beamW / 2, Math.max(200, cy - 420), beamW, 420);
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy + 12, 22 + progress * 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `bold 14px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.cyan;
      ctx.fillText('空投部署', cx, cy - 36 - age);
      ctx.restore();
    }

    // 敌方绯红裂隙传送特效（D02 空降堵门附带醒目标注）
    if (cue.type === 'ENEMY_RIFT') {
      const alpha = Math.max(0, 1 - progress);
      const h = 110 * (1 - progress * 0.45);
      const w = 18 + Math.sin(progress * Math.PI) * 34;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#240519';
      ctx.beginPath();
      ctx.ellipse(cx, cy, w, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = C.crimson;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = C.purple;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 20 + progress * 64, 0, Math.PI * 2);
      ctx.stroke();
      if (cue.text) {
        const tagW = 166;
        const tagH = 26;
        const tagY = Math.max(250, cy - h / 2 - 34);
        ctx.fillStyle = 'rgba(42, 6, 20, 0.94)';
        ctx.fillRect(cx - tagW / 2, tagY, tagW, tagH);
        ctx.strokeStyle = C.crimson;
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - tagW / 2, tagY, tagW, tagH);
        ctx.font = `bold 15px ${PIXEL_FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = C.gold;
        ctx.fillText(cue.text, cx, tagY + tagH / 2 + 1);
      }
      ctx.restore();
    }
  }
}
