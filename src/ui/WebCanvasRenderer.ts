import type {
  DomeWeakpointView,
  EntityRenderItem,
  IRendererBridge,
  ParadoxRoomRule,
  ParadoxRoomState,
  PlayerCommand,
  PowerPylonState,
  RenderSnapshot,
  UiAnchorSlot,
  VisualCueEvent,
  ZoneState,
} from '@/types';
import {
  COORD_SCALE,
  DEPLOY_ZONE_MAX_X,
  DEPLOY_ZONE_MAX_Y,
  DEPLOY_ZONE_MIN_X,
  DEPLOY_ZONE_MIN_Y,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from '@/types';
import { ENEMY_BASE_POS, PLAYER_BASE_POS } from '@/core';
import { drawBossArt, drawBossDomeSilhouette, drawCharacterArt } from './art';
import { soundSynth } from './audio';
import { VfxPool } from './vfx';
import {
  DraftCardTray,
  PIXEL_FONT_FAMILY,
  PIXEL_UI_COLORS as C,
  PortraitHud,
  ScamOverlayRenderer,
  SettlementModal,
  type PortraitMetaTarget,
} from './components';
import type { DragDropPreview } from './components/DraftCardTray';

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

const PREVIEW_RADIUS_MAP: Readonly<Record<string, number>> = {
  A04: 1800,
  A05: 2600,
  B04: 2600,
  B06: 900,
  C02: 1200,
  C05: 1400,
  D03: 520,
  A01: 1800,
  E01: 1500,
  E03: 1500,
  E06: 1800,
};

const PARADOX_ROOM_STYLES: Readonly<
  Record<ParadoxRoomRule, { fill: string; stroke: string; label: string }>
> = {
  MOVE_INSTANT_KILL: {
    fill: 'rgba(255, 46, 85, 0.08)',
    stroke: 'rgba(255, 46, 85, 0.55)',
    label: '⚠ 移动即死',
  },
  STILL_INSTANT_KILL: {
    fill: 'rgba(255, 209, 102, 0.08)',
    stroke: 'rgba(255, 209, 102, 0.55)',
    label: '⚠ 静止即死',
  },
  HEAL_TO_TRUE_DMG: {
    fill: 'rgba(167, 139, 250, 0.09)',
    stroke: 'rgba(167, 139, 250, 0.55)',
    label: '⚠ 回血变真伤',
  },
};

const MOTE_SEEDS: readonly { x: number; y: number; r: number; speed: number; phase: number }[] =
  Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 197 + 83) % 860) + 20,
    y: ((i * 313 + 140) % 1020) + 160,
    r: 1.8 + (i % 3) * 1.1,
    speed: 0.35 + (i % 5) * 0.14,
    phase: i * 0.85,
  }));

/**
 * 精致 2D 粗描边怪谈渲染桥接层：
 * - 深邃午夜靛紫玻璃温室 + 立体琉璃祭坛基地；
 * - Boss 幕间穹顶剪影 + 可点击「破窗追击」弱点裂隙；
 * - 拖拽空投实时落点光圈与兵种作用半径预览；
 * - 假广告糊脸「广告加载中 99%」贴纸、红笔删除线、碎玻璃飞溅、3 帧视觉顿帧与程序化音效联动。
 */
export class WebCanvasRenderer implements IRendererBridge {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hudRoot: HTMLElement;
  private commandSink: ((cmd: PlayerCommand) => void) | null = null;
  private latestSnapshot: RenderSnapshot | null = null;
  private dragPreview: DragDropPreview | null = null;
  private openMetaHandler: ((target: PortraitMetaTarget) => void) | null = null;
  private debugVisible = false;
  private battleUiVisible = true;
  private lastProcessedCueId = 0;
  private lastVfxCueId = 0;
  private lastRoundSeen = 1;
  private comboCounter = 0;
  private lastComboTick = -999;
  private prevFakeAdActive = false;
  private prevBossCutinText: string | null = null;
  private readonly vfxPool = new VfxPool();
  private readonly prevEntityMap = new Map<
    number,
    { x: number; y: number; isPlayer: boolean; attackTicks: number; isBoss: boolean }
  >();
  private backdropNormalCanvas: HTMLCanvasElement | null = null;
  private backdropIntermissionCanvas: HTMLCanvasElement | null = null;
  private visualTickOffset = 0;

  private hud: PortraitHud | null = null;
  private draftTray: DraftCardTray | null = null;
  private scamOverlay: ScamOverlayRenderer | null = null;
  private settlementModal: SettlementModal | null = null;

