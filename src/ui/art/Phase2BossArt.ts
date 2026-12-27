/**
 * Phase 2 新增 6 个 Boss 的 2D 粗描边三形态（P1 / P2 / P3）精绘挂载模块。
 * 与 BossArtRenderer 坐标规范一致：原点位于 Boss 胸口，宽度约 ±160，高度约 -130 ~ +150。
 * 全部使用 #090612 粗描边、多层渐变与确定性 tick 动态（无任何随机 / 时间 API）。
 */

const INK = '#090612';

function setupStroke(ctx: CanvasRenderingContext2D, width = 4): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function vGrad(
  ctx: CanvasRenderingContext2D,
  yTop: number,
  yBottom: number,
  stops: readonly (readonly [number, string])[],
): CanvasGradient {
  const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  return g;
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function blob(
  ctx: CanvasRenderingContext2D,
  points: readonly (readonly [number, number])[],
  fill: string | CanvasGradient,
  strokeWidth = 4,
): void {
  ctx.fillStyle = fill;
  setupStroke(ctx, strokeWidth);
  ctx.beginPath();
  for (const [i, [px, py]] of points.entries()) {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function oval(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string | CanvasGradient,
  strokeWidth = 4,
): void {
  ctx.fillStyle = fill;
  setupStroke(ctx, strokeWidth);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function bossEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  glowColor: string,
): void {
  glow(ctx, x, y, rx * 4, glowColor);
  oval(ctx, x, y, rx, ry, color, 2.6);
  oval(ctx, x, y, rx * 0.32, ry * 0.65, '#120818', 1.4);
}

function phaseAuraColor(phaseIndex: 1 | 2 | 3, base: string, mid: string, hot: string): string {
  if (phaseIndex >= 3) return hot;
  if (phaseIndex === 2) return mid;
  return base;
}

// ---------------------------------------------------------------------------
// BOSS_BRANCH：回档锚点怪·坏档枯枝
// ---------------------------------------------------------------------------
function drawBranchBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const sway = Math.sin(t * 0.07) * 4;
  const aura = phaseAuraColor(
    phaseIndex,
    'rgba(255, 209, 102, 0.26)',
    'rgba(255, 46, 85, 0.30)',
    'rgba(98, 230, 216, 0.34)',
  );
  glow(ctx, 0, -10, 190, aura);
  // P2/P3 伸展枯枝翼
  if (phaseIndex >= 2) {
    ctx.save();
    ctx.rotate(sway * 0.004);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(side * 40, 10);
      ctx.quadraticCurveTo(side * 120, -30, side * 150, 40);
      ctx.stroke();
      ctx.strokeStyle = phaseIndex >= 3 ? '#62e6d8' : '#6b4e38';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(side * 40, 10);
      ctx.quadraticCurveTo(side * 120, -30, side * 150, 40);
      ctx.stroke();
    }
    ctx.restore();
  }
  // 盘根树干
  blob(
    ctx,
    [[-92, 148], [-58, 40], [-66, -48], [-38, -96], [0, -112], [38, -96], [66, -48], [58, 40], [92, 148]],
    vGrad(ctx, -112, 148, [
      [0, '#6b4e38'],
      [0.55, '#3e2c22'],
      [1, '#17100d'],
    ]),
    5,
  );
  // 树皮裂纹
  ctx.strokeStyle = phaseIndex >= 3 ? '#62e6d8' : '#1a1210';
  ctx.lineWidth = 3;
  const crackGlow = 0.4 + Math.sin(t * 0.16) * 0.25;
  ctx.globalAlpha = phaseIndex >= 3 ? 0.9 : 0.65;
  for (const [x0, x1, y1] of [[-18, -30, 20], [8, 26, 40], [-4, 4, -40]]) {
    ctx.beginPath();
    ctx.moveTo(x0, -70);
    ctx.lineTo(x1, -20);
    ctx.lineTo(x0 + x1 * 0.2, y1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // 枯枝冠
  for (const [bx, by, ex, ey] of [[-20, -90, -96, -118], [18, -92, 92, -120], [0, -108, 6, -132]]) {
    const w = Math.sin(t * 0.08 + bx) * 6;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo((bx + ex) / 2, ey - 16, ex + w, ey);
    ctx.stroke();
    ctx.strokeStyle = '#5a4030';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo((bx + ex) / 2, ey - 16, ex + w, ey);
    ctx.stroke();
  }
  // 存档锚点果实
  const anchorXs = [-88, -54, -20, 20, 54, 88];
  for (const [i, ax] of anchorXs.entries()) {
    const ay = -104 + Math.abs(Math.sin(t * 0.1 + i * 0.8)) * 14 + (i % 2) * 10;
    const col = phaseIndex >= 2 ? '#ff2e55' : '#ffd166';
    glow(ctx, ax, ay, 24, phaseIndex >= 2 ? 'rgba(255,46,85,0.5)' : 'rgba(255,209,102,0.45)');
    blob(ctx, [[ax, ay - 11], [ax + 8, ay], [ax, ay + 11], [ax - 8, ay]], col, 3);
    oval(ctx, ax, ay, 2.6, 2.6, '#f4f7ff', 1.4);
  }
  // 树洞巨眼
  bossEye(ctx, -24, 44, 17, 21, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 'rgba(255,46,85,0.42)');
  bossEye(ctx, 26, 40, 13, 17, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 'rgba(255,209,102,0.36)');
  // 裂口獠牙
  blob(
    ctx,
    [[-40, 88], [-20, 76], [0, 84], [20, 76], [40, 88], [20, 104], [0, 98], [-20, 104]],
    '#1a0c12',
    4,
  );
  for (let i = 0; i < 5; i += 1) {
    blob(ctx, [[-28 + i * 14, 86], [-20 + i * 14, 86], [-24 + i * 14, 100]], '#f4f7ff', 2);
  }
  // 读档裂缝特效
  if (phaseIndex >= 2) {
    ctx.strokeStyle = phaseIndex >= 3 ? 'rgba(98,230,216,0.8)' : 'rgba(255,46,85,0.7)';
    ctx.lineWidth = 3;
    ctx.globalAlpha = crackGlow + 0.35;
    ctx.beginPath();
    ctx.moveTo(-120, -70);
    ctx.lineTo(-96, -52);
    ctx.lineTo(-108, -30);
    ctx.moveTo(120, -70);
    ctx.lineTo(96, -52);
    ctx.lineTo(108, -30);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// BOSS_TYRANT：堵门暴君·零帧起手
// ---------------------------------------------------------------------------
function drawTyrantBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const stomp = Math.sin(t * 0.12) * 3;
  const aura = phaseAuraColor(
    phaseIndex,
    'rgba(255, 209, 102, 0.22)',
    'rgba(255, 46, 85, 0.30)',
    'rgba(255, 138, 61, 0.36)',
  );
  glow(ctx, 0, 10, 200, aura);
  // 背靠巨门
  blob(
    ctx,
    [[-150, 140], [-128, -90], [-80, -120], [80, -120], [128, -90], [150, 140]],
    vGrad(ctx, -120, 140, [
      [0, '#3a4058'],
      [1, '#171b2b'],
    ]),
    5,
  );
  ctx.strokeStyle = '#b8862a';
  ctx.lineWidth = 4;
  ctx.strokeRect(-96, -96, 192, 220);
  // 重力环
  const ringR = 112 + Math.sin(t * 0.14) * 6;
  ctx.strokeStyle = `rgba(255, 46, 85, ${phaseIndex >= 2 ? 0.65 : 0.3})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 108, ringR, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 暴君躯干
  blob(
    ctx,
    [[-84, -44], [84, -44], [104, 152], [-104, 152]],
    vGrad(ctx, -44, 152, [
      [0, '#9c2b32'],
      [0.6, '#6b1c22'],
      [1, '#2a0d12'],
    ]),
    5,
  );
  // 胸甲金纹与裂纹
  blob(ctx, [[-42, -20], [42, -20], [30, 74], [-30, 74]], '#262b3f', 4);
  ctx.strokeStyle = phaseIndex >= 2 ? '#ff8a3d' : '#ffd166';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(0, 26);
  ctx.lineTo(-12, 48);
  ctx.moveTo(18, 2);
  ctx.lineTo(4, 28);
  ctx.lineTo(16, 54);
  ctx.stroke();
  // 肩甲与尖刺
  oval(ctx, -86, -34, 30, 26, vGrad(ctx, -60, -8, [[0, '#b8862a'], [1, '#5a3d12']]), 4.4);
  oval(ctx, 86, -34, 30, 26, vGrad(ctx, -60, -8, [[0, '#b8862a'], [1, '#5a3d12']]), 4.4);
  for (const side of [-1, 1]) {
    blob(ctx, [[side * 82, -56], [side * 102, -84], [side * 104, -50]], '#ffd166', 3);
  }
  // 头盔与双角
  oval(ctx, 0, -72, 48, 44, vGrad(ctx, -116, -28, [[0, '#9c2b32'], [1, '#451518']]), 5);
  for (const side of [-1, 1]) {
    blob(ctx, [[side * 34, -98], [side * 72, -128], [side * 52, -84]], '#ffd166', 3.6);
  }
  // 发光目缝
  const eyeColor = phaseIndex >= 2 ? '#ff8a3d' : '#ffd166';
  glow(ctx, 0, -72, 44, 'rgba(255,209,102,0.4)');
  blob(ctx, [[-30, -74], [30, -74], [20, -62], [-20, -62]], eyeColor, 3);
  // 巨型门环拳套（P2 抬起，P3 前冲）
  const fistY = phaseIndex >= 3 ? 44 + stomp : 68 + stomp * 0.5;
  const fistX = phaseIndex >= 3 ? 104 : 116;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(70, 30);
  ctx.lineTo(fistX, fistY);
  ctx.stroke();
  ctx.strokeStyle = '#6b1c22';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(70, 30);
  ctx.lineTo(fistX, fistY);
  ctx.stroke();
  oval(ctx, fistX, fistY + 12, 40, 38, vGrad(ctx, fistY - 20, fistY + 48, [[0, '#ffd166'], [0.5, '#b8862a'], [1, '#5a3d12']]), 5);
  oval(ctx, fistX, fistY + 12, 17, 16, '#1a0c12', 3);
  if (phaseIndex >= 3) {
    for (let i = 0; i < 3; i += 1) {
      const r = 48 + i * 16 + (t % 30) * 0.6;
      ctx.strokeStyle = `rgba(255,138,61,${Math.max(0, 0.7 - i * 0.18).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(fistX, fistY + 12, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------
// BOSS_LOOM：因果织布机·莫比乌斯
// ---------------------------------------------------------------------------
function drawLoomBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const spin = t * (phaseIndex >= 2 ? -0.05 : 0.04);
  const aura = phaseAuraColor(
    phaseIndex,
    'rgba(255, 209, 102, 0.24)',
    'rgba(255, 46, 85, 0.30)',
    'rgba(98, 230, 216, 0.34)',
  );
  glow(ctx, 0, 0, 195, aura);
  // 织布机木拱架
  blob(
    ctx,
    [[-140, 142], [-132, -96], [-86, -132], [86, -132], [132, -96], [140, 142], [104, 142], [100, -76], [64, -98], [-64, -98], [-100, -76], [-104, 142]],
    vGrad(ctx, -132, 142, [
      [0, '#5a438c'],
      [0.6, '#2e2148'],
      [1, '#120c24'],
    ]),
    5,
  );
  // 经线
  const threadColor = phaseIndex >= 2 ? '#ff2e55' : '#ffd166';
  for (let i = 0; i < 9; i += 1) {
    const x = -80 + i * 20;
    ctx.strokeStyle = phaseIndex >= 2 ? (i % 2 === 0 ? '#ff2e55' : '#62e6d8') : threadColor;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(x, -96);
    ctx.lineTo(x + Math.sin(t * 0.08 + i) * 4, 112);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // 纬线梭子
  for (let i = 0; i < 5; i += 1) {
    const y = -70 + i * 38;
    const x = Math.sin(t * 0.1 + i * 0.9) * 82;
    ctx.strokeStyle = i % 2 === 0 ? '#62e6d8' : threadColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-92, y + Math.cos(t * 0.06 + i) * 4);
    ctx.lineTo(92, y);
    ctx.stroke();
    blob(ctx, [[x, y - 9], [x + 23, y], [x, y + 9], [x - 23, y]], '#4f3a78', 3);
    oval(ctx, x, y, 5, 5, threadColor, 1.6);
  }
  // 中央莫比乌斯环
  ctx.save();
  ctx.translate(0, 8);
  ctx.rotate(spin);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.ellipse(0, 0, 68, 34, 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = phaseIndex >= 2 ? '#ff2e55' : '#ffd166';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 68, 34, 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#62e6d8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 68, 34, -0.5, 0, Math.PI * 2);
  ctx.stroke();
  oval(ctx, 0, 0, 20, 20, vGrad(ctx, -20, 20, [[0, '#f4f7ff'], [0.5, '#ffd166'], [1, '#8f6b2a']]), 4);
  oval(ctx, 0, 0, 8, 8, '#1a0c24', 2.4);
  ctx.restore();
  // 织机核心巨眼
  bossEye(ctx, -48, -62, 13, 17, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 'rgba(255,209,102,0.4)');
  bossEye(ctx, 48, -62, 13, 17, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 'rgba(255,209,102,0.4)');
  if (phaseIndex >= 3) {
    const ringR = 86 + Math.sin(t * 0.16) * 8;
    ctx.strokeStyle = 'rgba(98, 230, 216, 0.75)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 8, ringR, ringR * 0.45, -spin, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 46, 85, 0.7)';
    ctx.beginPath();
    ctx.ellipse(0, 8, ringR * 0.7, ringR * 0.3, spin * 1.4, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// BOSS_PSEUDO_GOD：高位阶伪神·Lv.9999
// ---------------------------------------------------------------------------
function drawPseudoGodBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const floatY = Math.sin(t * 0.08) * 6;
  const haloColor = phaseIndex >= 2 ? '#a78bfa' : '#ffd166';
  const aura = phaseIndex >= 3 ? 'rgba(255, 46, 85, 0.34)' : phaseIndex === 2 ? 'rgba(167, 139, 250, 0.32)' : 'rgba(255, 209, 102, 0.26)';
  glow(ctx, 0, -10, 200, aura);
  // 多重光环
  const ringCount = phaseIndex >= 3 ? 3 : 2;
  for (let i = 0; i < ringCount; i += 1) {
    const r = 78 + i * 26 + Math.sin(t * 0.09 + i) * 5;
    ctx.save();
    ctx.translate(0, -58 + floatY);
    ctx.rotate((i % 2 === 0 ? 1 : -1) * t * 0.03);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = haloColor;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // 云座/莲台
  for (const [side, y] of [[-74, 128], [74, 128], [0, 142]] as const) {
    oval(ctx, side, y, 56, 20, vGrad(ctx, y - 20, y + 20, [[0, '#3a2a5c'], [1, '#140f26']]), 4);
  }
  // 神像长袍
  blob(
    ctx,
    [[-48, -42], [48, -42], [98, 122], [0, 138], [-98, 122]],
    vGrad(ctx, -42, 138, [
      [0, phaseIndex >= 3 ? '#c9b6e8' : '#f4f0e0'],
      [0.5, '#a79bc4'],
      [1, '#3a2a5c'],
    ]),
    5,
  );
  // 胸前金色核心与裂纹
  blob(ctx, [[0, -18], [24, 16], [0, 50], [-24, 16]], phaseIndex >= 3 ? '#ff2e55' : '#ffd166', 4);
  oval(ctx, 0, 16, 10, 12, '#f4f7ff', 2.4);
  if (phaseIndex >= 3) {
    ctx.strokeStyle = '#ff2e55';
    ctx.lineWidth = 3;
    for (const [x0, y0, x1, y1] of [[-30, -10, -66, 40], [30, -10, 66, 40], [-16, 60, -42, 106], [20, 66, 44, 110]]) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo((x0 + x1) / 2 + 6, (y0 + y1) / 2);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }
  // 多臂
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i += 1) {
      const handX = side * (104 + i * 18);
      const handY = 10 + i * 42 + Math.sin(t * 0.1 + i) * 5;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(side * 56, 6 + i * 28);
      ctx.quadraticCurveTo(side * 96, -18 + i * 30, handX, handY);
      ctx.stroke();
      ctx.strokeStyle = '#f4f0e0';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(side * 56, 6 + i * 28);
      ctx.quadraticCurveTo(side * 96, -18 + i * 30, handX, handY);
      ctx.stroke();
      oval(ctx, handX, handY, 10, 10, '#ffd166', 3);
    }
  }
  // 头部与面具
  oval(ctx, 0, -68 + floatY, 40, 46, vGrad(ctx, -114, -22, [[0, '#f4f0e0'], [1, '#ab9cc9']]), 5);
  blob(ctx, [[-26, -80 + floatY], [0, -94 + floatY], [26, -80 + floatY], [16, -52 + floatY], [-16, -52 + floatY]], '#ffd166', 3.6);
  // 中央第三眼与双主眼
  const eyeGlow = phaseIndex >= 3 ? 'rgba(255,46,85,0.5)' : 'rgba(167,139,250,0.45)';
  const eyeCol = phaseIndex >= 3 ? '#ff2e55' : '#a78bfa';
  glow(ctx, 0, -80 + floatY, 34, eyeGlow);
  oval(ctx, 0, -80 + floatY, 12, 16, eyeCol, 2.6);
  oval(ctx, 0, -80 + floatY, 4, 9, '#120818', 1.4);
  if (phaseIndex >= 2) {
    for (const [ex, ey] of [[-18, -58], [18, -58], [-30, -34], [30, -34]] as const) {
      bossEye(ctx, ex, ey + floatY, 6, 8, '#ff2e55', 'rgba(255,46,85,0.42)');
    }
  } else {
    ctx.strokeStyle = '#6b5a8c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-22, -64 + floatY);
    ctx.lineTo(-10, -64 + floatY);
    ctx.moveTo(10, -64 + floatY);
    ctx.lineTo(22, -64 + floatY);
    ctx.stroke();
  }
  if (phaseIndex >= 3) {
    // P3 伪神外皮剥落的多眼
    for (const [ex, ey] of [[-62, 38], [62, 34], [-44, 86], [44, 84], [-74, 82], [72, 78]] as const) {
      bossEye(ctx, ex, ey, 8, 10, '#ff2e55', 'rgba(255,46,85,0.4)');
    }
  }
}

// ---------------------------------------------------------------------------
// BOSS_PARADOX_BOX：迷雾星海·嵌套悖论箱
// ---------------------------------------------------------------------------
function drawParadoxBoxBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const aura = phaseAuraColor(
    phaseIndex,
    'rgba(98, 230, 216, 0.24)',
    'rgba(167, 139, 250, 0.30)',
    'rgba(255, 46, 85, 0.34)',
  );
  glow(ctx, 0, 0, 195, aura);
  // 迷雾星海
  for (let i = 0; i < 10; i += 1) {
    const ang = (i / 10) * Math.PI * 2 + t * 0.02;
    const rx = 126 + Math.sin(t * 0.07 + i) * 14;
    const ry = 104 + Math.cos(t * 0.06 + i) * 10;
    const sx = Math.cos(ang) * rx;
    const sy = Math.sin(ang) * ry * 0.82;
    const twinkle = 0.45 + Math.sin(t * 0.22 + i * 1.7) * 0.4;
    ctx.fillStyle = `rgba(244, 247, 255, ${Math.max(0.15, twinkle).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  // 三个嵌套立方箱（由外到内）
  const boxes: readonly (readonly [number, number, number, string, string])[] = [
    [0, 0, 116, '#4a2f86', '#2a1d4a'],
    [0, 0, 80, '#2a1d4a', '#16102e'],
    [0, 0, 48, '#62e6d8', '#1f6f7a'],
  ];
  for (const [bi, [cx0, cy0, half, c1, c2]] of boxes.entries()) {
    if (phaseIndex === 1 && bi === 2) continue;
    ctx.save();
    ctx.translate(cx0, cy0);
    ctx.rotate(Math.sin(t * 0.05 + bi * 0.7) * 0.12 + (phaseIndex >= 2 ? (bi - 1) * 0.06 : 0));
    blob(
      ctx,
      [[-half, -half * 0.72], [0, -half], [half, -half * 0.72], [half, half * 0.72], [0, half], [-half, half * 0.72]],
      vGrad(ctx, -half, half, [
        [0, c1],
        [1, c2],
      ]),
      5,
    );
    ctx.strokeStyle = bi === 2 ? '#f4f7ff' : 'rgba(98, 230, 216, 0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-half, -half * 0.72);
    ctx.lineTo(0, -half * 0.36);
    ctx.lineTo(half, -half * 0.72);
    ctx.moveTo(0, -half * 0.36);
    ctx.lineTo(0, half);
    ctx.stroke();
    ctx.restore();
  }
  // 箱内星云眼
  const eyeOpen = phaseIndex >= 2 ? 1 : 0.55;
  glow(ctx, 0, 0, 60, 'rgba(255,46,85,0.35)');
  oval(ctx, 0, 0, 30 * eyeOpen, 20 * eyeOpen, phaseIndex >= 3 ? '#ff2e55' : '#f4f7ff', 3.6);
  oval(ctx, 0, 0, 8, 16 * eyeOpen, '#1a0c24', 2);
  // P2/P3 分体错位箱片
  if (phaseIndex >= 2) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 132, Math.sin(t * 0.1 + side) * 12);
      ctx.rotate(side * 0.3 + Math.sin(t * 0.08) * 0.1);
      blob(ctx, [[-24, -30], [24, -18], [24, 30], [-24, 18]], vGrad(ctx, -30, 30, [[0, '#ff2e55'], [1, '#5c1222']]), 4);
      ctx.restore();
    }
  }
  if (phaseIndex >= 3) {
    // 绯红悖论隔板
    for (let i = 0; i < 4; i += 1) {
      const ang = t * 0.05 + i * (Math.PI / 2);
      const x = Math.cos(ang) * 126;
      const y = Math.sin(ang) * 72;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      blob(ctx, [[-26, -4], [26, -4], [26, 4], [-26, 4]], '#ff2e55', 2.4);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// BOSS_ABSOLUTE_NUM：绝对数值体·零帧一拳
// ---------------------------------------------------------------------------
function drawAbsoluteNumBoss(
  ctx: CanvasRenderingContext2D,
  phaseIndex: 1 | 2 | 3,
  t: number,
): void {
  const charge = Math.sin(t * 0.14) * 4;
  const aura = phaseAuraColor(
    phaseIndex,
    'rgba(244, 247, 255, 0.20)',
    'rgba(255, 209, 102, 0.30)',
    'rgba(255, 46, 85, 0.38)',
  );
  glow(ctx, 0, 0, 200, aura);
  // P2/P3 供能桩
  if (phaseIndex >= 2) {
    for (const side of [-1, 1]) {
      const px = side * 136;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(px, 146);
      ctx.lineTo(px, -20);
      ctx.stroke();
      ctx.strokeStyle = '#b8862a';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(px, 146);
      ctx.lineTo(px, -20);
      ctx.stroke();
      glow(ctx, px, -24, 36, phaseIndex >= 3 ? 'rgba(255,46,85,0.55)' : 'rgba(255,209,102,0.45)');
      blob(ctx, [[px, -44], [px + 16, -24], [px, -4], [px - 16, -24]], phaseIndex >= 3 ? '#ff2e55' : '#ffd166', 3.6);
    }
  }
  // 数值棱柱双腿
  blob(ctx, [[-58, 60], [-18, 60], [-24, 152], [-66, 152]], vGrad(ctx, 60, 152, [[0, '#a9b1c9'], [1, '#1e2438']]), 5);
  blob(ctx, [[18, 60], [58, 60], [66, 152], [24, 152]], vGrad(ctx, 60, 152, [[0, '#a9b1c9'], [1, '#1e2438']]), 5);
  // 躯干装甲
  blob(
    ctx,
    [[-74, -44], [74, -44], [88, 68], [-88, 68]],
    vGrad(ctx, -44, 68, [
      [0, '#f4f7ff'],
      [0.5, '#a9b1c9'],
      [1, '#3a425c'],
    ]),
    5,
  );
  // 胸口红色数值核心
  glow(ctx, 0, 8, 42, 'rgba(255,46,85,0.42)');
  oval(ctx, 0, 8, 26, 26, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 4.4);
  oval(ctx, 0, 8, 11, 11, '#1e2438', 2.6);
  // 装甲刻线（抽象数值刻度，不使用文字）
  ctx.strokeStyle = '#1e2438';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-60 + i * 8, -30 + i * 8);
    ctx.lineTo(-36 + i * 8, -30 + i * 8);
    ctx.stroke();
  }
  // 肩甲与头部
  oval(ctx, -72, -36, 28, 24, vGrad(ctx, -60, -12, [[0, '#f4f7ff'], [1, '#5a607a']]), 4.4);
  oval(ctx, 72, -36, 28, 24, vGrad(ctx, -60, -12, [[0, '#f4f7ff'], [1, '#5a607a']]), 4.4);
  oval(ctx, 0, -74, 40, 38, vGrad(ctx, -112, -36, [[0, '#f4f7ff'], [0.6, '#a9b1c9'], [1, '#3a425c']]), 5);
  // 水平目镜
  blob(ctx, [[-28, -78], [28, -78], [22, -66], [-22, -66]], phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 3);
  glow(ctx, 0, -72, 30, phaseIndex >= 2 ? 'rgba(255,46,85,0.5)' : 'rgba(255,209,102,0.42)');
  // 遮天巨拳（左臂）
  const armSwing = phaseIndex >= 3 ? charge * 0.5 : 0;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.moveTo(-74, -18);
  ctx.lineTo(-112, 36 + armSwing);
  ctx.stroke();
  ctx.strokeStyle = '#a9b1c9';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(-74, -18);
  ctx.lineTo(-112, 36 + armSwing);
  ctx.stroke();
  oval(ctx, -118, 62 + armSwing, 46, 44, vGrad(ctx, 18, 106, [[0, '#f4f7ff'], [0.5, '#a9b1c9'], [1, '#1e2438']]), 5.4);
  oval(ctx, -118, 62 + armSwing, 20, 19, phaseIndex >= 2 ? '#ff2e55' : '#ffd166', 3.4);
  // 右臂护甲
  ctx.strokeStyle = INK;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(76, -16);
  ctx.lineTo(102, 44);
  ctx.stroke();
  ctx.strokeStyle = '#a9b1c9';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(76, -16);
  ctx.lineTo(102, 44);
  ctx.stroke();
  oval(ctx, 104, 62, 26, 24, vGrad(ctx, 38, 86, [[0, '#f4f7ff'], [1, '#3a425c']]), 4.4);
  if (phaseIndex >= 2) {
    const r = 52 + (t % 36) * 0.7;
    ctx.strokeStyle = phaseIndex >= 3 ? `rgba(255,46,85,${Math.max(0.15, 0.8 - r / 140).toFixed(2)})` : `rgba(255,209,102,${Math.max(0.15, 0.8 - r / 140).toFixed(2)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(-118, 62 + armSwing, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

const PHASE2_BOSS_DRAWERS: Readonly<
  Record<string, (ctx: CanvasRenderingContext2D, phaseIndex: 1 | 2 | 3, t: number) => void>
> = {
  BOSS_BRANCH: drawBranchBoss,
  BOSS_TYRANT: drawTyrantBoss,
  BOSS_LOOM: drawLoomBoss,
  BOSS_PSEUDO_GOD: drawPseudoGodBoss,
  BOSS_PARADOX_BOX: drawParadoxBoxBoss,
  BOSS_ABSOLUTE_NUM: drawAbsoluteNumBoss,
};

/** 判断某个 bossId 是否属于 Phase 2 新增 6 个 Boss 精绘模型 */
export function hasPhase2BossArt(bossId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PHASE2_BOSS_DRAWERS, bossId);
}

/**
 * 在已平移到 Boss 坐标的 Canvas 2D 上下文上绘制 Phase 2 Boss 三形态本体；
 * 命中返回 true，否则返回 false 交回旧渲染器。
 */
export function drawPhase2BossArt(
  ctx: CanvasRenderingContext2D,
  bossId: string,
  phaseIndex: 1 | 2 | 3,
  tick: number,
): boolean {
  const drawer = PHASE2_BOSS_DRAWERS[bossId];
  if (!drawer) return false;
  drawer(ctx, phaseIndex, tick);
  return true;
}

/**
 * 幕间撤退 Boss 穹顶剪影挂载接口：统一暗影剪影 + 发光双瞳 + 阶段光环。
 * 与 drawBossDomeSilhouette 相同，原点已平移到 Boss 中心。
 */
export function drawPhase2BossDomeSilhouette(
  ctx: CanvasRenderingContext2D,
  bossId: string,
  phaseIndex: 1 | 2 | 3,
  tick: number,
): boolean {
  if (!hasPhase2BossArt(bossId)) return false;
  const pulse = 0.76 + Math.sin(tick * 0.09) * 0.12;
  const rim =
    phaseIndex >= 3
      ? 'rgba(255, 46, 85, 0.86)'
      : phaseIndex === 2
        ? 'rgba(255, 209, 102, 0.82)'
        : 'rgba(98, 230, 216, 0.78)';
  const eyeColor = phaseIndex >= 3 ? '#ff2e55' : phaseIndex === 2 ? '#ffd166' : '#62e6d8';
  glow(ctx, 0, 0, 240, phaseIndex >= 3 ? 'rgba(255,46,85,0.34)' : 'rgba(98,230,216,0.28)');
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#080511';
  ctx.strokeStyle = rim;
  ctx.lineWidth = 5;
  // 剪影主体（随 boss 风格拉出不同轮廓）
  ctx.beginPath();
  if (bossId === 'BOSS_BRANCH' || bossId === 'BOSS_LOOM') {
    ctx.moveTo(-150, 148);
    ctx.lineTo(-96, 10);
    ctx.lineTo(-120, -72);
    ctx.lineTo(-44, -34);
    ctx.lineTo(0, -118);
    ctx.lineTo(44, -34);
    ctx.lineTo(120, -72);
    ctx.lineTo(96, 10);
    ctx.lineTo(150, 148);
  } else if (bossId === 'BOSS_TYRANT' || bossId === 'BOSS_ABSOLUTE_NUM') {
    ctx.moveTo(-150, 148);
    ctx.lineTo(-112, -22);
    ctx.lineTo(-62, -78);
    ctx.lineTo(62, -78);
    ctx.lineTo(112, -22);
    ctx.lineTo(150, 148);
  } else {
    ctx.moveTo(-124, 148);
    ctx.lineTo(-80, 0);
    ctx.lineTo(0, -108);
    ctx.lineTo(80, 0);
    ctx.lineTo(124, 148);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 发光双瞳
  ctx.globalAlpha = 1;
  glow(ctx, 0, -18, 78, phaseIndex >= 3 ? 'rgba(255,46,85,0.8)' : 'rgba(98,230,216,0.65)');
  for (const side of [-1, 1]) {
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.ellipse(side * 36, -18, 25, 13, side * -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#080511';
    ctx.beginPath();
    ctx.ellipse(side * 36, -18, 7, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}
