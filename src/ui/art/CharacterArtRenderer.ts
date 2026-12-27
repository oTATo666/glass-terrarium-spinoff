/**
 * 精致 2D 粗描边暗黑怪谈角色精绘引擎（Phase 1 全 12 兵种）。
 * 全程 Canvas 2D 矢量分层 + 粗深色外描边 + 多层光影渐变 + 确定性 tick 动态部件。
 * 零 DOM 外部资源依赖、零原生随机/时间。
 */

import {
  SPRITE_CANVAS_SIZE,
  getCachedCharacterSprite,
  getCachedPortraitCanvas,
} from './CharacterSpriteCache';
import { drawPhase2CharacterArt } from './Phase2CharacterArt';

const INK = '#090612';

export interface CharacterDrawOptions {
  readonly scale?: number;
  readonly tick?: number;
  readonly isMoving?: boolean;
  readonly isHit?: boolean;
  readonly isReviving?: boolean;
  readonly isAttacking?: boolean;
  readonly flipX?: boolean;
  readonly alpha?: number;
}

function setupStroke(ctx: CanvasRenderingContext2D, width = 3.2): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawGroundShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, y = 24): void {
  ctx.save();
  const g = ctx.createRadialGradient(0, y, 2, 0, y, rx);
  g.addColorStop(0, 'rgba(6, 4, 14, 0.62)');
  g.addColorStop(1, 'rgba(6, 4, 14, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGlowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  g.addColorStop(0, color);
  g.addColorStop(0.5, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------------------
// 12 个 Phase 1 兵种独立 2D 精绘
// ---------------------------------------------------------------------------

function drawA01TrafficHunter(ctx: CanvasRenderingContext2D, t: number): void {
  const pulse = Math.floor(t / 12) % 3;
  const activeLight = pulse === 0 ? '#ff2e55' : pulse === 1 ? '#ffd166' : '#45f0a2';

  // 飘动暗青风衣下摆
  const capeSway = Math.sin(t * 0.16) * 3;
  const cloakGrad = ctx.createLinearGradient(0, -10, 0, 26);
  cloakGrad.addColorStop(0, '#2a3454');
  cloakGrad.addColorStop(1, '#121528');
  ctx.fillStyle = cloakGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.moveTo(-14, -4);
  ctx.quadraticCurveTo(-20 + capeSway, 14, -17 + capeSway, 24);
  ctx.lineTo(15 - capeSway * 0.5, 24);
  ctx.quadraticCurveTo(18, 12, 13, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 狙击红绿灯法杖
  ctx.save();
  ctx.translate(15, 2);
  ctx.rotate(-0.18 + Math.sin(t * 0.1) * 0.04);
  ctx.fillStyle = '#3b425c';
  roundRectPath(ctx, -3, -26, 6, 46, 3);
  ctx.fill();
  ctx.stroke();
  // 三色灯箱头
  ctx.fillStyle = '#1b1d2e';
  roundRectPath(ctx, -7, -34, 14, 24, 4);
  ctx.fill();
  ctx.stroke();
  const colors = ['#ff2e55', '#ffd166', '#45f0a2'];
  for (let i = 0; i < 3; i += 1) {
    const ly = -29 + i * 7;
    ctx.fillStyle = i === pulse ? colors[i] : '#2c293a';
    ctx.beginPath();
    ctx.arc(0, ly, 2.7, 0, Math.PI * 2);
    ctx.fill();
    if (i === pulse) {
      drawGlowDot(ctx, 0, ly, 3.4, colors[i]);
    }
  }
  ctx.restore();

  // 兜帽头部与暗红目镜
  const hoodGrad = ctx.createRadialGradient(-3, -18, 2, 0, -14, 16);
  hoodGrad.addColorStop(0, '#3e4c73');
  hoodGrad.addColorStop(1, '#15192e');
  ctx.fillStyle = hoodGrad;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.quadraticCurveTo(17, -23, 14, -6);
  ctx.lineTo(-14, -6);
  ctx.quadraticCurveTo(-17, -23, 0, -30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 脸部阴影
  ctx.fillStyle = '#070511';
  ctx.beginPath();
  ctx.ellipse(1, -13, 8.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 瞄准十字星双瞳
  ctx.fillStyle = activeLight;
  ctx.beginPath();
  ctx.arc(-2.5, -13.5, 2.2, 0, Math.PI * 2);
  ctx.arc(4.5, -13.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // 胸口警示斜带
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(10, 12);
  ctx.lineTo(7, 16);
  ctx.lineTo(-12, 4);
  ctx.closePath();
  ctx.fill();
  setupStroke(ctx, 2);
  ctx.stroke();
}

function drawA02MirrorWalker(ctx: CanvasRenderingContext2D, t: number): void {
  const hover = Math.sin(t * 0.12) * 2.5;
  ctx.save();
  ctx.translate(0, hover);

  // 背后环绕棱镜护盾
  for (let i = 0; i < 3; i += 1) {
    const a = t * 0.08 + (i * Math.PI * 2) / 3;
    const px = Math.cos(a) * 21;
    const py = Math.sin(a) * 8 - 2;
    ctx.fillStyle = i % 2 === 0 ? '#9cf6ff' : '#d2b8ff';
    setupStroke(ctx, 2.4);
    ctx.beginPath();
    ctx.moveTo(px, py - 7);
    ctx.lineTo(px + 5, py);
    ctx.lineTo(px, py + 7);
    ctx.lineTo(px - 5, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 主体菱形银镜装甲
  const bodyGrad = ctx.createLinearGradient(-16, -28, 16, 20);
  bodyGrad.addColorStop(0, '#eefaff');
  bodyGrad.addColorStop(0.32, '#7ce6f0');
  bodyGrad.addColorStop(0.68, '#41699e');
  bodyGrad.addColorStop(1, '#1d274d');
  ctx.fillStyle = bodyGrad;
  setupStroke(ctx, 3.4);
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(18, -8);
  ctx.lineTo(12, 20);
  ctx.lineTo(0, 25);
  ctx.lineTo(-12, 20);
  ctx.lineTo(-18, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 斜向高光扫影
  ctx.save();
  ctx.clip();
  const shineX = ((t * 2.4) % 52) - 26;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(shineX - 8, -32);
  ctx.lineTo(shineX + 2, -32);
  ctx.lineTo(shineX - 10, 28);
  ctx.lineTo(shineX - 20, 28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 内部倒影核心眼
  ctx.fillStyle = '#121833';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(9, -5);
  ctx.lineTo(0, 4);
  ctx.lineTo(-9, -5);
  ctx.closePath();
  ctx.fill();
  setupStroke(ctx, 2);
  ctx.stroke();

  ctx.fillStyle = '#62e6d8';
  ctx.beginPath();
  ctx.ellipse(0, -5, 3, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawA05DimensionGuard(ctx: CanvasRenderingContext2D, t: number): void {
  // 脚下旋转六边形青色领域光环
  ctx.save();
  ctx.translate(0, 18);
  ctx.scale(1, 0.42);
  ctx.rotate(t * 0.06);
  ctx.strokeStyle = 'rgba(98, 230, 216, 0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * 30;
    const y = Math.sin(a) * 30;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // 挺括制服大衣
  const coatGrad = ctx.createLinearGradient(-15, -10, 15, 24);
  coatGrad.addColorStop(0, '#273059');
  coatGrad.addColorStop(0.5, '#191f3d');
  coatGrad.addColorStop(1, '#0e1126');
  ctx.fillStyle = coatGrad;
  setupStroke(ctx, 3.4);
  roundRectPath(ctx, -16, -6, 32, 30, 7);
  ctx.fill();
  ctx.stroke();

  // 金色肩章与领带
  ctx.fillStyle = '#ffd166';
  roundRectPath(ctx, -19, -8, 10, 6, 3);
  ctx.fill();
  ctx.stroke();
  roundRectPath(ctx, 9, -8, 10, 6, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#62e6d8';
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(4, 12);
  ctx.lineTo(0, 18);
  ctx.lineTo(-4, 12);
  ctx.closePath();
  ctx.fill();
  setupStroke(ctx, 1.8);
  ctx.stroke();

  // 发光青色警棍
  ctx.save();
  ctx.translate(18, 4);
  ctx.rotate(0.45 + Math.sin(t * 0.14) * 0.08);
  ctx.fillStyle = '#2c344f';
  setupStroke(ctx, 2.8);
  roundRectPath(ctx, -3.5, -24, 7, 30, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#62e6d8';
  roundRectPath(ctx, -2.5, -22, 5, 16, 2);
  ctx.fill();
  drawGlowDot(ctx, 0, -15, 5, 'rgba(98, 230, 216, 0.7)');
  ctx.restore();

  // 头部与保安帽
  const faceGrad = ctx.createRadialGradient(-2, -18, 2, 0, -16, 13);
  faceGrad.addColorStop(0, '#f4d9c6');
  faceGrad.addColorStop(1, '#c7a08d');
  ctx.fillStyle = faceGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.arc(0, -16, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 大盖帽
  ctx.fillStyle = '#1f2852';
  ctx.beginPath();
  ctx.moveTo(-14, -22);
  ctx.lineTo(14, -22);
  ctx.lineTo(11, -31);
  ctx.lineTo(-11, -31);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 帽檐
  ctx.fillStyle = '#0d1022';
  ctx.beginPath();
  ctx.ellipse(0, -21, 14, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 帽徽
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -26.5, 3, 0, Math.PI * 2);
  ctx.fill();

  // 反光墨镜
  ctx.fillStyle = '#0b132b';
  roundRectPath(ctx, -10, -19, 9, 6.5, 2);
  ctx.fill();
  roundRectPath(ctx, 1, -19, 9, 6.5, 2);
  ctx.fill();
  ctx.strokeStyle = '#62e6d8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-8, -14);
  ctx.lineTo(-4, -18);
  ctx.moveTo(3, -14);
  ctx.lineTo(7, -18);
  ctx.stroke();
}

function drawB01ReviveGrunt(ctx: CanvasRenderingContext2D, t: number, isReviving: boolean): void {
  if (isReviving) {
    ctx.save();
    ctx.translate(0, 14);
    ctx.scale(1, 0.45);
    ctx.rotate(t * 0.14);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 环绕金色灵魂微光
  for (let i = 0; i < 2; i += 1) {
    const a = t * 0.11 + i * Math.PI;
    drawGlowDot(ctx, Math.cos(a) * 19, -4 + Math.sin(a) * 12, 3.2, 'rgba(255, 209, 102, 0.85)');
  }

  // 裂纹金黑重甲躯干
  const armorGrad = ctx.createLinearGradient(-15, -8, 15, 22);
  armorGrad.addColorStop(0, '#463d5c');
  armorGrad.addColorStop(0.55, '#251e36');
  armorGrad.addColorStop(1, '#140f20');
  ctx.fillStyle = armorGrad;
  setupStroke(ctx, 3.4);
  roundRectPath(ctx, -15, -6, 30, 27, 6);
  ctx.fill();
  ctx.stroke();

  // 金色护肩
  ctx.fillStyle = '#e6b84c';
  ctx.beginPath();
  ctx.arc(-14, -2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(14, -2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 胸口发光复活符文（十字心核）
  drawGlowDot(ctx, 0, 7, 6, 'rgba(255, 209, 102, 0.72)');
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-2, 1, 4, 12);
  ctx.fillRect(-6, 5, 12, 4);

  // 裂纹头盔与发光缝隙
  ctx.fillStyle = armorGrad;
  ctx.beginPath();
  ctx.arc(0, -16, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#090612';
  roundRectPath(ctx, -8, -19, 16, 5, 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-5.5, -17.5, 4, 2);
  ctx.fillRect(1.5, -17.5, 4, 2);

  // 盔顶裂痕金光
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-4, -26);
  ctx.lineTo(-1, -21);
  ctx.lineTo(2, -24);
  ctx.stroke();
}

function drawB04TimeCat(ctx: CanvasRenderingContext2D, t: number): void {
  // 背后旋转时间齿轮光晕
  ctx.save();
  ctx.translate(0, -4);
  ctx.rotate(t * 0.05);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 23, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
    ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27);
    ctx.stroke();
  }
  ctx.restore();

  // 弯曲灵猫尾巴
  const tailSway = Math.sin(t * 0.14) * 5;
  ctx.strokeStyle = '#1b244f';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(10, 16);
  ctx.quadraticCurveTo(24 + tailSway, 10, 20 + tailSway, -6);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 暗蓝灵猫身体
  const catGrad = ctx.createRadialGradient(-4, -6, 3, 0, 4, 24);
  catGrad.addColorStop(0, '#4d65b8');
  catGrad.addColorStop(0.6, '#232e63');
  catGrad.addColorStop(1, '#101533');
  ctx.fillStyle = catGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.ellipse(0, 10, 13, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 猫耳 + 头部
  ctx.beginPath();
  ctx.moveTo(-12, -16);
  ctx.lineTo(-14, -30);
  ctx.lineTo(-3, -23);
  ctx.lineTo(3, -23);
  ctx.lineTo(14, -30);
  ctx.lineTo(12, -16);
  ctx.quadraticCurveTo(15, -3, 0, -2);
  ctx.quadraticCurveTo(-15, -3, -12, -16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 金色异色大猫眼
  drawGlowDot(ctx, -5, -13, 3.5, 'rgba(255, 209, 102, 0.5)');
  drawGlowDot(ctx, 5, -13, 3.5, 'rgba(98, 230, 216, 0.5)');
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.ellipse(-5, -13, 3.2, 4.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#62e6d8';
  ctx.beginPath();
  ctx.ellipse(5, -13, 3.2, 4.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillRect(-5.8, -15.5, 1.6, 5);
  ctx.fillRect(4.2, -15.5, 1.6, 5);

  // 漂浮金色怀表
  const watchY = 6 + Math.sin(t * 0.16) * 3;
  ctx.save();
  ctx.translate(-17, watchY);
  ctx.fillStyle = '#ffd166';
  setupStroke(ctx, 2.4);
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff5d1';
  ctx.beginPath();
  ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();
  const handA = -t * 0.22;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(handA) * 4, Math.sin(handA) * 4);
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(handA * 0.25) * 2.8, Math.sin(handA * 0.25) * 2.8);
  ctx.stroke();
  ctx.restore();
}

function drawC02WetGhost(ctx: CanvasRenderingContext2D, t: number): void {
  // 底部旋涡水带
  ctx.save();
  ctx.translate(0, 20);
  ctx.scale(1, 0.36);
  ctx.strokeStyle = 'rgba(98, 230, 216, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 23 + Math.sin(t * 0.14) * 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 湿透青幽斗篷
  const wave = Math.sin(t * 0.15) * 3;
  const gGrad = ctx.createLinearGradient(0, -26, 0, 24);
  gGrad.addColorStop(0, '#5ef2e6');
  gGrad.addColorStop(0.5, '#1b6d7c');
  gGrad.addColorStop(1, '#0e2d44');
  ctx.fillStyle = gGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.moveTo(0, -29);
  ctx.quadraticCurveTo(18, -18, 17, 16 + wave);
  ctx.quadraticCurveTo(10, 26, 4, 18);
  ctx.quadraticCurveTo(-2, 27, -8, 19);
  ctx.quadraticCurveTo(-15, 26, -17, 16 - wave);
  ctx.quadraticCurveTo(-18, -18, 0, -29);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 惨白泪眼面具
  ctx.fillStyle = '#e6faf8';
  setupStroke(ctx, 2.6);
  ctx.beginPath();
  ctx.ellipse(0, -10, 10, 11.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 空洞黑眼窝 + 幽青泪痕
  ctx.fillStyle = '#071421';
  ctx.beginPath();
  ctx.ellipse(-4, -12, 2.4, 3.4, -0.1, 0, Math.PI * 2);
  ctx.ellipse(4, -12, 2.4, 3.4, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#62e6d8';
  ctx.fillRect(-5, -9, 2, 7);
  ctx.fillRect(3, -9, 2, 7);

  // 上升荧光水泡
  const bubbleY = -4 - ((t * 0.9) % 24);
  ctx.fillStyle = 'rgba(140, 255, 245, 0.8)';
  ctx.beginPath();
  ctx.arc(16, bubbleY, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawC03SchrodingerGoose(ctx: CanvasRenderingContext2D, t: number): void {
  const flap = Math.sin(t * 0.25) * 6;
  const shift = Math.sin(t * 0.18) * 6;

  // 半透明青紫量子叠影（灵魂特色）
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.translate(shift + 5, -2);
  drawGooseBody(ctx, '#a78bfa', '#62e6d8', flap);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.translate(-shift - 5, 2);
  drawGooseBody(ctx, '#62e6d8', '#ff2e55', -flap);
  ctx.restore();

  // 实体魔性大白鹅
  drawGooseBody(ctx, '#f6f8ff', '#ff9e2c', flap);
}

function drawGooseBody(
  ctx: CanvasRenderingContext2D,
  bodyColor: string,
  beakColor: string,
  flap: number,
): void {
  ctx.fillStyle = bodyColor;
  setupStroke(ctx, 3);
  // 胖鹅躯干
  ctx.beginPath();
  ctx.ellipse(-2, 10, 15, 11, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 魔性 S 型鹅颈 + 头
  ctx.beginPath();
  ctx.moveTo(4, 4);
  ctx.bezierCurveTo(10, -8, -4, -15, 6, -25);
  ctx.quadraticCurveTo(16, -28, 15, -18);
  ctx.bezierCurveTo(7, -12, 18, -2, 11, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 张开的翅膀
  ctx.beginPath();
  ctx.moveTo(-4, 6);
  ctx.quadraticCurveTo(-18, -4 + flap, -15, 12 + flap * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 亮橙鹅喙
  ctx.fillStyle = beakColor;
  ctx.beginPath();
  ctx.moveTo(14, -22);
  ctx.lineTo(25, -19);
  ctx.lineTo(14, -15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 发光魔性眯眯眼
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(7, -23);
  ctx.lineTo(12, -21);
  ctx.stroke();
  ctx.fillStyle = '#62e6d8';
  ctx.beginPath();
  ctx.arc(10, -21.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawC04PossessSlime(ctx: CanvasRenderingContext2D, t: number): void {
  const squishX = 1 + Math.sin(t * 0.16) * 0.08;
  const squishY = 1 - Math.sin(t * 0.16) * 0.07;

  ctx.save();
  ctx.translate(0, 6);
  ctx.scale(squishX, squishY);

  // 半透明翡翠果冻外躯体
  const jellyGrad = ctx.createRadialGradient(-6, -12, 3, 0, 0, 26);
  jellyGrad.addColorStop(0, 'rgba(184, 255, 168, 0.96)');
  jellyGrad.addColorStop(0.55, 'rgba(72, 229, 134, 0.88)');
  jellyGrad.addColorStop(1, 'rgba(20, 112, 86, 0.92)');
  ctx.fillStyle = jellyGrad;
  setupStroke(ctx, 3.4);
  ctx.beginPath();
  ctx.moveTo(-21, 16);
  ctx.bezierCurveTo(-24, -8, -14, -27, 0, -27);
  ctx.bezierCurveTo(14, -27, 24, -8, 21, 16);
  ctx.quadraticCurveTo(0, 21, -21, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 诡异内部核心竖瞳
  const eyeX = Math.sin(t * 0.09) * 3.5;
  const eyeY = -4 + Math.cos(t * 0.09) * 2;
  ctx.fillStyle = '#12081f';
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, 9.5, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff2e55';
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, 6.2, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#090612';
  ctx.beginPath();
  ctx.ellipse(eyeX, eyeY, 2.2, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(eyeX - 2.2, eyeY - 2, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // 果冻顶部镜面高光
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-8, -16, 6, 3, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // 飞溅液滴
  ctx.fillStyle = '#73f79b';
  setupStroke(ctx, 2.2);
  ctx.beginPath();
  ctx.arc(20, -14 + Math.sin(t * 0.2) * 3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawD01HonestTruck(ctx: CanvasRenderingContext2D, t: number): void {
  const rumble = Math.sin(t * 0.5) * 1.1;
  ctx.save();
  ctx.translate(0, rumble);

  // 亮黄前照灯光锥
  const coneGrad = ctx.createLinearGradient(18, 6, 54, 16);
  coneGrad.addColorStop(0, 'rgba(255, 232, 128, 0.55)');
  coneGrad.addColorStop(1, 'rgba(255, 232, 128, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(20, 2);
  ctx.lineTo(54, -10);
  ctx.lineTo(54, 24);
  ctx.lineTo(20, 12);
  ctx.closePath();
  ctx.fill();

  // 尾气烟团
  const smokeX = -26 - ((t * 1.2) % 14);
  ctx.fillStyle = 'rgba(180, 175, 200, 0.45)';
  ctx.beginPath();
  ctx.arc(smokeX, 14 - ((t * 0.5) % 8), 5.5, 0, Math.PI * 2);
  ctx.fill();

  // 后方翻斗货箱
  const bedGrad = ctx.createLinearGradient(-26, -18, 2, 10);
  bedGrad.addColorStop(0, '#ff9c38');
  bedGrad.addColorStop(1, '#c44d19');
  ctx.fillStyle = bedGrad;
  setupStroke(ctx, 3.2);
  roundRectPath(ctx, -26, -18, 30, 26, 4);
  ctx.fill();
  ctx.stroke();

  // 立体驾驶室
  const cabGrad = ctx.createLinearGradient(0, -14, 24, 12);
  cabGrad.addColorStop(0, '#ffd166');
  cabGrad.addColorStop(0.55, '#f07c29');
  cabGrad.addColorStop(1, '#a63814');
  ctx.fillStyle = cabGrad;
  roundRectPath(ctx, 2, -13, 22, 23, 5);
  ctx.fill();
  ctx.stroke();

  // 挡风玻璃（斜向反光）
  ctx.fillStyle = '#62e6d8';
  roundRectPath(ctx, 8, -9, 13, 9, 2);
  ctx.fill();
  setupStroke(ctx, 2);
  ctx.stroke();

  // 车头黑黄警示条
  ctx.fillStyle = '#14111f';
  ctx.fillRect(2, 6, 22, 5);
  ctx.fillStyle = '#ffd166';
  for (let i = 0; i < 3; i += 1) {
    ctx.fillRect(4 + i * 7, 6, 4, 5);
  }

  // 前大灯
  ctx.fillStyle = '#fff6b0';
  ctx.beginPath();
  ctx.arc(23, 3, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // 滚动粗轮胎
  for (const wx of [-14, 13]) {
    ctx.fillStyle = '#191726';
    setupStroke(ctx, 2.8);
    ctx.beginPath();
    ctx.arc(wx, 17, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9aa3c7';
    ctx.beginPath();
    ctx.arc(wx, 17, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawD01Minion(ctx: CanvasRenderingContext2D, t: number): void {
  const hop = Math.abs(Math.sin(t * 0.28)) * -3;
  ctx.save();
  ctx.translate(0, hop);

  const bodyGrad = ctx.createLinearGradient(-14, -10, 14, 12);
  bodyGrad.addColorStop(0, '#ffd166');
  bodyGrad.addColorStop(1, '#e85d22');
  ctx.fillStyle = bodyGrad;
  setupStroke(ctx, 3);
  roundRectPath(ctx, -15, -8, 30, 19, 6);
  ctx.fill();
  ctx.stroke();

  // 闪烁警灯
  const beaconOn = Math.floor(t / 6) % 2 === 0;
  ctx.fillStyle = beaconOn ? '#ff2e55' : '#631528';
  ctx.beginPath();
  ctx.arc(-2, -11, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (beaconOn) drawGlowDot(ctx, -2, -11, 4, 'rgba(255,46,85,0.75)');

  // 暴躁大眼睛车窗
  ctx.fillStyle = '#11101d';
  roundRectPath(ctx, 2, -4, 10, 8, 2);
  ctx.fill();
  ctx.fillStyle = '#ff2e55';
  ctx.beginPath();
  ctx.arc(7, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();

  for (const wx of [-9, 8]) {
    ctx.fillStyle = '#161422';
    ctx.beginPath();
    ctx.arc(wx, 14, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawD02GateCamper(ctx: CanvasRenderingContext2D, t: number): void {
  // 肩部炽热降落尾焰
  const flameH = 12 + Math.sin(t * 0.45) * 4;
  ctx.fillStyle = '#ff7a3d';
  ctx.beginPath();
  ctx.moveTo(-16, -24);
  ctx.lineTo(-10, -24 - flameH);
  ctx.lineTo(-5, -24);
  ctx.moveTo(5, -24);
  ctx.lineTo(10, -24 - flameH);
  ctx.lineTo(16, -24);
  ctx.fill();

  // 绯红重铁空降舱盾牌
  const shieldGrad = ctx.createLinearGradient(-20, -22, 20, 24);
  shieldGrad.addColorStop(0, '#ff4d6d');
  shieldGrad.addColorStop(0.5, '#b81d3d');
  shieldGrad.addColorStop(1, '#4f0c1e');
  ctx.fillStyle = shieldGrad;
  setupStroke(ctx, 3.6);
  ctx.beginPath();
  ctx.moveTo(-18, -20);
  ctx.lineTo(18, -20);
  ctx.lineTo(20, 8);
  ctx.lineTo(0, 25);
  ctx.lineTo(-20, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 盾面金色警告 X 与尖刺
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-22, -10);
  ctx.lineTo(-18, -14);
  ctx.lineTo(-18, -6);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(22, -10);
  ctx.lineTo(18, -14);
  ctx.lineTo(18, -6);
  ctx.closePath();
  ctx.fill();

  // 怒目缝隙
  ctx.fillStyle = '#090612';
  roundRectPath(ctx, -11, -10, 22, 7, 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-8, -8);
  ctx.lineTo(-2, -6);
  ctx.lineTo(-8, -5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.lineTo(2, -6);
  ctx.lineTo(8, -5);
  ctx.closePath();
  ctx.fill();

  // 底部「禁止通行」横条
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-10, 4, 20, 4.5);
}

function drawE02OverloadRadar(ctx: CanvasRenderingContext2D, t: number): void {
  // 旋转扇形冷青扫描光束
  const scanA = Math.sin(t * 0.09) * 0.55 - Math.PI / 2;
  ctx.save();
  ctx.translate(0, -10);
  ctx.fillStyle = 'rgba(98, 230, 216, 0.24)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 34, scanA - 0.35, scanA + 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 扩散无线电波纹
  const waveR = 12 + ((t * 1.1) % 20);
  ctx.strokeStyle = `rgba(255, 209, 102, ${Math.max(0, 0.85 - waveR / 34).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -12, waveR, 0, Math.PI * 2);
  ctx.stroke();

  // 青铜三脚底座
  const bronzeGrad = ctx.createLinearGradient(-16, 4, 16, 22);
  bronzeGrad.addColorStop(0, '#ffd166');
  bronzeGrad.addColorStop(1, '#7a521f');
  ctx.fillStyle = bronzeGrad;
  setupStroke(ctx, 3);
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(6, 0);
  ctx.lineTo(15, 22);
  ctx.lineTo(-15, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 抛物面雷达盘
  ctx.save();
  ctx.translate(0, -10);
  ctx.rotate(Math.sin(t * 0.09) * 0.25);
  const dishGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 22);
  dishGrad.addColorStop(0, '#e8fffc');
  dishGrad.addColorStop(0.5, '#62e6d8');
  dishGrad.addColorStop(1, '#246672');
  ctx.fillStyle = dishGrad;
  setupStroke(ctx, 3.2);
  ctx.beginPath();
  ctx.ellipse(0, 0, 19, 12, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 中心发射针与电弧
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, -6, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawGlowDot(ctx, 0, -6, 5, 'rgba(255, 209, 102, 0.85)');
  ctx.restore();
}

function drawUnknownUnit(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#3b3360';
  setupStroke(ctx, 3);
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
}

function drawCharacterArtRaw(
  ctx: CanvasRenderingContext2D,
  unitId: string,
  tick: number,
  isReviving: boolean,
): void {
  switch (unitId) {
    case 'A01':
      drawA01TrafficHunter(ctx, tick);
      break;
    case 'A02':
      drawA02MirrorWalker(ctx, tick);
      break;
    case 'A05':
      drawA05DimensionGuard(ctx, tick);
      break;
    case 'B01':
      drawB01ReviveGrunt(ctx, tick, isReviving);
      break;
    case 'B04':
      drawB04TimeCat(ctx, tick);
      break;
    case 'C02':
      drawC02WetGhost(ctx, tick);
      break;
    case 'C03':
      drawC03SchrodingerGoose(ctx, tick);
      break;
    case 'C04':
      drawC04PossessSlime(ctx, tick);
      break;
    case 'D01':
      drawD01HonestTruck(ctx, tick);
      break;
    case 'D01_MINION':
      drawD01Minion(ctx, tick);
      break;
    case 'D02':
      drawD02GateCamper(ctx, tick);
      break;
    case 'E02':
      drawE02OverloadRadar(ctx, tick);
      break;
    default:
      if (!drawPhase2CharacterArt(ctx, unitId, { tick })) {
        drawUnknownUnit(ctx);
      }
      break;
  }
}

/**
 * 在指定 Canvas 2D 上下文绘制精致 2D 粗描边怪谈兵种。
 * 使用 4 相位离屏精灵缓存 + 预烘焙受击剪影 + 连续挤压拉伸动画，零 ctx.filter 开销。
 */
export function drawCharacterArt(
  ctx: CanvasRenderingContext2D,
  unitId: string,
  cx: number,
  cy: number,
  options: CharacterDrawOptions = {},
): void {
  const scale = options.scale ?? 1;
  const tick = options.tick ?? 0;
  const isMoving = options.isMoving === true;
  const isHit = options.isHit === true;
  const isReviving = options.isReviving === true;
  const isAttacking = options.isAttacking === true;
  const flipX = options.flipX === true;

  const breatheY = Math.sin(tick * 0.14) * 1.4;
  const breatheScaleY = 1 + Math.sin(tick * 0.14) * 0.025;
  const walkBob = isMoving ? Math.abs(Math.sin(tick * 0.35)) * -4.2 : 0;
  const walkTilt = isMoving ? Math.sin(tick * 0.35) * 0.08 : 0;
  const atkTilt = isAttacking ? 0.2 : 0;
  const atkThrustX = isAttacking ? (flipX ? -6 : 6) : 0;
  const hitRecoilX = isHit ? (flipX ? 3.5 : -3.5) : 0;

  const squashX = isAttacking ? 1.15 : isHit ? 0.92 : isMoving ? 1 + Math.sin(tick * 0.7) * 0.04 : 1;
  const squashY = isAttacking
    ? 0.87
    : isHit
      ? 1.08
      : isMoving
        ? 1 - Math.sin(tick * 0.7) * 0.04
        : breatheScaleY;

  ctx.save();
  ctx.translate(cx, cy);
  if (options.alpha !== undefined) ctx.globalAlpha = options.alpha;
  drawGroundShadow(ctx, 22 * scale, 7 * scale, 22 * scale);

  ctx.translate((atkThrustX + hitRecoilX) * scale, (breatheY + walkBob) * scale);
  ctx.scale((flipX ? -1 : 1) * scale * squashX, scale * squashY);
  ctx.rotate(walkTilt + atkTilt);

  const cached = getCachedCharacterSprite(unitId, tick, isReviving, drawCharacterArtRaw);
  if (cached) {
    const drawSize = SPRITE_CANVAS_SIZE / 2;
    const half = drawSize / 2;
    ctx.drawImage(isHit ? cached.hitCanvas : cached.normalCanvas, -half, -half, drawSize, drawSize);
  } else {
    drawCharacterArtRaw(ctx, unitId, tick, isReviving);
  }

  ctx.restore();
}

const SERIES_BG: Readonly<Record<string, readonly [string, string, string]>> = {
  A: ['#16465c', '#091526', '#62e6d8'],
  B: ['#3e2168', '#110924', '#b492ff'],
  C: ['#144c3f', '#091922', '#6ef0c5'],
  D: ['#5c261c', '#1c0b16', '#ff7a59'],
  E: ['#543e14', '#181024', '#ffd166'],
};

/**
 * 创建 2× HiDPI 高清角色半身特写 <canvas>（演播室逆光 + 斜向玻璃反光 + 暗金角标，自动缓存）。
 */
export function createCharacterPortraitCanvas(
  unitId: string,
  displaySize = 44,
  tick = 0,
): HTMLCanvasElement {
  const safeSize = Math.max(16, Math.floor(displaySize));
  const pixelSize = safeSize * 2;
  const seriesKey = unitId.startsWith('BOSS_') ? 'E' : unitId.charAt(0);
  const [cTop, cBot, accent] = SERIES_BG[seriesKey] ?? ['#2a2050', '#090612', '#ffd166'];
  const phaseBucket = Math.floor(tick / 4) % 4;

  const canvas = getCachedPortraitCanvas(
    `portrait|${unitId}|${phaseBucket}`,
    pixelSize,
    pixelSize,
    (_src, ctx) => {
      // 演播室径向逆光背景
      const bg = ctx.createRadialGradient(
        safeSize,
        safeSize * 0.68,
        4,
        safeSize,
        safeSize,
        safeSize * 1.24,
      );
      bg.addColorStop(0, cTop);
      bg.addColorStop(0.62, '#140f2a');
      bg.addColorStop(1, cBot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, pixelSize, pixelSize);

      // 柔和轮廓环衬托角色层次
      ctx.save();
      ctx.strokeStyle = `${accent}44`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(safeSize, safeSize * 0.96, safeSize * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 角色居中放大特写
      const artScale = (safeSize / 44) * 1.28;
      drawCharacterArt(ctx, unitId, safeSize, safeSize * 1.08, {
        scale: artScale,
        tick: phaseBucket * 4,
      });

      // 斜向玻璃反光层
      ctx.save();
      const sheen = ctx.createLinearGradient(0, 0, pixelSize * 0.85, pixelSize * 0.85);
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.20)');
      sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
      sheen.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(pixelSize * 0.66, 0);
      ctx.lineTo(pixelSize * 0.16, pixelSize);
      ctx.lineTo(0, pixelSize);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 精致暗金四角微标记
      const mark = Math.max(4, Math.round(safeSize * 0.16));
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.62)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(2, mark);
      ctx.lineTo(2, 2);
      ctx.lineTo(mark, 2);
      ctx.moveTo(pixelSize - mark, 2);
      ctx.lineTo(pixelSize - 2, 2);
      ctx.lineTo(pixelSize - 2, mark);
      ctx.moveTo(2, pixelSize - mark);
      ctx.lineTo(2, pixelSize - 2);
      ctx.lineTo(mark, pixelSize - 2);
      ctx.moveTo(pixelSize - mark, pixelSize - 2);
      ctx.lineTo(pixelSize - 2, pixelSize - 2);
      ctx.lineTo(pixelSize - 2, pixelSize - mark);
      ctx.stroke();
      ctx.restore();
    },
  );

  canvas.style.width = `${safeSize}px`;
  canvas.style.height = `${safeSize}px`;
  canvas.style.display = 'block';
  canvas.style.flex = 'none';
  return canvas;
}
