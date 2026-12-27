/**
 * 巨型 Boss 三形态（P1 / P2 / P3）2D 粗描边怪谈精绘引擎。
 * 含：战场本体三形态进化、幕间穹顶暗影剪影 + 发光双瞳、破屏 Cut-in 高清特写。
 * 零原生随机 / 时间依赖。
 */

import { drawPhase2BossArt, drawPhase2BossDomeSilhouette } from './Phase2BossArt';

const INK = '#090612';

export interface BossDrawOptions {
  readonly phaseIndex?: 1 | 2 | 3;
  readonly scale?: number;
  readonly tick?: number;
  readonly isHit?: boolean;
  readonly alpha?: number;
}

function setupStroke(ctx: CanvasRenderingContext2D, width = 3.8): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawScissorBlade(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  fill: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(length, 0);
  ctx.lineTo(0, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 指环握柄
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(-8, 0, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// BOSS_LANDLADY（记仇老板娘 · 废案裁缝）三形态
// ---------------------------------------------------------------------------

function drawLandlady(ctx: CanvasRenderingContext2D, phaseIndex: 1 | 2 | 3, t: number): void {
  const sway = Math.sin(t * 0.08) * 3;

  // P3 觉醒丝线轮盘 + 故障红丝光翼
  if (phaseIndex >= 3) {
    ctx.save();
    ctx.rotate(t * 0.04);
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -10, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([12, 8]);
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.9)';
    ctx.beginPath();
    ctx.arc(0, -10, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 三对故障红丝光翼
    for (let side of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        ctx.save();
        ctx.strokeStyle = i % 2 === 0 ? '#ff2e55' : '#62e6d8';
        ctx.lineWidth = 5 - i;
        ctx.beginPath();
        ctx.moveTo(side * 12, -16 + i * 8);
        ctx.quadraticCurveTo(
          side * (56 + i * 10),
          -52 + i * 24 + sway,
          side * (78 + i * 8),
          -18 + i * 28,
        );
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // P2/P3 背后展开巨型绯红双剪
  if (phaseIndex >= 2) {
    const open = 0.28 + Math.sin(t * 0.14) * 0.1;
    drawScissorBlade(ctx, -18, -14, -Math.PI + open, 68, '#ff3864');
    drawScissorBlade(ctx, 18, -14, -open, 68, '#ff3864');
    // 环绕血色丝线
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-48, -32 + sway);
    ctx.bezierCurveTo(-18, 12, 22, -48, 52, 8 - sway);
    ctx.stroke();
  }

  // 礼服长裙
  const dressGrad = ctx.createLinearGradient(0, -16, 0, 48);
  if (phaseIndex === 1) {
    dressGrad.addColorStop(0, '#3a2244');
    dressGrad.addColorStop(0.55, '#1d102b');
    dressGrad.addColorStop(1, '#0d0715');
  } else {
    dressGrad.addColorStop(0, '#961538');
    dressGrad.addColorStop(0.6, '#38091b');
    dressGrad.addColorStop(1, '#14050e');
  }
  ctx.fillStyle = dressGrad;
  setupStroke(ctx, 4);
  ctx.beginPath();
  ctx.moveTo(-18, -16);
  ctx.lineTo(18, -16);
  ctx.quadraticCurveTo(36, 18, 42, 46);
  ctx.lineTo(-42, 46);
  ctx.quadraticCurveTo(-36, 18, -18, -16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 金边裁缝腰带
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-20, -4, 40, 6);
  setupStroke(ctx, 2.2);
  ctx.strokeRect(-20, -4, 40, 6);

  // P1 悬浮记仇账本 & 单把银剪
  if (phaseIndex === 1) {
    drawScissorBlade(ctx, 22, 0, 0.2 + Math.sin(t * 0.1) * 0.12, 40, '#d8e9ff');
    ctx.save();
    ctx.translate(-36, -6 + sway);
    ctx.rotate(-0.2);
    ctx.fillStyle = '#5a1e2e';
    setupStroke(ctx, 2.8);
    ctx.fillRect(-10, -13, 20, 26);
    ctx.strokeRect(-10, -13, 20, 26);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(-6, -8, 12, 3);
    ctx.fillRect(-6, -1, 10, 2);
    ctx.restore();
  }

  // 头部 + 暗金发髻
  ctx.fillStyle = '#1f1024';
  setupStroke(ctx, 3.8);
  ctx.beginPath();
  ctx.arc(0, -34, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 金钗
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-28, -42);
  ctx.lineTo(28, -32);
  ctx.stroke();

  // 苍白精致面容
  const faceGrad = ctx.createRadialGradient(-4, -34, 3, 0, -30, 18);
  faceGrad.addColorStop(0, '#fff2eb');
  faceGrad.addColorStop(1, '#d6bcc0');
  ctx.fillStyle = faceGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.ellipse(0, -29, 15, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 冷酷发光双瞳
  const eyeColor = phaseIndex === 1 ? '#ffd166' : '#ff2e55';
  drawGlow(ctx, -6, -30, 9, `${eyeColor}88`);
  drawGlow(ctx, 6, -30, 9, `${eyeColor}88`);
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.moveTo(-10, -30);
  ctx.lineTo(-2, -28);
  ctx.lineTo(-9, -26);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(10, -30);
  ctx.lineTo(2, -28);
  ctx.lineTo(9, -26);
  ctx.closePath();
  ctx.fill();

  // 绯红冷笑
  ctx.strokeStyle = '#8f1630';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-6, -21);
  ctx.quadraticCurveTo(0, -17, 7, -22);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// BOSS_HIVE（废案母巢 · 同步化身）三形态
// ---------------------------------------------------------------------------

function drawHive(ctx: CanvasRenderingContext2D, phaseIndex: 1 | 2 | 3, t: number): void {
  const pulse = 1 + Math.sin(t * 0.12) * 0.035;

  // P3 金红叙事故障光翼 + 零号铭文光环
  if (phaseIndex >= 3) {
    ctx.save();
    for (let side of [-1, 1]) {
      const wingGrad = ctx.createLinearGradient(0, -20, side * 86, 10);
      wingGrad.addColorStop(0, 'rgba(255, 209, 102, 0.92)');
      wingGrad.addColorStop(0.5, 'rgba(255, 46, 85, 0.78)');
      wingGrad.addColorStop(1, 'rgba(109, 75, 214, 0)');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(side * 16, -8);
      ctx.lineTo(side * 88, -42 + Math.sin(t * 0.15) * 6);
      ctx.lineTo(side * 72, 22);
      ctx.lineTo(side * 18, 22);
      ctx.closePath();
      ctx.fill();
    }
    ctx.translate(0, -56);
    ctx.scale(1, 0.35);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // P2/P3 动态机械触须
  if (phaseIndex >= 2) {
    for (let i = 0; i < 6; i += 1) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const wave = Math.sin(t * 0.14 + i * 1.1) * 14;
      ctx.strokeStyle = i % 2 === 0 ? '#a78bfa' : '#ff2e55';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side * 24, -4 + idx * 14);
      ctx.quadraticCurveTo(
        side * (56 + idx * 6),
        -12 + idx * 16 + wave,
        side * (72 - idx * 4),
        18 + idx * 12 + wave * 0.6,
      );
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.scale(pulse, pulse);

  // 主体暗紫生物茧壳
  const shellGrad = ctx.createRadialGradient(-10, -18, 8, 0, 0, 56);
  shellGrad.addColorStop(0, phaseIndex === 1 ? '#5e3c99' : '#962957');
  shellGrad.addColorStop(0.6, '#261442');
  shellGrad.addColorStop(1, '#0d061a');
  ctx.fillStyle = shellGrad;
  setupStroke(ctx, 4.4);
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(38, -42, 46, 8, 28, 36);
  ctx.quadraticCurveTo(0, 48, -28, 36);
  ctx.bezierCurveTo(-46, 8, -38, -42, 0, -48);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (phaseIndex === 1) {
    // P1 封闭六边形护盾纹路
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3 + t * 0.02;
      const x = Math.cos(a) * 24;
      const y = Math.sin(a) * 24 - 4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    drawGlow(ctx, 0, -4, 18, 'rgba(98, 230, 216, 0.5)');
  } else {
    // P2/P3 裂壳外露巨型发光复眼
    const lookX = Math.sin(t * 0.08) * 6;
    ctx.fillStyle = '#090311';
    setupStroke(ctx, 3.2);
    ctx.beginPath();
    ctx.ellipse(0, -4, 28, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const irisColor = phaseIndex === 3 ? '#ffd166' : '#ff2e55';
    drawGlow(ctx, lookX, -4, 22, `${irisColor}99`);
    ctx.fillStyle = irisColor;
    ctx.beginPath();
    ctx.ellipse(lookX, -4, 13, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(lookX, -4, 4.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lookX - 4, -8, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * 在战场绘制 Boss 三形态精绘本体。
 */
export function drawBossArt(
  ctx: CanvasRenderingContext2D,
  bossId: string,
  cx: number,
  cy: number,
  options: BossDrawOptions = {},
): void {
  const phaseIndex: 1 | 2 | 3 = options.phaseIndex ?? 1;
  const scale = options.scale ?? 1;
  const tick = options.tick ?? 0;

  const isHit = options.isHit === true;
  const hitJitterX = isHit ? (tick % 2 === 0 ? -3 : 3) : 0;

  ctx.save();
  ctx.translate(cx + hitJitterX, cy + Math.sin(tick * 0.09) * 5);
  if (options.alpha !== undefined) ctx.globalAlpha = options.alpha;
  ctx.scale(scale, scale);

  if (!drawPhase2BossArt(ctx, bossId, phaseIndex, tick)) {
    if (bossId === 'BOSS_LANDLADY') {
      drawLandlady(ctx, phaseIndex, tick);
    } else {
      drawHive(ctx, phaseIndex, tick);
    }
  }

  if (isHit) {
    // 无 ctx.filter 轻量受击闪光：叠加金白脉冲避免 GPU 管线停顿
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42;
    const hitGlow = ctx.createRadialGradient(0, -10, 6, 0, -10, 96);
    hitGlow.addColorStop(0, 'rgba(255, 250, 224, 0.95)');
    hitGlow.addColorStop(0.45, 'rgba(255, 209, 102, 0.52)');
    hitGlow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = hitGlow;
    ctx.beginPath();
    ctx.arc(0, -10, 96, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * 在温室玻璃穹顶后方绘制幕间撤退 Boss 的巨型暗影剪影与发光双瞳。
 */
export function drawBossDomeSilhouette(
  ctx: CanvasRenderingContext2D,
  bossId: string,
  cx: number,
  cy: number,
  phaseIndex: 1 | 2 | 3,
  tick: number,
): void {
  const pulse = 0.78 + Math.sin(tick * 0.09) * 0.1;
  ctx.save();
  ctx.translate(cx, cy);

  // Phase 2 新增 6 个 Boss 的暗影剪影挂载接口
  if (drawPhase2BossDomeSilhouette(ctx, bossId, phaseIndex, tick)) {
    ctx.restore();
    return;
  }

  // 背景逆光光晕衬托剪影轮廓
  const auraColor =
    bossId === 'BOSS_LANDLADY'
      ? phaseIndex >= 2
        ? 'rgba(255, 46, 85, 0.36)'
        : 'rgba(255, 209, 102, 0.30)'
      : phaseIndex >= 2
        ? 'rgba(255, 209, 102, 0.32)'
        : 'rgba(98, 230, 216, 0.30)';
  drawGlow(ctx, 0, -10, 250, auraColor);

  ctx.globalAlpha = pulse;

  if (bossId === 'BOSS_LANDLADY') {
    const rimColor =
      phaseIndex >= 2 ? 'rgba(255, 46, 85, 0.82)' : 'rgba(255, 209, 102, 0.78)';
    ctx.fillStyle = '#0a0518';
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 4.5;

    // 华丽立领/披风剪影
    ctx.beginPath();
    ctx.moveTo(-148, 148);
    ctx.lineTo(-108, -12);
    ctx.lineTo(-68, 22);
    ctx.lineTo(0, -10);
    ctx.lineTo(68, 22);
    ctx.lineTo(108, -12);
    ctx.lineTo(148, 148);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 头部剪影（顶端 cy - 120，位于 bossPanel 下方开阔区）
    ctx.beginPath();
    ctx.arc(0, -32, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 2.67× 放大发光双瞳（原 12×6 -> 32×16）
    ctx.globalAlpha = 1;
    const eyeGlowOuter = phaseIndex >= 2 ? 'rgba(255, 46, 85, 0.88)' : 'rgba(255, 209, 102, 0.82)';
    const eyeCore = phaseIndex >= 2 ? '#ff2e55' : '#ffd166';
    for (const side of [-1, 1]) {
      const ex = side * 44;
      const ey = -30;
      const tilt = side * -0.18;
      drawGlow(ctx, ex, ey, 82, eyeGlowOuter);
      drawGlow(ctx, ex, ey, 48, 'rgba(255, 240, 200, 0.85)');

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(tilt);
      ctx.fillStyle = eyeCore;
      ctx.beginPath();
      ctx.ellipse(0, 0, 32, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      // 锐利竖瞳裂隙
      ctx.fillStyle = '#090412';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      // 高亮十字星芒
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(14, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    const rimColor =
      phaseIndex >= 2 ? 'rgba(255, 209, 102, 0.80)' : 'rgba(98, 230, 216, 0.78)';
    ctx.fillStyle = '#0a0518';
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 4.5;

    // 两侧辐射触须剪影
    for (const side of [-1, 1]) {
      for (const offsetY of [-42, 4, 48]) {
        const sway = Math.sin(tick * 0.1 + offsetY * 0.08 + side) * 10;
        ctx.beginPath();
        ctx.moveTo(side * 120, offsetY);
        ctx.quadraticCurveTo(
          side * 195,
          offsetY - 26 + sway,
          side * 235,
          offsetY + 28 + sway,
        );
        ctx.stroke();
      }
    }

    // 巨型生物机械茧壳（顶端 cy - 108，严格低于 bossPanel）
    ctx.beginPath();
    ctx.ellipse(0, 6, 165, 114, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 巨型发光双瞳 + 额心副瞳
    ctx.globalAlpha = 1;
    const eyeGlowOuter = phaseIndex >= 2 ? 'rgba(255, 209, 102, 0.85)' : 'rgba(255, 46, 85, 0.88)';
    const eyeCore = phaseIndex >= 2 ? '#ffd166' : '#62e6d8';

    // 左右主复眼
    for (const side of [-1, 1]) {
      const ex = side * 56;
      const ey = -8;
      drawGlow(ctx, ex, ey, 88, eyeGlowOuter);
      drawGlow(ctx, ex, ey, 50, 'rgba(255, 255, 255, 0.72)');

      ctx.fillStyle = eyeCore;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 42, 22, side * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff2e55';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#090412';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 9, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ex - 16, ey);
      ctx.lineTo(ex + 16, ey);
      ctx.moveTo(ex, ey - 12);
      ctx.lineTo(ex, ey + 12);
      ctx.stroke();
    }

    // 额心副瞳
    drawGlow(ctx, 0, -40, 62, 'rgba(255, 46, 85, 0.76)');
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.ellipse(0, -40, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090412';
    ctx.beginPath();
    ctx.ellipse(0, -40, 6, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * 为破屏 Cut-in 横幅左侧绘制 2× 高清 Boss 局部特写。
 */
export function drawBossCutinPortrait(
  canvas: HTMLCanvasElement,
  bossId: string,
  phaseIndex: 1 | 2 | 3,
  tick: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createRadialGradient(w * 0.45, h * 0.45, 6, w * 0.5, h * 0.5, w * 0.8);
  bg.addColorStop(0, phaseIndex === 3 ? '#591632' : '#2a1640');
  bg.addColorStop(1, '#090612');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawBossArt(ctx, bossId, w * 0.5, h * 0.62, {
    phaseIndex,
    scale: (Math.min(w, h) / 100) * 1.15,
    tick,
  });
}
