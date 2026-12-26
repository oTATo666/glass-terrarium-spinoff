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
import { drawBossArt, drawBossDomeSilhouette, drawCharacterArt } from './art';
import {
  DraftCardTray,
  PIXEL_FONT_FAMILY,
  PIXEL_UI_COLORS as C,
  PortraitHud,
  ScamOverlayRenderer,
  SettlementModal,
} from './components';

const ZONE_STYLES: Readonly<
  Record<ZoneState['type'], { fill: string; stroke: string; label: string }>
> = {
  PUDDLE: {
    fill: 'rgba(42, 168, 160, 0.22)',
    stroke: 'rgba(98, 230, 216, 0.78)',
    label: '积水区',
  },
  SILENCE: {
    fill: 'rgba(130, 140, 178, 0.20)',
    stroke: 'rgba(180, 195, 232, 0.65)',
    label: '静音场',
  },
  ANTI_GIMMICK: {
    fill: 'rgba(255, 209, 102, 0.12)',
    stroke: 'rgba(255, 209, 102, 0.88)',
    label: '禁花活',
  },
  READ_ONLY: {
    fill: 'rgba(167, 139, 250, 0.18)',
    stroke: 'rgba(167, 139, 250, 0.82)',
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

/** 确定性荧光尘埃种子表（28 颗，无随机） */
const MOTE_SEEDS: readonly { x: number; y: number; r: number; speed: number; phase: number }[] =
  Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 197 + 83) % 860) + 20,
    y: ((i * 313 + 140) % 1020) + 160,
    r: 1.8 + (i % 3) * 1.1,
    speed: 0.35 + (i % 5) * 0.14,
    phase: i * 0.85,
  }));