  private readonly handleCanvasClick = (event: MouseEvent): void => {
    if (!this.commandSink || !this.latestSnapshot) return;
    soundSynth.unlock();
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const stageX = ((event.clientX - rect.left) / rect.width) * STAGE_WIDTH;
    const stageY = ((event.clientY - rect.top) / rect.height) * STAGE_HEIGHT;
    const logicalX = stageX * COORD_SCALE;
    const logicalY = stageY * COORD_SCALE;

    // 1) 优先检测 Boss 幕间穹顶弱点点击（破窗追击）
    const weakpoints = this.latestSnapshot.hud.domeWeakpoints ?? [];
    for (const wp of weakpoints) {
      if (wp.cracked) continue;
      const dx = logicalX - wp.pos.x;
      const dy = logicalY - wp.pos.y;
      if (dx * dx + dy * dy <= 850 * 850) {
        soundSynth.playGlassShatter();
        this.commandSink({
          type: 'CRACK_DOME_WEAKPOINT',
          weakpointId: wp.weakpointId,
          tick: this.latestSnapshot.tick,
        });
        return;
      }
    }

    // 2) 检测战场边缘化身点击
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

  unlockAudio(): void {
    soundSynth.unlock();
  }

  setOpenMetaHandler(handler: ((target: PortraitMetaTarget) => void) | null): void {
    this.openMetaHandler = handler;
  }

  setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.hud?.setDebugVisible(visible);
  }

  setBattleUiVisible(visible: boolean): void {
    this.battleUiVisible = visible;
    const display = visible ? '' : 'none';
    if (this.hud) this.hud.element.style.display = display;
    if (this.draftTray) this.draftTray.element.style.display = display;
    if (this.scamOverlay) this.scamOverlay.element.style.display = display;
    if (this.settlementModal) {
      this.settlementModal.element.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) this.settlementModal.element.style.display = 'none';
    }
    if (!visible) {
      this.draftTray?.clearTransientPreviews();
      this.dragPreview = null;
    }
  }

  setDragPreview(preview: DragDropPreview | null): void {
    this.dragPreview = preview;
    if (this.latestSnapshot) {
      this.drawBattlefield(this.latestSnapshot, this.latestSnapshot.tick + this.visualTickOffset);
    }
  }

  mount(commandSink: (cmd: PlayerCommand) => void): void {
    this.unmount();
    this.commandSink = commandSink;

    const forward = (cmd: PlayerCommand): void => {
      soundSynth.unlock();
      this.commandSink?.(cmd);
    };

    const hud = new PortraitHud({
      onCommand: forward,
      debugVisible: this.debugVisible,
      onToggleMute: () => soundSynth.toggleMute(),
      onOpenMeta: (target) => {
        soundSynth.unlock();
        this.openMetaHandler?.(target);
      },
    });
    const draftTray = new DraftCardTray({
      onCommand: forward,
      onDragPreview: (preview) => this.setDragPreview(preview),
      onCardHover: () => {
        soundSynth.unlock();
        soundSynth.playCardHover();
      },
    });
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
    this.setBattleUiVisible(this.battleUiVisible);

    this.canvas.addEventListener('click', this.handleCanvasClick);
  }

  render(snapshot: RenderSnapshot): void {
    this.latestSnapshot = snapshot;
    this.visualTickOffset = 0;
    this.ctx.imageSmoothingEnabled = true;
    this.processAudioCues(snapshot);
    this.ingestVfxEvents(snapshot);
    this.drawBattlefield(snapshot, snapshot.tick);

    this.hud?.render(snapshot.hud);
    this.draftTray?.render(snapshot.hud);
    this.scamOverlay?.render(snapshot.tick, snapshot.hud.activeScams);
    this.settlementModal?.render(snapshot.settlement, snapshot.tick);
  }

  /**
   * 60fps 纯 Canvas 视觉重绘入口：
   * 推进零 GC VFX 粒子池与环境光效相位，零 DOM 读写，绝不干扰 20Hz 逻辑确定性。
   */
  renderVisualFrame(dtMs: number): void {
    if (!this.latestSnapshot) return;
    const clampedMs = Math.max(0, Math.min(50, dtMs));
    this.vfxPool.step(clampedMs / 16.67);
    this.visualTickOffset = Math.min(1.2, this.visualTickOffset + clampedMs / 50);
    const smoothTick = this.latestSnapshot.tick + this.visualTickOffset;
    this.drawBattlefield(this.latestSnapshot, smoothTick);
    this.hud?.renderVisualFrame(clampedMs);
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

  private processAudioCues(snapshot: RenderSnapshot): void {
    const tick = snapshot.tick;
    if (tick === 0) {
      this.lastProcessedCueId = 0;
      this.comboCounter = 0;
      this.lastComboTick = -999;
      this.prevFakeAdActive = false;
      this.prevBossCutinText = null;
    }

    const fakeAdNow = snapshot.hud.activeScams.some((scam) => scam.type === 'FAKE_AD_POPUP');
    if (fakeAdNow && !this.prevFakeAdActive) {
      soundSynth.playFakeAdGlitch();
    }
    this.prevFakeAdActive = fakeAdNow;

    const cutinNow = snapshot.hud.bossCutinText ?? null;
    if (cutinNow && cutinNow !== this.prevBossCutinText) {
      if (snapshot.hud.bossId === 'BOSS_LANDLADY') {
        soundSynth.playLandladySnip();
      } else if (snapshot.hud.bossId === 'BOSS_HIVE') {
        soundSynth.playHivePulse();
      }
    }
    this.prevBossCutinText = cutinNow;

    for (const cue of snapshot.visualCues) {
      if (cue.cueId <= this.lastProcessedCueId) continue;
      this.lastProcessedCueId = cue.cueId;
      if (cue.type === 'PLAYER_DROP') {
        soundSynth.playDropBeam();
      } else if (cue.type === 'GLASS_SHATTER') {
        soundSynth.playGlassShatter();
      } else if (cue.type === 'REDACTION_SLASH') {
        soundSynth.playRedactionSlash();
      } else if (cue.type === 'ROULETTE_LIVE') {
        soundSynth.playRevolverBoom(cue.text === 'SAWED');
      } else if (cue.type === 'ROULETTE_BLANK') {
        soundSynth.playRevolverDryClick();
      } else if (cue.type === 'ROULETTE_SPIN') {
        soundSynth.playRevolverSpin();
      } else if (cue.type === 'ROULETTE_PEEK') {
        soundSynth.playRevolverPeek();
      } else if (cue.type === 'COUNTER_BANNER') {
        if (tick - this.lastComboTick <= 80) {
          this.comboCounter += 1;
        } else {
          this.comboCounter = 0;
        }
        this.lastComboTick = tick;
        soundSynth.playCounterCombo(this.comboCounter);
      }
    }
  }

  private ingestVfxEvents(snapshot: RenderSnapshot): void {
    const tick = snapshot.tick;
    if (tick === 0) {
      this.lastVfxCueId = 0;
      this.lastRoundSeen = snapshot.hud.round;
      this.prevEntityMap.clear();
      this.vfxPool.reset(20261226);
      return;
    }
    if (snapshot.hud.round !== this.lastRoundSeen) {
      this.lastRoundSeen = snapshot.hud.round;
      this.prevEntityMap.clear();
    }

    const currentIds = new Set<number>();
    for (const entity of snapshot.entities) {
      if (entity.layer !== 'BATTLEFIELD') continue;
      currentIds.add(entity.entityId);
      const cx = entity.pos.x / COORD_SCALE;
      const cy = entity.pos.y / COORD_SCALE;
      const isPlayer = entity.faction === 'PLAYER';
      const isBoss = entity.unitId.startsWith('BOSS_');
      const attackTicks = entity.attackAnimTicks ?? 0;
      const prev = this.prevEntityMap.get(entity.entityId);

      if (attackTicks > 0 && (!prev || prev.attackTicks === 0)) {
        const isRanged =
          entity.unitId === 'A01' ||
          entity.unitId === 'A04' ||
          entity.unitId === 'B05' ||
          entity.unitId === 'C02' ||
          entity.unitId === 'E02' ||
          entity.unitId === 'E03';
        const facingDir = entity.facingDir ?? (isPlayer ? 1 : -1);
        this.vfxPool.spawnAttackSlash(
          cx + (facingDir < 0 ? -16 : 16),
          cy - 6,
          facingDir,
          isPlayer ? '#62e6d8' : '#ff5f82',
          isRanged,
        );
      }

      this.prevEntityMap.set(entity.entityId, { x: cx, y: cy, isPlayer, attackTicks, isBoss });
    }

    for (const [entityId, prev] of this.prevEntityMap) {
      if (currentIds.has(entityId)) continue;
      this.prevEntityMap.delete(entityId);
      if (!prev.isBoss) {
        this.vfxPool.spawnDeathBurst(prev.x, prev.y, prev.isPlayer);
      }
    }

    for (const cue of snapshot.visualCues) {
      if (cue.cueId <= this.lastVfxCueId) continue;
      this.lastVfxCueId = cue.cueId;
      const cx = cue.pos ? cue.pos.x / COORD_SCALE : STAGE_WIDTH / 2;
      const cy = cue.pos ? cue.pos.y / COORD_SCALE : STAGE_HEIGHT * 0.44;
      if (cue.type === 'HIT_FLASH') {
        const isCrit = Boolean(cue.text && (cue.text.includes('暴') || cue.text.includes('!')));
        this.vfxPool.spawnHitSparks(cx, cy - 8, isCrit ? '#ffd166' : '#ffe8a3', 7, isCrit);
      } else if (cue.type === 'PLAYER_DROP') {
        this.vfxPool.spawnDropBurst(cx, cy + 12, true);
      } else if (cue.type === 'ENEMY_RIFT') {
        this.vfxPool.spawnDropBurst(cx, cy + 10, false);
      } else if (cue.type === 'GLASS_SHATTER') {
        this.vfxPool.spawnGlassBurst(cx, cy);
      } else if (cue.type === 'COUNTER_BANNER') {
        this.vfxPool.spawnCounterShockwave(STAGE_WIDTH / 2, STAGE_HEIGHT * 0.44, '#ffd166');
      } else if (cue.type === 'BASE_PULSE') {
        this.vfxPool.spawnCounterShockwave(cx, cy, '#ff4d6d');
      } else if (cue.type === 'ROULETTE_LIVE') {
        this.vfxPool.spawnMuzzleBlast(cx, cy, true, cue.text === 'SAWED');
      } else if (cue.type === 'ROULETTE_BLANK') {
        this.vfxPool.spawnMuzzleBlast(cx, cy, false, false);
      }
    }
  }

  private drawBattlefield(snapshot: RenderSnapshot, visualTick = snapshot.tick): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 确定性微震屏 + 纯视觉 3 帧 Hit-Stop 轻缩放冲击
    const shakeTicks = snapshot.hud.screenShakeTicks ?? 0;
    const hitStopTicks = snapshot.hud.hitStopVisualTicks ?? 0;
    const shakeX =
      shakeTicks > 0 ? (snapshot.tick % 2 === 0 ? 1 : -1) * Math.min(6, shakeTicks) : 0;
    const shakeY =
      shakeTicks > 0 ? (snapshot.tick % 3 === 0 ? -1 : 1) * Math.min(5, shakeTicks) : 0;

    ctx.save();
    if (hitStopTicks > 0) {
      ctx.translate(STAGE_WIDTH / 2, STAGE_HEIGHT / 2);
      ctx.scale(1.014, 1.014);
      ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);
    }
    if (shakeX !== 0 || shakeY !== 0) {
      ctx.translate(shakeX, shakeY);
    }

    // 1) 深邃午夜靛紫温室背景（离屏缓存背景 + 60fps 动态星阵/尘埃/穹顶剪影）
    this.drawGreenhouseBackdrop(snapshot, visualTick);

    // 2) 嵌套悖论箱矛盾子房间 & 战场功能性地面区域
    if (snapshot.paradoxRooms && snapshot.paradoxRooms.length > 0) {
      this.drawParadoxRooms(snapshot.paradoxRooms, visualTick);
    }
    for (const zone of snapshot.zones) {
      this.drawZone(zone, visualTick);
    }

    // 2b) 绝对数值体供能桩连线
    if (snapshot.powerPylons && snapshot.powerPylons.length > 0) {
      this.drawPowerPylons(snapshot.powerPylons, snapshot.entities, visualTick);
    }

    // 3) 拖拽空投实时落点光圈 + 兵种作用半径预览
    if (this.dragPreview) {
      this.drawDragPreview(this.dragPreview, visualTick);
    }

    // 4) 双方立体琉璃祭坛基地
    this.drawGlassAltarBase('ENEMY', snapshot, visualTick);
    this.drawGlassAltarBase('PLAYER', snapshot, visualTick);

    // 5) 战场 2D 精绘单位与 Boss（按 y 排序营造纵深）
    const fieldEntities = snapshot.entities
      .filter((entity) => entity.layer === 'BATTLEFIELD')
      .slice()
      .sort((a, b) => a.pos.y - b.pos.y);

    for (const entity of fieldEntities) {
      this.drawEntity(entity, visualTick);
    }

    // 6) Boss 幕间可点击穹顶裂隙弱点（破窗追击）
    const weakpoints = snapshot.hud.domeWeakpoints ?? [];
    for (const wp of weakpoints) {
      if (!wp.cracked) {
        this.drawDomeWeakpoint(wp, visualTick);
      }
    }

    // 7) 冲击波、空投/裂隙/碎玻璃特效 + 零 GC VFX 对象池 + 防重叠合并飘字队列
    const textCues: VisualCueEvent[] = [];
    for (const cue of snapshot.visualCues) {
      if (cue.type === 'COUNTER_BANNER') continue;
      if (
        cue.type === 'BASE_PULSE' ||
        cue.type === 'PLAYER_DROP' ||
        cue.type === 'ENEMY_RIFT' ||
        cue.type === 'GLASS_SHATTER'
      ) {
        this.drawVisualCue(cue, snapshot.tick);
        if (cue.type === 'BASE_PULSE' && cue.text) {
          textCues.push(cue);
        }
      } else if (
        cue.type === 'REDACTION_SLASH' ||
        cue.type === 'ROULETTE_LIVE' ||
        cue.type === 'ROULETTE_SPIN' ||
        cue.type === 'ROULETTE_PEEK'
      ) {
        continue;
      } else if (cue.text) {
        textCues.push(cue);
      }
    }
    this.vfxPool.render(ctx);
    this.drawMergedFloatingTexts(textCues, snapshot.tick);

    // 8) 红笔划掉斜向粗红墨水删除线特效
    const slashTicks = snapshot.hud.redactionSlashTicks ?? 0;
    if (slashTicks > 0) {
      this.drawRedactionSlash(slashTicks);
    }

    // 9) Hit-Stop 边缘金青琉璃闪光
    if (hitStopTicks > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 209, 102, ${(0.22 * hitStopTicks).toFixed(2)})`;
      ctx.lineWidth = 22;
      ctx.strokeRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      ctx.restore();
    }

    // 10) 恶魔左轮屏幕边缘晕影闪光（零 ctx.filter / 零 shadowBlur）
    const vignetteTicks = snapshot.hud.vignetteFlashTicks ?? 0;
    const vignetteColor = snapshot.hud.vignetteFlashColor ?? null;
    if (vignetteTicks > 0 && vignetteColor) {
      const alpha = Math.min(0.68, (vignetteTicks / 16) * 0.62);
      const rgb =
        vignetteColor === 'CRIMSON'
          ? '255, 46, 85'
          : vignetteColor === 'CYAN'
            ? '98, 230, 216'
            : '255, 209, 102';
      ctx.save();
      const grad = ctx.createRadialGradient(
        STAGE_WIDTH / 2,
        STAGE_HEIGHT / 2,
        STAGE_WIDTH * 0.34,
        STAGE_WIDTH / 2,
        STAGE_HEIGHT / 2,
        STAGE_HEIGHT * 0.62,
      );
      grad.addColorStop(0, `rgba(${rgb}, 0)`);
      grad.addColorStop(1, `rgba(${rgb}, ${alpha.toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      ctx.restore();
    }

    // 11) 恶魔连赌徽章（≥2 连胜在左上净空区显示）
    const streak = snapshot.hud.roulette?.streakCount ?? 0;
    if (streak >= 2) {
      ctx.save();
      const bx = 18;
      const by = 296;
      const bw = 186;
      const bh = 32;
      ctx.fillStyle = 'rgba(26, 12, 34, 0.92)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.font = `bold 17px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.gold;
      ctx.fillText(`🔥 恶魔连赌 ×${streak}`, bx + bw / 2, by + bh / 2 + 1);
      ctx.restore();
    }

    ctx.restore();
  }

  private getStaticBackdropCanvas(isBossIntermission: boolean): HTMLCanvasElement | null {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const existing = isBossIntermission
      ? this.backdropIntermissionCanvas
      : this.backdropNormalCanvas;
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = STAGE_WIDTH;
    canvas.height = STAGE_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const skyGrad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
    if (isBossIntermission) {
      skyGrad.addColorStop(0, '#141030');
      skyGrad.addColorStop(0.24, '#22194a');
      skyGrad.addColorStop(0.55, '#271d54');
    } else {
      skyGrad.addColorStop(0, '#070516');
      skyGrad.addColorStop(0.24, '#130f2c');
      skyGrad.addColorStop(0.55, '#191438');
    }
    skyGrad.addColorStop(0.84, '#0f0c24');
    skyGrad.addColorStop(1, '#070512');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // 穹顶冷月光晕
    const moonGlow = ctx.createRadialGradient(450, 290, 20, 450, 320, 420);
    moonGlow.addColorStop(0, 'rgba(130, 232, 245, 0.24)');
    moonGlow.addColorStop(0.45, 'rgba(109, 75, 214, 0.14)');
    moonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = moonGlow;
    ctx.fillRect(0, 0, STAGE_WIDTH, 720);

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

    // 精致透视琉璃地砖网格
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

    // 双色中线
    const midY = (ENEMY_BASE_POS.y + PLAYER_BASE_POS.y) / (2 * COORD_SCALE);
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

    if (isBossIntermission) {
      this.backdropIntermissionCanvas = canvas;
    } else {
      this.backdropNormalCanvas = canvas;
    }
    return canvas;
  }

  private drawGreenhouseBackdrop(snapshot: RenderSnapshot, tick: number): void {
    const ctx = this.ctx;
    const stageState = snapshot.hud.bossStageState;
    const isBossIntermission = Boolean(
      snapshot.hud.bossId && (stageState === 'RETREATING' || stageState === 'INTERMISSION'),
    );

    const staticBackdrop = this.getStaticBackdropCanvas(isBossIntermission);
    if (staticBackdrop) {
      ctx.drawImage(staticBackdrop, 0, 0);
    }

    // 幕间撤退期间：下移至顶部 Boss 面板正下方开阔玻璃穹顶区（y≈310~390 无遮挡）
    if (isBossIntermission && snapshot.hud.bossId) {
      const backlight = ctx.createRadialGradient(
        STAGE_WIDTH / 2,
        690,
        40,
        STAGE_WIDTH / 2,
        690,
        360,
      );
      backlight.addColorStop(0, 'rgba(255, 46, 85, 0.28)');
      backlight.addColorStop(0.5, 'rgba(109, 75, 214, 0.20)');
      backlight.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = backlight;
      ctx.fillRect(0, 320, STAGE_WIDTH, 720);

      drawBossDomeSilhouette(
        ctx,
        snapshot.hud.bossId,
        STAGE_WIDTH / 2,
        690,
        snapshot.hud.bossPhaseIndex ?? 1,
        tick,
      );
    }

    // 动态旋转中央炼金星阵
    const midY = (ENEMY_BASE_POS.y + PLAYER_BASE_POS.y) / (2 * COORD_SCALE);
    ctx.save();
    ctx.translate(STAGE_WIDTH / 2, midY);
    ctx.scale(1, 0.44);
    ctx.rotate(tick * 0.01);
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 160, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.20)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, Math.PI * 2);
    ctx.stroke();
    // 炼金六芒星内接三角
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.14)';
    ctx.lineWidth = 2;
    for (let tri = 0; tri < 2; tri += 1) {
      ctx.beginPath();
      for (let v = 0; v < 3; v += 1) {
        const a = (v * Math.PI * 2) / 3 + tri * Math.PI;
        const px = Math.cos(a) * 144;
        const py = Math.sin(a) * 144;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    // 确定性漂浮荧光尘埃
    ctx.save();
    for (const mote of MOTE_SEEDS) {
      const mx = mote.x + Math.sin(tick * 0.03 + mote.phase) * 14;
      const my = (((mote.y - tick * mote.speed) % 1020) + 1020) % 1020 + 140;
      const alpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(tick * 0.08 + mote.phase));
      ctx.fillStyle = `rgba(140, 245, 238, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDragPreview(preview: DragDropPreview, tick: number): void {
    const ctx = this.ctx;
    const minX = DEPLOY_ZONE_MIN_X / COORD_SCALE;
    const maxX = DEPLOY_ZONE_MAX_X / COORD_SCALE;
    const minY = DEPLOY_ZONE_MIN_Y / COORD_SCALE;
    const maxY = DEPLOY_ZONE_MAX_Y / COORD_SCALE;
    const clampedX = Math.max(DEPLOY_ZONE_MIN_X, Math.min(DEPLOY_ZONE_MAX_X, preview.logicalX));
    const clampedY = Math.max(DEPLOY_ZONE_MIN_Y, Math.min(DEPLOY_ZONE_MAX_Y, preview.logicalY));
    const cx = clampedX / COORD_SCALE;
    const cy = clampedY / COORD_SCALE;
    const auraRadius = (PREVIEW_RADIUS_MAP[preview.unitId] ?? 600) / COORD_SCALE;

    ctx.save();
    // 合法空投区域边界框
    ctx.fillStyle = 'rgba(98, 230, 216, 0.06)';
    ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.42)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);

    // 兵种作用半径预览圈
    ctx.fillStyle = 'rgba(98, 230, 216, 0.14)';
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, auraRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 中心落点靶心
    ctx.setLineDash([]);
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 24 + Math.sin(tick * 0.25) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `bold 15px ${PIXEL_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.gold;
    ctx.fillText('松手精准空投', cx, cy - 34);
    ctx.restore();
  }

  private drawDomeWeakpoint(wp: DomeWeakpointView, tick: number): void {
    const ctx = this.ctx;
    const cx = wp.pos.x / COORD_SCALE;
    const cy = wp.pos.y / COORD_SCALE;
    const pulse = 1 + Math.sin(tick * 0.24) * 0.14;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 56);
    glow.addColorStop(0, 'rgba(255, 209, 102, 0.92)');
    glow.addColorStop(0.55, 'rgba(255, 46, 85, 0.45)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    // 裂隙十字靶心
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = C.gold;
    ctx.beginPath();
    ctx.moveTo(-36, 0);
    ctx.lineTo(36, 0);
    ctx.moveTo(0, -36);
    ctx.lineTo(0, 36);
    ctx.stroke();

    ctx.font = `bold 13px ${PIXEL_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.bgDeep;
    ctx.fillText('点击震碎', 1, 44);
    ctx.fillStyle = C.gold;
    ctx.fillText('点击震碎', 0, 43);
    ctx.restore();
  }

  private drawParadoxRooms(rooms: readonly ParadoxRoomState[], tick: number): void {
    const ctx = this.ctx;
    ctx.save();
    for (const room of rooms) {
      const style = PARADOX_ROOM_STYLES[room.rule];
      const yTop = room.yMin / COORD_SCALE;
      const yBottom = room.yMax / COORD_SCALE;
      const h = Math.max(0, yBottom - yTop);

      ctx.fillStyle = room.dividerErased ? 'rgba(98, 230, 216, 0.06)' : style.fill;
      ctx.fillRect(16, yTop, STAGE_WIDTH - 32, h);

      // 隔断线
      if (room.roomIndex > 0) {
        ctx.strokeStyle = room.dividerErased ? 'rgba(20, 14, 34, 0.92)' : style.stroke;
        ctx.lineWidth = room.dividerErased ? 10 : 4;
        ctx.setLineDash(room.dividerErased ? [22, 18] : [14, 10]);
        ctx.lineDashOffset = room.dividerErased ? 0 : -tick * 0.5;
        ctx.beginPath();
        ctx.moveTo(18, yTop);
        ctx.lineTo(STAGE_WIDTH - 18, yTop);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 左侧清晰规则徽章
      ctx.fillStyle = 'rgba(11, 10, 24, 0.85)';
      ctx.fillRect(24, yTop + 10, 148, 28);
      ctx.strokeStyle = room.dividerErased ? C.cyan : style.stroke;
      ctx.lineWidth = 2;
      ctx.strokeRect(24, yTop + 10, 148, 28);
      ctx.font = `bold 15px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = room.dividerErased ? C.cyan : style.stroke;
      ctx.fillText(room.dividerErased ? '墨水抹除·对冲' : style.label, 34, yTop + 24);
    }
    ctx.restore();
  }

  private drawPowerPylons(
    pylons: readonly PowerPylonState[],
    entities: readonly EntityRenderItem[],
    tick: number,
  ): void {
    const boss = entities.find((e) => e.unitId === 'BOSS_ABSOLUTE_NUM');
    if (!boss) return;
    const bx = boss.pos.x / COORD_SCALE;
    const by = boss.pos.y / COORD_SCALE;
    const ctx = this.ctx;

    ctx.save();
    for (const pylon of pylons) {
      if (!pylon.revealed || pylon.destroyed || pylon.slot !== 'BATTLEFIELD_REAR') continue;
      const entity = entities.find((e) => e.entityId === pylon.pylonEntityId);
      if (!entity) continue;
      const px = entity.pos.x / COORD_SCALE;
      const py = entity.pos.y / COORD_SCALE;

      ctx.strokeStyle = `rgba(255, 209, 102, ${(0.55 + Math.sin(tick * 0.25) * 0.2).toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 8]);
      ctx.lineDashOffset = -tick * 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 32 + Math.sin(tick * 0.2) * 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = `bold 13px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.gold;
      ctx.fillText(`供能桩 ${pylon.hp}`, px, py - 40);
    }
    ctx.restore();
  }

  private drawRedactionSlash(slashTicks: number): void {
    const ctx = this.ctx;
    const progress = 1 - Math.max(0, Math.min(1, slashTicks / 24));
    const endX = STAGE_WIDTH * Math.min(1, progress * 1.9);
    const endY = 260 + (endX / STAGE_WIDTH) * 760;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 32, 68, 0.92)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(20, 260);
    ctx.lineTo(Math.max(40, endX), endY);
    ctx.stroke();
    ctx.strokeStyle = '#14040a';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(20, 260);
    ctx.lineTo(Math.max(40, endX), endY);
    ctx.stroke();
    ctx.restore();
  }

  private drawGlassAltarBase(
    side: 'PLAYER' | 'ENEMY',
    snapshot: RenderSnapshot,
    visualTick = snapshot.tick,
  ): void {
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
    const floatY = Math.sin(visualTick * 0.1 + (isPlayer ? 0 : Math.PI)) * 5;

    ctx.save();
    ctx.translate(cx, cy);

    const shadow = ctx.createRadialGradient(0, 28, 10, 0, 28, 96);
    shadow.addColorStop(0, 'rgba(6, 4, 14, 0.7)');
    shadow.addColorStop(1, 'rgba(6, 4, 14, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(0, 28, 96, 30, 0, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.font = `bold 16px ${PIXEL_FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(style.label, cx, cy - r + 20);
    ctx.restore();
  }

  private drawEntity(entity: EntityRenderItem, tick: number): void {
    const ctx = this.ctx;
    const cx = entity.pos.x / COORD_SCALE;
    const cy = entity.pos.y / COORD_SCALE;
    const isBoss = entity.unitId.startsWith('BOSS_');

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

      if (entity.isUncoordinated) {
        ctx.strokeStyle = tick % 8 < 4 ? C.purple : C.cyan;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 6]);
        ctx.strokeRect(cx - 94, cy - 94, 188, 188);
        ctx.setLineDash([]);
      }
      this.drawStatusStickers(entity, cx, cy - 102, tick);
      ctx.restore();
      return;
    }

    const drawScale =
      entity.unitId === 'D01' ? 1.48 : entity.unitId === 'D01_MINION' ? 0.88 : 1.18;
    const isElite = entity.stackCount > 1 || entity.unitId === 'D01';
    const isReviving = entity.lifecycle === 'REVIVING';
    const skillFlashTicks = entity.skillFlashTicks ?? 0;

    // 双层高对比度透视阵营底圈（填充盘 + 深色描边 + 粗外环 + 身体背光环），扎堆混战一眼分敌我
    ctx.save();
    ctx.translate(cx, cy + 24 * drawScale);
    ctx.scale(1, 0.38);
    ctx.fillStyle = isPlayer ? 'rgba(98, 230, 216, 0.26)' : 'rgba(255, 46, 85, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, 25 * drawScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#090612';
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.arc(0, 0, 25 * drawScale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isPlayer ? C.cyan : C.crimson;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, 25 * drawScale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = isPlayer ? 'rgba(255, 209, 102, 0.62)' : 'rgba(176, 120, 255, 0.64)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 17 * drawScale, 0, Math.PI * 2);
    ctx.stroke();

    // 精英旋转四角星标
    if (isElite) {
      ctx.save();
      ctx.rotate(tick * 0.06 * (isPlayer ? 1 : -1));
      ctx.strokeStyle = isPlayer ? C.gold : '#c978ff';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        const rIn = 23 * drawScale;
        const rOut = 32 * drawScale;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
        ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        ctx.stroke();
      }
      ctx.restore();
    }

    // REVIVING 旋转符文环
    if (isReviving) {
      ctx.save();
      ctx.rotate(-tick * 0.14);
      ctx.strokeStyle = C.purple;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 29 * drawScale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // skillFlashTicks 技能释放金色扩散环
    if (skillFlashTicks > 0) {
      const expand = 22 + (1 - Math.min(1, skillFlashTicks / 10)) * 28;
      ctx.strokeStyle = `rgba(255, 209, 102, ${Math.min(0.95, skillFlashTicks * 0.12).toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, expand * drawScale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 角色背后极淡阵营轮廓光圈，进一步提升扎堆辨识度
    ctx.save();
    ctx.strokeStyle = isPlayer ? 'rgba(98, 230, 216, 0.42)' : 'rgba(255, 46, 85, 0.48)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 2 * drawScale, 25 * drawScale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawCharacterArt(ctx, entity.unitId, cx, cy, {
      scale: drawScale,
      tick,
      isMoving: entity.isMoving === true,
      isHit,
      isReviving,
      isAttacking,
      flipX: entity.facingDir === -1,
      alpha: isReviving ? 0.65 : 1,
    });

    if (entity.isSoulAnchored) {
      ctx.fillStyle = C.purple;
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + 26, cy - 28, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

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

    const barW = 54;
    const barH = 7;
    const ratio = entity.maxHp > 0 ? Math.max(0, Math.min(1, entity.hp / entity.maxHp)) : 0;
    const barY = cy - 42 * drawScale;
    ctx.fillStyle = 'rgba(7, 6, 15, 0.92)';
    ctx.fillRect(cx - barW / 2 - 2, barY - 2, barW + 4, barH + 4);
    ctx.strokeStyle = isPlayer ? 'rgba(98, 230, 216, 0.85)' : 'rgba(255, 46, 85, 0.88)';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(cx - barW / 2 - 2, barY - 2, barW + 4, barH + 4);
    ctx.fillStyle = isPlayer ? C.cyan : C.crimson;
    ctx.fillRect(cx - barW / 2, barY, Math.round(barW * ratio), barH);
    // 血条左侧阵营菱形标识（青=我方 / 红=敌方）
    const mx = cx - barW / 2 - 9;
    const my = barY + barH / 2;
    ctx.fillStyle = isPlayer ? C.cyan : C.crimson;
    ctx.strokeStyle = '#090612';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mx, my - 5);
    ctx.lineTo(mx + 5, my);
    ctx.lineTo(mx, my + 5);
    ctx.lineTo(mx - 5, my);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    this.drawStatusStickers(entity, cx, barY - 22, tick);

    ctx.restore();
  }

  private drawStatusStickers(entity: EntityRenderItem, cx: number, topY: number, tick: number): void {
    const ctx = this.ctx;
    if (entity.isAdBlinded) {
      const w = 132;
      const h = 24;
      ctx.save();
      ctx.fillStyle = '#fff5f7';
      ctx.fillRect(cx - w / 2, topY - h / 2, w, h);
      ctx.strokeStyle = C.crimson;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - w / 2, topY - h / 2, w, h);
      ctx.font = `bold 12px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8f1630';
      ctx.fillText('广告加载中 99%', cx, topY + 1);
      ctx.restore();
    }
    if (entity.isStunned) {
      ctx.save();
      ctx.translate(cx, topY - (entity.isAdBlinded ? 24 : 0));
      for (let i = 0; i < 3; i += 1) {
        const a = tick * 0.24 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = C.gold;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 20, Math.sin(a) * 6, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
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

    // 限制普通伤害数字最多 4 条，整体上限 10 条，告别糊成一团
    const allSorted = Array.from(buckets.values()).sort(
      (a, b) => b.priority - a.priority || b.tick - a.tick,
    );
    const filtered: MergedItem[] = [];
    let hitCount = 0;
    for (const item of allSorted) {
      if (item.type === 'HIT_FLASH') {
        if (hitCount >= 4) continue;
        hitCount += 1;
      }
      filtered.push(item);
      if (filtered.length >= 10) break;
    }

    const placed: { x: number; y: number }[] = [];
    const ctx = this.ctx;

    for (const item of filtered) {
      const age = currentTick - item.tick;
      const duration = Math.max(1, item.durationTicks);
      const progress = Math.max(0, Math.min(1, age / duration));
      const alpha = Math.max(0, Math.min(1, 1 - progress * 0.85));
      let ty = item.cy - age * 1.1;

      for (let attempt = 0; attempt < 6; attempt += 1) {
        const collides = placed.some(
          (pos) => Math.abs(pos.x - item.cx) < 120 && Math.abs(pos.y - ty) < 22,
        );
        if (!collides) break;
        ty -= 24;
      }
      placed.push({ x: item.cx, y: ty });

      const label = item.count > 1 ? `${item.text} ×${item.count}` : item.text;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font =
        item.type === 'HIT_FLASH'
          ? `bold 14px ${PIXEL_FONT_FAMILY}`
          : item.type === 'ENERGY_REFUND' ||
              item.type === 'COSMIC_PENALTY' ||
              item.type === 'REDLINE_WARNING' ||
              item.type === 'BASE_PULSE'
            ? `bold 21px ${PIXEL_FONT_FAMILY}`
            : `bold 17px ${PIXEL_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.bgDeep;
      ctx.fillText(label, item.cx + 1.5, ty + 1.5);
      ctx.fillStyle =
        item.type === 'ANCHOR_CHAIN' || item.type === 'BASE_PULSE' || item.type === 'ENERGY_REFUND'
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

    if (cue.type === 'GLASS_SHATTER') {
      const alpha = Math.max(0, 1 - progress);
      ctx.save();
      ctx.globalAlpha = alpha;
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI * 2) / 8 + 0.3;
        const dist = 16 + progress * (95 + (i % 3) * 28);
        const sx = cx + Math.cos(a) * dist;
        const sy = cy + Math.sin(a) * dist + progress * progress * 55;
        ctx.fillStyle = i % 2 === 0 ? '#d8ffff' : C.gold;
        ctx.strokeStyle = '#090612';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 10);
        ctx.lineTo(sx + 8, sy + 6);
        ctx.lineTo(sx - 7, sy + 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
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