/**
 * 精致 2D 粗描边怪谈渲染桥接层（Canvas 2D 矢量分层 + 深邃琉璃温室 + 立体琉璃祭坛）。
 * 全程平滑抗锯齿精绘、确定性 tick 驱动、保留防重叠飘字队列与 D02 空降标注。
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
    this.ctx.imageSmoothingEnabled = true;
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
    this.ctx.imageSmoothingEnabled = true;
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

    // 确定性微震屏（基于逻辑 tick）
    const shakeTicks = snapshot.hud.screenShakeTicks ?? 0;
    const shakeX =
      shakeTicks > 0 ? (snapshot.tick % 2 === 0 ? 1 : -1) * Math.min(6, shakeTicks) : 0;
    const shakeY =
      shakeTicks > 0 ? (snapshot.tick % 3 === 0 ? -1 : 1) * Math.min(5, shakeTicks) : 0;
    ctx.save();
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // 1) 深邃午夜靛紫温室背景
    this.drawGreenhouseBackdrop(snapshot);

    // 2) 战场功能性地面区域
    for (const zone of snapshot.zones) {
      this.drawZone(zone, snapshot.tick);
    }

    // 3) 双方立体琉璃祭坛基地
    this.drawGlassAltarBase('ENEMY', snapshot);
    this.drawGlassAltarBase('PLAYER', snapshot);

    // 4) 战场 2D 精绘单位与 Boss（按 y 排序营造纵深）
    const fieldEntities = snapshot.entities
      .filter((entity) => entity.layer === 'BATTLEFIELD')
      .slice()
      .sort((a, b) => a.pos.y - b.pos.y);

    for (const entity of fieldEntities) {
      this.drawEntity(entity, snapshot.tick);
    }

    // 5) 冲击波、空投/裂隙特效 + 防重叠合并飘字队列
    const textCues: VisualCueEvent[] = [];
    for (const cue of snapshot.visualCues) {
      if (cue.type === 'COUNTER_BANNER') continue;
      if (cue.type === 'BASE_PULSE' || cue.type === 'PLAYER_DROP' || cue.type === 'ENEMY_RIFT') {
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

  private drawGreenhouseBackdrop(snapshot: RenderSnapshot): void {
    const ctx = this.ctx;
    const tick = snapshot.tick;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    skyGrad.addColorStop(0, '#070516');
    skyGrad.addColorStop(0.24, '#130f2c');
    skyGrad.addColorStop(0.55, '#191438');
    skyGrad.addColorStop(0.84, '#0f0c24');
    skyGrad.addColorStop(1, '#070512');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 穹顶冷月光晕
    const moonGlow = ctx.createRadialGradient(450, 210, 20, 450, 260, 420);
    moonGlow.addColorStop(0, 'rgba(130, 232, 245, 0.22)');
    moonGlow.addColorStop(0.45, 'rgba(109, 75, 214, 0.12)');
    moonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, STAGE_WIDTH, 680);

    // 幕间撤退期间：在穹顶玻璃后方渲染巨型 Boss 暗影剪影 + 发光双瞳
    const stageState = snapshot.hud.bossStageState;
    if (
      snapshot.hud.bossId &&
      (stageState === 'RETREATING' || stageState === 'INTERMISSION')
    ) {
      drawBossDomeSilhouette(
        ctx,
        snapshot.hud.bossId,
        STAGE_WIDTH / 2,
        290,
        snapshot.hud.bossPhaseIndex ?? 1,
        tick,
      );
    }

    // 哥特玻璃穹顶拱肋
    ctx.save();
    ctx.strokeStyle = 'rgba(128, 224, 218, 0.16)';
    ctx.lineWidth = 5;
    for (const radius of [560, 430, 300]) {
      ctx.beginPath();
      ctx.arc(STAGE_WIDTH / 2, 560, radius, Math.PI, 0);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    for (let i = -3; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(STAGE_WIDTH / 2, 16);
      ctx.quadraticCurveTo(STAGE_WIDTH / 2 + i * 110, 240, STAGE_WIDTH / 2 + i * 165, 560);
      ctx.stroke();
    }
    ctx.restore();

    // 3 道斜射冷月光束
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      const bx = 110 + i * 260;
      const beamGrad = ctx.createLinearGradient(bx, 0, bx + 160, 980);
      beamGrad.addColorStop(0, 'rgba(155, 245, 240, 0.08)');
      beamGrad.addColorStop(0.65, 'rgba(155, 245, 240, 0.03)');
      beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 120, 0);
      ctx.lineTo(bx + 290, 1080);
      ctx.lineTo(bx + 110, 1080);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 精致透视琉璃地砖网格（主战场 240 ~ 1110）
    ctx.save();
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.11)';
    ctx.lineWidth = 1.6;
    for (let i = -5; i <= 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(STAGE_WIDTH / 2 + i * 68, 250);
      ctx.lineTo(STAGE_WIDTH / 2 + i * 118, 1120);
      ctx.stroke();
    }
    for (let r = 0; r <= 9; r += 1) {
      const t = r / 9;
      const y = 250 + t * t * 870;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STAGE_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();

    // 中央炼金星阵 + 双色中线
    const midY = (ENEMY_BASE_POS.y + PLAYER_BASE_POS.y) / (2 * COORD_SCALE);
    ctx.save();
    ctx.translate(STAGE_WIDTH / 2, midY);
    ctx.scale(1, 0.44);
    ctx.rotate(tick * 0.008);
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.20)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 160, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.36)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.moveTo(0, midY - 2);
    ctx.lineTo(STAGE_WIDTH, midY - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.38)';
    ctx.beginPath();
    ctx.moveTo(0, midY + 2);
    ctx.lineTo(STAGE_WIDTH, midY + 2);
    ctx.stroke();
    ctx.restore();

    // 确定性漂浮荧光尘埃
    ctx.save();
    for (const mote of MOTE_SEEDS) {
      const mx = mote.x + Math.sin(tick * 0.03 + mote.phase) * 14;
      const my = ((mote.y - tick * mote.speed) % 1020 + 1020) % 1020 + 140;
      const alpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(tick * 0.08 + mote.phase));
      ctx.fillStyle = `rgba(140, 245, 238, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGlassAltarBase(side: 'PLAYER' | 'ENEMY', snapshot: RenderSnapshot): void {
    const ctx = this.ctx;
    const pos = side === 'PLAYER' ? PLAYER_BASE_POS : ENEMY_BASE_POS;
    const cx = pos.x / COORD_SCALE;
    const cy = pos.y / COORD_SCALE;
    const sideHud = side === 'PLAYER' ? snapshot.hud.player : snapshot.hud.enemy;
    const ratio = sideHud.maxHp > 0 ? Math.max(0, Math.min(1, sideHud.hp / sideHud.maxHp)) : 0;
    const isPlayer = side === 'PLAYER';
    const accent = isPlayer ? C.cyan : C.crimson;
    const accentDeep = isPlayer ? '#104954' : '#5c1129';
    const pulseReady = sideHud.emergencyPulseReady === true;
    const pulseFlash = (sideHud.emergencyPulseFlashTicks ?? 0) > 0;
    const floatY = Math.sin(snapshot.tick * 0.1 + (isPlayer ? 0 : Math.PI)) * 5;

    ctx.save();
    ctx.translate(cx, cy);

    // 祭坛投影
    const shadow = ctx.createRadialGradient(0, 28, 10, 0, 28, 96);
    shadow.addColorStop(0, 'rgba(6, 4, 14, 0.7)');
    shadow.addColorStop(1, 'rgba(6, 4, 14, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(0, 28, 96, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // 应急脉冲旋转护盾环
    if (pulseReady || pulseFlash) {
      ctx.save();
      ctx.translate(0, 12);
      ctx.scale(1, 0.42);
      ctx.rotate(snapshot.tick * 0.05 * (isPlayer ? 1 : -1));
      ctx.strokeStyle = pulseFlash ? C.gold : accent;
      ctx.lineWidth = pulseFlash ? 6 : 3;
      ctx.setLineDash([18, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, 88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 多阶八角琉璃底座
    for (let layer = 0; layer < 2; layer += 1) {
      const rx = 68 - layer * 16;
      const ry = 26 - layer * 7;
      const ly = 20 - layer * 14;
      const baseGrad = ctx.createLinearGradient(-rx, ly, rx, ly);
      baseGrad.addColorStop(0, accentDeep);
      baseGrad.addColorStop(0.5, '#2b2450');
      baseGrad.addColorStop(1, accentDeep);
      ctx.fillStyle = baseGrad;
      ctx.strokeStyle = '#090612';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, ly, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = `${accent}aa`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 悬浮水晶核心
    ctx.save();
    ctx.translate(0, -18 + floatY);
    const coreGlow = ctx.createRadialGradient(0, 0, 4, 0, 0, 56);
    coreGlow.addColorStop(0, pulseFlash ? 'rgba(255,209,102,0.85)' : `${accent}66`);
    coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coreGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    const crystalGrad = ctx.createLinearGradient(-22, -40, 22, 34);
    crystalGrad.addColorStop(0, '#ffffff');
    crystalGrad.addColorStop(0.35, accent);
    crystalGrad.addColorStop(1, accentDeep);
    ctx.fillStyle = crystalGrad;
    ctx.strokeStyle = '#090612';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(24, -6);
    ctx.lineTo(14, 30);
    ctx.lineTo(0, 38);
    ctx.lineTo(-14, 30);
    ctx.lineTo(-24, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 随血量出现的渐进发光裂纹
    if (ratio < 0.7) {
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-6, -24);
      ctx.lineTo(4, -6);
      ctx.lineTo(-4, 12);
      ctx.stroke();
    }
    if (ratio < 0.4) {
      ctx.strokeStyle = C.crimson;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(12, -16);
      ctx.lineTo(-2, 4);
      ctx.lineTo(10, 22);
      ctx.stroke();
    }
    ctx.restore();

    // 精致基地血条
    const barW = 120;
    const barY = isPlayer ? 54 : -68;
    ctx.fillStyle = 'rgba(7, 6, 15, 0.9)';
    ctx.fillRect(-barW / 2 - 2, barY - 2, barW + 4, 12);
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-barW / 2 - 2, barY - 2, barW + 4, 12);
    ctx.fillStyle = accent;
    ctx.fillRect(-barW / 2, barY, Math.round(barW * ratio), 8);

    ctx.restore();
  }

  private drawZone(zone: ZoneState, tick: number): void {
    const ctx = this.ctx;
    const style = ZONE_STYLES[zone.type];
    const cx = zone.center.x / COORD_SCALE;
    const cy = zone.center.y / COORD_SCALE;
    const r = zone.radius / COORD_SCALE;

    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, style.fill);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = zone.type === 'REDLINE_LOCK' ? 4 : 2.5;
    ctx.setLineDash(zone.type === 'REDLINE_LOCK' ? [14, 8] : [10, 8]);
    ctx.lineDashOffset = -tick * 0.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = style.stroke;
    ctx.font = `bold 17px ${PIXEL_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(style.label, cx, cy - r + 22);
    ctx.restore();
  }

  private drawEntity(entity: EntityRenderItem, tick: number): void {
    const ctx = this.ctx;
    const cx = entity.pos.x / COORD_SCALE;
    const cy = entity.pos.y / COORD_SCALE;
    const isBoss = entity.unitId.startsWith('BOSS_');

    // Boss 幕间期间彻底离开主战场（改为穹顶剪影）
    if (isBoss && entity.bossStageState === 'INTERMISSION') {
      return;
    }

    const isPlayer = entity.faction === 'PLAYER';
    const isHit = (entity.hitFlashTicks ?? 0) > 0;
    const isAttacking = (entity.attackAnimTicks ?? 0) > 0;

    ctx.save();

    if (isBoss) {
      const stage = entity.bossStageState ?? 'ENGAGED';
      if (stage === 'RETURNING') {
        // 进化返场光柱
        const beam = ctx.createLinearGradient(cx, 0, cx, cy + 80);
        beam.addColorStop(0, 'rgba(255, 209, 102, 0.36)');
        beam.addColorStop(1, 'rgba(255, 46, 85, 0)');
        ctx.fillStyle = beam;
        ctx.fillRect(cx - 88, 0, 176, cy + 80);
      }

      drawBossArt(ctx, entity.unitId, cx, cy, {
        phaseIndex: entity.bossPhaseIndex ?? 1,
        scale: 1.55,
        tick,
        isHit,
        alpha: stage === 'RETREATING' ? 0.55 : 1,
      });

      // 无坐标态紫青故障虚线框
      if (entity.isUncoordinated) {
        ctx.strokeStyle = tick % 8 < 4 ? C.purple : C.cyan;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 6]);
        ctx.strokeRect(cx - 94, cy - 94, 188, 188);
        ctx.setLineDash([]);
      }
      ctx.restore();
      return;
    }

    const drawScale =
      entity.unitId === 'D01' ? 1.48 : entity.unitId === 'D01_MINION' ? 0.88 : 1.18;

    // 阵营脚底薄环
    ctx.save();
    ctx.translate(cx, cy + 24 * drawScale);
    ctx.scale(1, 0.36);
    ctx.strokeStyle = isPlayer ? 'rgba(98, 230, 216, 0.72)' : 'rgba(255, 46, 85, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 22 * drawScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawCharacterArt(ctx, entity.unitId, cx, cy, {
      scale: drawScale,
      tick,
      isMoving: entity.isMoving === true,
      isHit,
      isReviving: entity.lifecycle === 'REVIVING',
      isAttacking,
      flipX: entity.facingDir === -1,
      alpha: entity.lifecycle === 'REVIVING' ? 0.65 : 1,
    });

    // 灵魂锚点徽标
    if (entity.isSoulAnchored) {
      ctx.fillStyle = C.purple;
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + 26, cy - 28, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 合体 ×10 金角标
    if (entity.stackCount > 1) {
      const bx = cx + 18;
      const by = cy - 52;
      ctx.fillStyle = C.bgDeep;
      ctx.fillRect(bx, by, 44, 22);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, 44, 22);
      ctx.fillStyle = C.gold;
      ctx.font = `bold 15px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${entity.stackCount}`, bx + 22, by + 12);
    }

    // 精致炼金双层血条
    const barW = 54;
    const barH = 7;
    const ratio = entity.maxHp > 0 ? Math.max(0, Math.min(1, entity.hp / entity.maxHp)) : 0;
    const barY = cy - 42 * drawScale;
    ctx.fillStyle = 'rgba(7, 6, 15, 0.92)';
    ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, barH + 4);
    ctx.strokeStyle = isPlayer ? 'rgba(98, 230, 216, 0.65)' : 'rgba(255, 46, 85, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cx - barW / 2 - 2, barY - 2, barW + 4, barH + 4);
    ctx.fillStyle = isPlayer ? C.cyan : C.crimson;
    ctx.fillRect(cx - barW / 2, barY, Math.round(barW * ratio), barH);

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

  private drawVisualCue(cue: VisualCueEvent, currentTick: number): void {
    if (!cue.pos) return;
    const age = currentTick - cue.tick;
    const duration = Math.max(1, cue.durationTicks);
    const progress = age / duration;
    const cx = cue.pos.x / COORD_SCALE;
    const cy = cue.pos.y / COORD_SCALE;
    const ctx = this.ctx;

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

    if (cue.type === 'PLAYER_DROP') {
      const alpha = Math.max(0, 1 - progress);
      const beamW = Math.max(8, (1 - progress) * 58);
      ctx.save();
      ctx.globalAlpha = alpha;
      const beamGrad = ctx.createLinearGradient(cx, Math.max(200, cy - 420), cx, cy + 16);
      beamGrad.addColorStop(0, 'rgba(98, 230, 216, 0)');
      beamGrad.addColorStop(1, 'rgba(98, 230, 216, 0.45)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(cx - beamW / 2, Math.max(200, cy - 420), beamW, 436);
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy + 12, 22 + progress * 76, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `bold 14px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.cyan;
      ctx.fillText('空投部署', cx, cy - 40 - age);
      ctx.restore();
    }

    if (cue.type === 'ENEMY_RIFT') {
      const alpha = Math.max(0, 1 - progress);
      const h = 112 * (1 - progress * 0.45);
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
