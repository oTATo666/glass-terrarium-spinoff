/**
 * Phase 2 新增 19 兵种的 2D 粗描边暗黑琉璃怪谈精绘挂载模块。
 * 统一使用 #090612 粗描边 + 多层线性/径向渐变 + 确定性 tick 动态部件，
 * 与 Phase 1 的 drawCharacterArt 坐标规范完全一致（原点在角色胸口，跨度约 ±28）。
 */

const INK = '#090612';

function setupStroke(ctx: CanvasRenderingContext2D, width = 3.2): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function vGrad(
  ctx: CanvasRenderingContext2D,
  yTop: number,
  yBottom: number,
  top: string,
  bottom: string,
): CanvasGradient {
  const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

function ellipseShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill: string | CanvasGradient,
  strokeWidth = 3.2,
): void {
  ctx.fillStyle = fill;
  setupStroke(ctx, strokeWidth);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function roundRectShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  strokeWidth = 3.2,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.fillStyle = fill;
  setupStroke(ctx, strokeWidth);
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
  ctx.fill();
  ctx.stroke();
}

function polygonShape(
  ctx: CanvasRenderingContext2D,
  points: readonly (readonly [number, number])[],
  fill: string | CanvasGradient,
  strokeWidth = 3.2,
): void {
  ctx.fillStyle = fill;
  setupStroke(ctx, strokeWidth);
  ctx.beginPath();
  for (const [px, py] of points) {
    if (px === points[0][0] && py === points[0][1]) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function glowingEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
): void {
  ctx.fillStyle = color;
  setupStroke(ctx, 2.2);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawA03Hound(ctx: CanvasRenderingContext2D, t: number): void {
  const step = Math.sin(t * 0.35) * 3;
  // 机械躯干
  roundRectShape(ctx, -16, -2, 34, 17, 7, vGrad(ctx, -2, 15, '#4a5a86', '#222a44'));
  // 背部芯片散热鳍
  for (let i = 0; i < 4; i += 1) {
    polygonShape(ctx, [[-11 + i * 6, -2], [-8 + i * 6, -12], [-5 + i * 6, -2]], '#62e6d8', 2.4);
  }
  // 四条机械腿
  for (const [i, lx] of [-12, -4, 8, 15].entries()) {
    const swing = i % 2 === 0 ? step : -step;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(lx, 11);
    ctx.lineTo(lx + swing, 23);
    ctx.stroke();
    ctx.strokeStyle = '#62e6d8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(lx, 11);
    ctx.lineTo(lx + swing, 22);
    ctx.stroke();
  }
  // 前倾头颅与獠牙
  polygonShape(ctx, [[12, -8], [27, -3], [25, 8], [13, 11]], vGrad(ctx, -8, 11, '#4a5a86', '#1f2740'));
  polygonShape(ctx, [[19, 7], [21, 15], [23, 7]], '#f4f7ff', 2);
  polygonShape(ctx, [[14, 7], [16, 14], [18, 7]], '#f4f7ff', 2);
  // 绯红复眼面罩
  roundRectShape(ctx, 16, -5, 10, 6, 2, '#ff2e55', 2.2);
  glowingEye(ctx, 21, -2, 2.2, 2.2, '#f4f7ff');
  // 系统天线
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(3, -6);
  ctx.lineTo(1, -21);
  ctx.stroke();
  const pulse = 0.6 + Math.sin(t * 0.3) * 0.4;
  ctx.fillStyle = `rgba(98, 230, 216, ${pulse.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(1, -22, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ellipseShape(ctx, 1, -22, 2.2, 2.2, '#e8fffb', 1.6);
}

function drawA04Arbiter(ctx: CanvasRenderingContext2D, t: number): void {
  const hover = Math.sin(t * 0.12) * 2.5;
  // 静音法环（背后）
  ctx.save();
  ctx.translate(0, -20 + hover);
  ctx.rotate(t * 0.03);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#62e6d8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0.2, Math.PI * 1.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 17, Math.PI * 1.75, Math.PI * 2 - 0.1);
  ctx.stroke();
  // 被划掉的扬声器徽记
  roundRectShape(ctx, -5, -3, 10, 6, 1.5, '#e8fffb', 1.8);
  ctx.strokeStyle = '#ff2e55';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-7, -6);
  ctx.lineTo(7, 6);
  ctx.stroke();
  ctx.restore();
  // 高耸肩兜帽法袍
  polygonShape(ctx, [[-7, -19], [7, -19], [21, 23], [-21, 23]], vGrad(ctx, -19, 23, '#4a3f78', '#1b1735'));
  polygonShape(ctx, [[0, -8], [9, 23], [-9, 23]], vGrad(ctx, -8, 23, '#2b2448', '#141128'), 2.2);
  // 兜帽与哑光面罩
  ellipseShape(ctx, 0, -19, 10, 11, vGrad(ctx, -29, -8, '#4a3f78', '#221c3c'));
  roundRectShape(ctx, -6, -22, 12, 9, 3, '#0f1f24', 2.2);
  glowingEye(ctx, -3, -17.5, 1.8, 1.8, '#62e6d8');
  glowingEye(ctx, 3, -17.5, 1.8, 1.8, '#62e6d8');
  // 静音短杖
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-18, 22);
  ctx.lineTo(-13, -4);
  ctx.stroke();
  // 声波被封印的横向短线
  for (let i = 0; i < 3; i += 1) {
    const w = 4 + i * 3;
    const y = -7 - i * 4 + hover * 0.4;
    ctx.strokeStyle = '#62e6d8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-13 - w, y);
    ctx.lineTo(-13 + w, y);
    ctx.stroke();
  }
}

function drawA06Executioner(ctx: CanvasRenderingContext2D, t: number): void {
  const cleave = Math.sin(t * 0.16) * 0.12;
  // 越界红界
  ctx.strokeStyle = 'rgba(255, 46, 85, 0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 24, 26, 5, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 重甲躯干
  polygonShape(ctx, [[-16, -8], [16, -8], [20, 22], [-20, 22]], vGrad(ctx, -8, 22, '#6b4a2a', '#2b1d14'));
  // 金色肩甲
  ellipseShape(ctx, -18, -8, 8, 7, vGrad(ctx, -15, -1, '#ffd166', '#a3721f'));
  ellipseShape(ctx, 18, -8, 8, 7, vGrad(ctx, -15, -1, '#ffd166', '#a3721f'));
  // 胸甲红线
  ctx.strokeStyle = '#ff2e55';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-8, 2);
  ctx.lineTo(8, 2);
  ctx.moveTo(0, -4);
  ctx.lineTo(0, 14);
  ctx.stroke();
  // 头盔与单眼面甲
  ellipseShape(ctx, 0, -17, 9, 9.5, vGrad(ctx, -27, -8, '#6b4a2a', '#33231a'));
  polygonShape(ctx, [[-9, -19], [9, -19], [5, -12], [-5, -12]], '#ffd166', 2.2);
  glowingEye(ctx, 0, -16, 3.2, 2.4, '#ff2e55');
  // 长柄处刑戟
  ctx.save();
  ctx.translate(16, 2);
  ctx.rotate(cleave);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(2, 24);
  ctx.lineTo(8, -30);
  ctx.stroke();
  ctx.strokeStyle = '#b8862a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(2, 24);
  ctx.lineTo(8, -30);
  ctx.stroke();
  polygonShape(ctx, [[7, -31], [22, -26], [12, -17], [8, -21]], vGrad(ctx, -31, -17, '#ffd166', '#ff2e55'));
  ctx.restore();
}

function drawB02Soldier(ctx: CanvasRenderingContext2D, t: number): void {
  const readGlow = 0.55 + Math.sin(t * 0.25) * 0.45;
  // 背后三枚存档卡带
  for (let i = 0; i < 3; i += 1) {
    roundRectShape(ctx, -20 - i * 2, -14 + i * 7, 9, 13, 2, '#245e6e', 2.2);
    ctx.fillStyle = '#62e6d8';
    ctx.fillRect(-18 - i * 2, -11 + i * 7, 5, 2);
  }
  // 读档光环
  ctx.save();
  ctx.translate(0, -28);
  ctx.rotate(t * 0.05);
  ctx.strokeStyle = `rgba(98, 230, 216, ${readGlow.toFixed(2)})`;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0.2, Math.PI * 1.45);
  ctx.stroke();
  ctx.restore();
  // 躯干与双腿
  roundRectShape(ctx, -11, -6, 22, 20, 5, vGrad(ctx, -6, 14, '#40548f', '#1b2542'));
  roundRectShape(ctx, -9, 13, 7, 13, 2, '#27345c', 2.6);
  roundRectShape(ctx, 2, 13, 7, 13, 2, '#27345c', 2.6);
  // 头盔 + 存档盘
  ellipseShape(ctx, 0, -16, 10, 10, vGrad(ctx, -26, -6, '#40548f', '#202b4c'));
  ellipseShape(ctx, 0, -16, 5.5, 5.5, '#62e6d8', 2.2);
  ellipseShape(ctx, 0, -16, 2.2, 2.2, '#f4f7ff', 1.4);
  // 短刃
  ctx.save();
  ctx.translate(11, 2);
  ctx.rotate(-0.4 + Math.sin(t * 0.3) * 0.12);
  polygonShape(ctx, [[0, -2], [15, -8], [17, -4], [2, 5]], vGrad(ctx, -8, 5, '#f4f7ff', '#7f8db8'), 2.6);
  ctx.restore();
  // 面部护目缝
  roundRectShape(ctx, -6, -19, 12, 4, 2, '#ffd166', 2);
}

function drawB03Creditor(ctx: CanvasRenderingContext2D, t: number): void {
  const sand = (t * 1.4) % 8;
  // 高礼帽
  roundRectShape(ctx, -9, -32, 18, 12, 2, vGrad(ctx, -32, -20, '#4c3a78', '#241a3c'));
  roundRectShape(ctx, -14, -21, 28, 4, 2, '#ffd166', 2.4);
  // 瘦高风衣
  polygonShape(ctx, [[-8, -18], [8, -18], [21, 24], [-21, 24]], vGrad(ctx, -18, 24, '#4c3a78', '#1a1430'));
  polygonShape(ctx, [[0, -6], [8, 24], [-8, 24]], '#2c2148', 2.2);
  // 风衣纽扣与债契
  for (let i = 0; i < 3; i += 1) {
    ellipseShape(ctx, 0, 2 + i * 6, 1.6, 1.6, '#ffd166', 1.2);
  }
  roundRectShape(ctx, -17, 0, 9, 12, 1.5, '#f4f7ff', 2);
  ctx.strokeStyle = '#ff2e55';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-15, 3);
  ctx.lineTo(-10, 3);
  ctx.moveTo(-15, 6);
  ctx.lineTo(-11, 6);
  ctx.moveTo(-15, 9);
  ctx.lineTo(-10, 9);
  ctx.stroke();
  // 脸与单边金瞳
  ellipseShape(ctx, 0, -19, 7.5, 7.5, vGrad(ctx, -27, -12, '#6b5a9b', '#2c2148'));
  glowingEye(ctx, -3, -20, 2.2, 1.6, '#ffd166');
  glowingEye(ctx, 3, -20, 2.2, 1.6, '#ff2e55');
  // 手提沙漏
  ctx.save();
  ctx.translate(17, 8);
  ctx.rotate(Math.sin(t * 0.1) * 0.18);
  polygonShape(ctx, [[-5, -10], [5, -10], [1, 0], [5, 10], [-5, 10], [-1, 0]], vGrad(ctx, -10, 10, '#2c2148', '#120d24'), 2.6);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-3, -8, 6, Math.max(1, 4 - sand * 0.4));
  ctx.fillRect(-3, 4 + sand * 0.3, 6, Math.max(1, 4 - sand * 0.3));
  ctx.fillStyle = '#f4f7ff';
  ctx.fillRect(-0.6, -1 + (sand % 3), 1.2, 3);
  ctx.restore();
}

function drawC06Scarecrow(ctx: CanvasRenderingContext2D, t: number): void {
  const sway = Math.sin(t * 0.14) * 0.1;
  // 背景替身草偶丝线光环
  ctx.save();
  ctx.translate(0, -22);
  ctx.rotate(t * 0.04);
  ctx.strokeStyle = 'rgba(167, 139, 250, 0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // 十字木架
  ctx.strokeStyle = INK;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(0, 25);
  ctx.moveTo(-22, -6);
  ctx.lineTo(22, -6);
  ctx.stroke();
  ctx.strokeStyle = '#a07a3a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(0, 25);
  ctx.moveTo(-22, -6);
  ctx.lineTo(22, -6);
  ctx.stroke();
  // 破布躯干
  polygonShape(ctx, [[-11, -8], [11, -8], [15, 18], [-15, 18]], vGrad(ctx, -8, 18, '#5c4335', '#2a1e18'));
  polygonShape(ctx, [[-9, 4], [9, 4], [7, 17], [-7, 17]], '#3a2a24', 2);
  // 稻草手脚
  for (let i = 0; i < 4; i += 1) {
    ctx.strokeStyle = '#d9b26a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo((i % 2 === 0 ? -19 : 19), -6);
    ctx.lineTo((i % 2 === 0 ? -27 : 27), -11 + i * 3 + Math.sin(t * 0.2 + i) * 1.4);
    ctx.stroke();
  }
  // 歪草帽
  ctx.save();
  ctx.translate(0, -23);
  ctx.rotate(-0.14 + sway);
  polygonShape(ctx, [[-14, 2], [14, 2], [8, -5], [-8, -5]], vGrad(ctx, -5, 2, '#d9b26a', '#8f6b2a'));
  polygonShape(ctx, [[-7, -5], [7, -5], [5, -12], [-5, -12]], '#a07a3a', 2.4);
  roundRectShape(ctx, -6, -8, 12, 3, 1, '#ff2e55', 1.4);
  ctx.restore();
  // 麻布头与缝线眼
  ellipseShape(ctx, 0, -14, 9, 8.5, vGrad(ctx, -22, -6, '#d9b26a', '#8f6b2a'));
  ctx.strokeStyle = '#3a2a24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-7, -18);
  ctx.lineTo(7, -10);
  ctx.moveTo(-7, -10);
  ctx.lineTo(7, -18);
  ctx.stroke();
  glowingEye(ctx, -4, -14, 1.6, 1.6, '#a78bfa');
  glowingEye(ctx, 4, -14, 1.6, 1.6, '#a78bfa');
  // 胸口绯红稻草结
  ellipseShape(ctx, 0, 7, 3.5, 3.5, '#ff2e55', 2);
}

function drawD03GiftBox(ctx: CanvasRenderingContext2D, t: number): void {
  const lid = Math.sin(t * 0.16) * 2.2;
  // 底部小爪
  for (const side of [-1, 1]) {
    polygonShape(ctx, [[side * 12, 16], [side * 19, 23], [side * 8, 21]], '#ffd166', 2.6);
  }
  // 礼盒主体（人皮）
  roundRectShape(ctx, -16, -4, 32, 23, 4, vGrad(ctx, -4, 19, '#ff2e55', '#6b1226'));
  // 正面竖缎带
  roundRectShape(ctx, -4, -4, 8, 23, 1, vGrad(ctx, -4, 19, '#ffd166', '#a3721f'), 2.4);
  // 盒盖缝隙的双眼与牙齿
  roundRectShape(ctx, -15, -2, 30, 10, 2, '#120a12', 2.4);
  glowingEye(ctx, -7, 3, 3, 2.4, '#f4f7ff');
  glowingEye(ctx, 7, 3, 3, 2.4, '#f4f7ff');
  ctx.fillStyle = '#f4f7ff';
  for (let i = 0; i < 5; i += 1) {
    polygonShape(ctx, [[-10 + i * 5, 9], [-7 + i * 5, 9], [-8.5 + i * 5, 13]], '#f4f7ff', 1.4);
  }
  // 盒盖（上下浮动）
  roundRectShape(ctx, -19, -15 + lid, 38, 11, 3, vGrad(ctx, -15, -4, '#ff2e55', '#8f1630'));
  // 金色蝴蝶结
  ellipseShape(ctx, -8, -14 + lid, 7, 5, '#ffd166', 2.4);
  ellipseShape(ctx, 8, -14 + lid, 7, 5, '#ffd166', 2.4);
  ellipseShape(ctx, 0, -13 + lid, 4, 4, '#ff2e55', 2.2);
  // 紫色禁锢雾
  const fog = 0.25 + Math.sin(t * 0.2) * 0.15;
  ctx.fillStyle = `rgba(167, 139, 250, ${Math.max(0.08, fog).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 14, 20, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawD04Sniper(ctx: CanvasRenderingContext2D, t: number): void {
  const aim = Math.sin(t * 0.1) * 0.04;
  // 斗篷躯干（半跪）
  polygonShape(ctx, [[-13, -12], [8, -12], [14, 18], [-22, 22]], vGrad(ctx, -12, 22, '#4c3f86', '#1c1636'));
  polygonShape(ctx, [[-15, 10], [-4, 10], [-2, 23], [-22, 22]], '#2a2448', 2.4);
  // 头部与瞄准目镜
  ellipseShape(ctx, -2, -20, 9, 9, vGrad(ctx, -29, -11, '#5c4f9e', '#262042'));
  roundRectShape(ctx, -1, -23, 13, 6, 2, '#62e6d8', 2.2);
  glowingEye(ctx, 6, -20, 2.2, 1.6, '#ff2e55');
  // 超长狙击枪
  ctx.save();
  ctx.translate(2, 0);
  ctx.rotate(-0.08 + aim);
  roundRectShape(ctx, -22, -5, 50, 8, 3, vGrad(ctx, -5, 3, '#3a3566', '#161226'), 3);
  roundRectShape(ctx, 22, -8, 16, 13, 3, vGrad(ctx, -8, 5, '#62e6d8', '#1f7a82'), 2.8);
  // 枪口高维裂隙环
  ctx.save();
  ctx.translate(40, -1);
  ctx.rotate(t * 0.12);
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 5, 11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#f4f7ff';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.4, 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // 青色瞄准镜
  roundRectShape(ctx, 0, -13, 16, 6, 2, '#62e6d8', 2.2);
  glowingEye(ctx, 14, -10, 2, 2, '#f4f7ff');
  ctx.restore();
}

function drawD05Inverter(ctx: CanvasRenderingContext2D, t: number): void {
  const spin = t * 0.05;
  // 因果天平双环
  ctx.save();
  ctx.translate(0, -25);
  ctx.rotate(spin);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#62e6d8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0.2, Math.PI * 0.85);
  ctx.arc(0, 0, 14, Math.PI * 1.2, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(0, -25);
  ctx.rotate(-spin * 1.4);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(4, -7);
  ctx.lineTo(-4, -7);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(4, 7);
  ctx.lineTo(-4, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 倒三角斗篷
  polygonShape(ctx, [[-10, -16], [10, -16], [21, 23], [-21, 23]], vGrad(ctx, -16, 23, '#2a6e68', '#102826'));
  polygonShape(ctx, [[0, -7], [10, 23], [-10, 23]], vGrad(ctx, -7, 23, '#173d3b', '#0a1a19'), 2.2);
  // 上下反向箭头纹
  ctx.strokeStyle = '#f4f7ff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-4, 2);
  ctx.lineTo(-4, 14);
  ctx.moveTo(-7, 5);
  ctx.lineTo(-4, 1);
  ctx.lineTo(-1, 5);
  ctx.moveTo(4, 14);
  ctx.lineTo(4, 2);
  ctx.moveTo(1, 11);
  ctx.lineTo(4, 15);
  ctx.lineTo(7, 11);
  ctx.stroke();
  // 头部
  ellipseShape(ctx, 0, -18, 8, 8, vGrad(ctx, -26, -10, '#3a8f88', '#173d3b'));
  glowingEye(ctx, -3, -18, 2, 1.8, '#62e6d8');
  glowingEye(ctx, 3, -18, 2, 1.8, '#ffd166');
}

function drawD06Hammer(ctx: CanvasRenderingContext2D, t: number): void {
  const lift = Math.sin(t * 0.12) * 0.08;
  // 重甲躯干
  roundRectShape(ctx, -16, -10, 32, 27, 7, vGrad(ctx, -10, 17, '#8f2f2f', '#3a1414'));
  // 胸甲橙红裂纹
  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.lineTo(-3, 2);
  ctx.lineTo(-7, 7);
  ctx.moveTo(5, -5);
  ctx.lineTo(8, 3);
  ctx.lineTo(3, 8);
  ctx.stroke();
  // 双肩
  ellipseShape(ctx, -19, -8, 8, 7, vGrad(ctx, -15, -1, '#3a425c', '#1c2233'));
  ellipseShape(ctx, 19, -8, 8, 7, vGrad(ctx, -15, -1, '#3a425c', '#1c2233'));
  // 头盔与金色面栅
  ellipseShape(ctx, 0, -19, 9, 9, vGrad(ctx, -28, -10, '#8f2f2f', '#3a1414'));
  for (let i = 0; i < 3; i += 1) {
    roundRectShape(ctx, -6, -22 + i * 3.4, 12, 2, 1, '#ffd166', 1.4);
  }
  // 概念巨锤
  ctx.save();
  ctx.translate(2, 0);
  ctx.rotate(-0.32 + lift);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(8, 14);
  ctx.lineTo(18, -24);
  ctx.stroke();
  ctx.strokeStyle = '#b8862a';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(8, 14);
  ctx.lineTo(18, -24);
  ctx.stroke();
  roundRectShape(ctx, 2, -39, 32, 18, 5, vGrad(ctx, -39, -21, '#f4f7ff', '#5a607a'), 3.4);
  roundRectShape(ctx, 8, -35, 20, 10, 3, vGrad(ctx, -35, -25, '#ff8a3d', '#8f2f2f'), 2.2);
  // 金色概念符文
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(13, -30);
  ctx.lineTo(23, -30);
  ctx.moveTo(18, -33);
  ctx.lineTo(18, -27);
  ctx.stroke();
  ctx.restore();
}

function drawE03Door(ctx: CanvasRenderingContext2D, t: number): void {
  const pulse = 0.55 + Math.sin(t * 0.18) * 0.35;
  // 青符文光晕
  ctx.fillStyle = `rgba(98, 230, 216, ${(pulse * 0.22).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  // 木门主体
  roundRectShape(ctx, -16, -28, 32, 53, 4, vGrad(ctx, -28, 25, '#725034', '#2a1c12'), 3.6);
  // 门板木纹
  ctx.strokeStyle = '#3a2618';
  ctx.lineWidth = 1.8;
  for (const x of [-9, 0, 9]) {
    ctx.beginPath();
    ctx.moveTo(x, -25);
    ctx.lineTo(x, 22);
    ctx.stroke();
  }
  // 青色门缝符文
  ctx.fillStyle = `rgba(98, 230, 216, ${pulse.toFixed(2)})`;
  for (let i = 0; i < 5; i += 1) {
    roundRectShape(ctx, -2, -20 + i * 9, 4, 4, 1, '#62e6d8', 1.4);
  }
  // 金色门环双瞳
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(side * 7.5, -4, 4.6, 0, Math.PI * 2);
    ctx.stroke();
    glowingEye(ctx, side * 7.5, -4, 2.2, 2.2, '#ff2e55');
  }
  // 门轴金饰
  roundRectShape(ctx, -19, -22, 5, 9, 1.5, '#ffd166', 2);
  roundRectShape(ctx, -19, 10, 5, 9, 1.5, '#ffd166', 2);
  // 底部门槛与裂纹
  roundRectShape(ctx, -20, 22, 40, 5, 2, '#4a3222', 2.8);
}

function drawE06Watch(ctx: CanvasRenderingContext2D, t: number): void {
  const jitter = Math.sin(t * 0.5) * 1.4;
  // 垂落表链
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(3, 17);
  ctx.quadraticCurveTo(15, 21, 12 + jitter, 28);
  ctx.stroke();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(3, 17);
  ctx.quadraticCurveTo(15, 21, 12 + jitter, 28);
  ctx.stroke();
  // 表冠
  roundRectShape(ctx, -5, -32, 10, 7, 2, '#ffd166', 2.6);
  // 表壳
  ellipseShape(ctx, 0, 0, 21, 21, vGrad(ctx, -21, 21, '#5a3d86', '#231636'), 3.8);
  ellipseShape(ctx, 0, 0, 15, 15, vGrad(ctx, -15, 15, '#1c1430', '#0d0820'), 2.8);
  // 错乱表针
  ctx.strokeStyle = '#62e6d8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-9, -7 + jitter);
  ctx.stroke();
  ctx.strokeStyle = '#ff2e55';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, -5);
  ctx.stroke();
  // 碎裂表镜后的绯红竖瞳
  ellipseShape(ctx, 0, 0, 3.4, 9, '#ff2e55', 2);
  ellipseShape(ctx, 0, 0, 1.2, 4, '#f4f7ff', 1);
  // 表镜裂纹
  ctx.strokeStyle = 'rgba(244, 247, 255, 0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-12, -8);
  ctx.lineTo(-4, -3);
  ctx.lineTo(-7, 4);
  ctx.moveTo(12, 8);
  ctx.lineTo(5, 4);
  ctx.stroke();
  // 坏档方块
  ctx.fillStyle = 'rgba(167, 139, 250, 0.8)';
  ctx.fillRect(-20 + jitter, 14, 5, 5);
  ctx.fillStyle = 'rgba(98, 230, 216, 0.8)';
  ctx.fillRect(17, -18 - jitter, 4, 4);
}

function drawB05Echo(ctx: CanvasRenderingContext2D, t: number): void {
  const phase = (Math.sin(t * 0.16) + 1) / 2;
  // 平行残影（延迟偏移）
  ctx.save();
  ctx.translate(-12 - phase * 5, 2);
  ctx.globalAlpha = 0.4 + phase * 0.2;
  polygonShape(ctx, [[-7, -16], [7, -16], [13, 21], [-13, 21]], vGrad(ctx, -16, 21, '#a78bfa', '#4c2f92'), 2.6);
  ellipseShape(ctx, 0, -20, 7.5, 7.5, '#6440a8', 2.6);
  glowingEye(ctx, -2.5, -20, 1.6, 1.4, '#f4f7ff');
  glowingEye(ctx, 2.5, -20, 1.6, 1.4, '#f4f7ff');
  ctx.restore();
  // 主投影
  polygonShape(ctx, [[-8, -15], [8, -15], [15, 22], [-15, 22]], vGrad(ctx, -15, 22, '#62e6d8', '#1f5c6b'));
  polygonShape(ctx, [[0, -5], [8, 22], [-8, 22]], vGrad(ctx, -5, 22, '#24757e', '#14323e'), 2.2);
  ellipseShape(ctx, 0, -19, 8, 8, vGrad(ctx, -27, -11, '#8ff4ea', '#2b8e94'));
  glowingEye(ctx, -3, -19, 2, 1.6, '#a78bfa');
  glowingEye(ctx, 3, -19, 2, 1.6, '#a78bfa');
  // 胸前时间线裂缝
  ctx.strokeStyle = '#f4f7ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, -6);
  ctx.lineTo(3, 2);
  ctx.lineTo(-3, 7);
  ctx.lineTo(2, 15);
  ctx.stroke();
  // 漂浮粒子
  for (let i = 0; i < 3; i += 1) {
    const py = -24 + ((t * 1.2 + i * 11) % 46);
    ellipseShape(ctx, 14 + i * 3, py, 1.4, 1.4, 'rgba(98, 230, 216, 0.75)', 1);
  }
}

function drawB06Parasite(ctx: CanvasRenderingContext2D, t: number): void {
  const breathe = 1 + Math.sin(t * 0.2) * 0.06;
  // 底座存档水晶
  polygonShape(ctx, [[-13, 12], [13, 12], [9, 24], [-9, 24]], vGrad(ctx, 12, 24, '#2a3350', '#141a2c'));
  polygonShape(ctx, [[0, 11], [6, 18], [0, 23], [-6, 18]], '#62e6d8', 2.2);
  // 紫色孢子触须
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 4; i += 1) {
    const x = -15 + i * 10;
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.quadraticCurveTo(x + Math.sin(t * 0.2 + i) * 5, 4, x - 4 + i * 3, -2);
    ctx.stroke();
  }
  // 菌柄
  roundRectShape(ctx, -6, -5, 12, 18, 4, vGrad(ctx, -5, 13, '#2f6b3a', '#173a20'));
  // 菌盖
  ctx.save();
  ctx.translate(0, -6);
  ctx.scale(breathe, breathe);
  ctx.fillStyle = vGrad(ctx, -22, 4, '#3d8a4c', '#173a20');
  setupStroke(ctx, 3.4);
  ctx.beginPath();
  ctx.ellipse(0, -6, 19, 13, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 发光孢子斑
  for (const [sx, sy, sr] of [[-9, -10, 3], [0, -14, 4], [9, -9, 3]]) {
    ellipseShape(ctx, sx, sy, sr, sr, '#62e6d8', 1.8);
  }
  ctx.restore();
  // 上升孢子
  for (let i = 0; i < 3; i += 1) {
    const py = -20 - ((t * 1.6 + i * 9) % 14);
    glowingEye(ctx, -8 + i * 8, py, 1.6, 1.6, 'rgba(98, 230, 216, 0.85)');
  }
}

function drawC01MimicHuman(ctx: CanvasRenderingContext2D, t: number): void {
  const twitch = Math.sin(t * 0.3) * 0.05;
  // 连帽躯干
  polygonShape(ctx, [[-13, -10], [13, -10], [17, 23], [-17, 23]], vGrad(ctx, -10, 23, '#8893a3', '#3a4252'));
  // 手臂与袖中短刃
  ctx.save();
  ctx.translate(13, 2);
  ctx.rotate(twitch);
  polygonShape(ctx, [[0, -3], [6, 16], [1, 18], [-4, 2]], '#5a6370', 2.8);
  polygonShape(ctx, [[2, 14], [6, 28], [1, 27], [-2, 16]], '#f4f7ff', 2.2);
  ctx.restore();
  // 兜帽
  ellipseShape(ctx, 0, -18, 12, 13, vGrad(ctx, -31, -6, '#8893a3', '#4a5262'), 3.4);
  // 歪斜面罩（伪人真容缝隙）
  polygonShape(ctx, [[-8, -23], [8, -21], [7, -10], [-6, -11]], '#f4f7ff', 2.4);
  glowingEye(ctx, -3.5, -18, 2.4, 3.2, '#ff2e55');
  glowingEye(ctx, 3.5, -16, 1.4, 1.8, '#232a3a');
  ctx.strokeStyle = '#a78bfa';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5, -12);
  ctx.lineTo(5, -11);
  ctx.stroke();
  // 拉链裂口
  ctx.strokeStyle = '#232a3a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(0, 16);
  ctx.stroke();
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-2.5, 0 + i * 4);
    ctx.lineTo(2.5, 0 + i * 4);
    ctx.stroke();
  }
}

function drawC05Nurse(ctx: CanvasRenderingContext2D, t: number): void {
  const drip = (t * 0.6) % 12;
  // 背后输液管触手
  ctx.strokeStyle = '#1f6b45';
  ctx.lineWidth = 3;
  for (let i = 0; i < 2; i += 1) {
    const dir = i === 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(dir * 10, 0);
    ctx.quadraticCurveTo(dir * (26 + Math.sin(t * 0.15) * 3), -8, dir * 22, 12);
    ctx.stroke();
  }
  // 护士裙
  polygonShape(ctx, [[-10, -8], [10, -8], [19, 23], [-19, 23]], vGrad(ctx, -8, 23, '#e8eef8', '#8f9dbb'));
  // 染血围裙
  polygonShape(ctx, [[-6, 2], [6, 2], [9, 22], [-9, 22]], '#ff2e55', 2);
  // 头部与护士帽
  ellipseShape(ctx, 0, -17, 8.5, 8.5, vGrad(ctx, -25, -9, '#e8eef8', '#a8b6cf'));
  roundRectShape(ctx, -8, -27, 16, 8, 2, '#f4f7ff', 2.4);
  roundRectShape(ctx, -1.5, -26, 3, 6, 0.5, '#ff2e55', 1.2);
  roundRectShape(ctx, -4, -24, 8, 3, 0.5, '#ff2e55', 1.2);
  glowingEye(ctx, -3, -16, 2, 2, '#5cff9d');
  glowingEye(ctx, 3, -16, 2, 2, '#5cff9d');
  // 微笑血迹
  ctx.strokeStyle = '#ff2e55';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -13, 4, 0.2, Math.PI - 0.2);
  ctx.stroke();
  // 巨型针筒
  ctx.save();
  ctx.translate(16, -2);
  ctx.rotate(0.22);
  roundRectShape(ctx, -5, -18, 10, 26, 2, vGrad(ctx, -18, 8, '#f4f7ff', '#9aa8c4'), 3);
  ctx.fillStyle = '#5cff9d';
  ctx.fillRect(-3.4, -4, 6.8, 11);
  roundRectShape(ctx, -6.5, -22, 13, 5, 1.5, '#ff2e55', 2.2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(0, 21);
  ctx.stroke();
  ctx.strokeStyle = '#1f6b45';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(0, 21);
  ctx.stroke();
  ellipseShape(ctx, 0, 22 + drip * 0.5, 1.8, 1.8, '#5cff9d', 1);
  ctx.restore();
}

function drawE01InkBlob(ctx: CanvasRenderingContext2D, t: number): void {
  const wobble = Math.sin(t * 0.2) * 2.2;
  // 溢出墨滩
  ctx.fillStyle = 'rgba(42, 28, 74, 0.75)';
  ctx.beginPath();
  ctx.ellipse(0, 19, 27 + wobble, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  // 墨团主体（不规则 blob）
  ctx.fillStyle = vGrad(ctx, -24, 20, '#6a3fb8', '#1d1236');
  setupStroke(ctx, 3.6);
  ctx.beginPath();
  ctx.moveTo(-23, 14);
  ctx.bezierCurveTo(-28, -6, -14, -25, -2, -22);
  ctx.bezierCurveTo(12, -28, 27, -10, 22, 8);
  ctx.bezierCurveTo(26, 18, 12, 23, -2, 20);
  ctx.bezierCurveTo(-10, 24, -20, 22, -23, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 滴落触须
  for (let i = 0; i < 4; i += 1) {
    const x = -16 + i * 11;
    const len = 5 + Math.abs(Math.sin(t * 0.18 + i)) * 5;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, 19);
    ctx.lineTo(x, 20 + len);
    ctx.stroke();
    ctx.strokeStyle = '#4c2e86';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, 19);
    ctx.lineTo(x, 20 + len);
    ctx.stroke();
  }
  // 多只白眼
  for (const [ex, ey, er] of [[-9, -8, 4.2], [8, -11, 3.4], [1, 2, 5], [14, 3, 3]]) {
    ellipseShape(ctx, ex, ey, er, er * 1.15, '#f4f7ff', 2.4);
    ellipseShape(ctx, ex + Math.sin(t * 0.14) * 1.2, ey, er * 0.38, er * 0.5, '#1d1236', 1);
  }
  // 青色涂改条纹
  ctx.fillStyle = 'rgba(98, 230, 216, 0.75)';
  ctx.fillRect(-18, 6, 14, 2.4);
  ctx.fillRect(6, -3, 11, 2);
  ctx.fillStyle = 'rgba(255, 46, 85, 0.85)';
  ctx.fillRect(-4, 12, 10, 2.2);
}

function drawE04Chime(ctx: CanvasRenderingContext2D, t: number): void {
  const swing = Math.sin(t * 0.18) * 0.12;
  // 顶部挂绳与横梁
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(0, -24);
  ctx.stroke();
  roundRectShape(ctx, -17, -26, 34, 5, 2, vGrad(ctx, -26, -21, '#ffd166', '#8f6b2a'), 2.6);
  // 三串风铃
  for (let i = 0; i < 3; i += 1) {
    const x = -12 + i * 12;
    const len = 10 + (i === 1 ? 8 : 0);
    ctx.save();
    ctx.translate(x, -21);
    ctx.rotate(swing * (i - 1));
    ctx.strokeStyle = '#62e6d8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, len);
    ctx.stroke();
    // 玻璃铃身
    polygonShape(ctx, [[-6, len], [6, len], [4, len + 11], [-4, len + 11]], vGrad(ctx, len, len + 11, '#ffd166', '#8f6b2a'), 2.6);
    // 裂纹
    ctx.strokeStyle = '#ff2e55';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, len + 2);
    ctx.lineTo(1, len + 6);
    ctx.lineTo(-1, len + 9);
    ctx.stroke();
    // 铃舌
    ellipseShape(ctx, 0, len + 12, 2.2, 2.2, '#f4f7ff', 1.6);
    ctx.restore();
  }
  // 声波环
  const waveR = 8 + ((t * 0.9) % 16);
  ctx.strokeStyle = `rgba(98, 230, 216, ${Math.max(0, 0.8 - waveR / 26).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -4, waveR, 0, Math.PI * 2);
  ctx.stroke();
  // 坠落碎玻璃
  ctx.fillStyle = '#f4f7ff';
  polygonShape(ctx, [[17, 6], [21, 9], [18, 13]], '#f4f7ff', 1.6);
  polygonShape(ctx, [[-21, 10], [-17, 12], [-19, 17]], '#62e6d8', 1.6);
}

function drawE05Prism(ctx: CanvasRenderingContext2D, t: number): void {
  const swap = Math.sin(t * 0.12);
  // 三张棱面（紫 / 青 / 红）叠合
  ctx.save();
  ctx.translate(-8 + swap * 3, -2);
  polygonShape(ctx, [[-8, -15], [6, -18], [10, 20], [-8, 22]], vGrad(ctx, -18, 22, '#6440a8', '#2a174a'), 3);
  glowingEye(ctx, 1, -8, 2.2, 1.8, '#ffd166');
  ctx.restore();
  ctx.save();
  ctx.translate(8 - swap * 3, -1);
  polygonShape(ctx, [[-6, -18], [9, -14], [8, 21], [-9, 20]], vGrad(ctx, -18, 21, '#62e6d8', '#1f5c66'), 3);
  glowingEye(ctx, 1, -7, 2.2, 1.8, '#f4f7ff');
  ctx.restore();
  ctx.save();
  ctx.translate(0, 2 + swap * 1.5);
  polygonShape(ctx, [[-9, -14], [9, -15], [12, 21], [-11, 22]], vGrad(ctx, -15, 22, '#ff2e55', '#5c1222'), 3.2);
  // 中央棱面三只错位眼
  glowingEye(ctx, -4, -6, 2.2, 2, '#ffd166');
  glowingEye(ctx, 4, -6, 2.2, 2, '#ffd166');
  glowingEye(ctx, 0, 3, 3, 2.4, '#f4f7ff');
  // 金色棱线
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(0, 21);
  ctx.stroke();
  ctx.restore();
}

interface Phase2DrawContext {
  readonly tick: number;
}

const PHASE2_DRAWERS: Readonly<
  Record<string, (ctx: CanvasRenderingContext2D, t: number) => void>
> = {
  A03: drawA03Hound,
  A04: drawA04Arbiter,
  A06: drawA06Executioner,
  B02: drawB02Soldier,
  B03: drawB03Creditor,
  C06: drawC06Scarecrow,
  D03: drawD03GiftBox,
  D04: drawD04Sniper,
  D05: drawD05Inverter,
  D06: drawD06Hammer,
  E03: drawE03Door,
  E06: drawE06Watch,
  B05: drawB05Echo,
  B06: drawB06Parasite,
  C01: drawC01MimicHuman,
  C05: drawC05Nurse,
  E01: drawE01InkBlob,
  E04: drawE04Chime,
  E05: drawE05Prism,
};

/** 判断某个 unitId 是否属于 Phase 2 新增 19 兵种精绘模型 */
export function hasPhase2CharacterArt(unitId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PHASE2_DRAWERS, unitId);
}

/**
 * 在已变换到角色局部坐标的 Canvas 2D 上下文上绘制 Phase 2 兵种；
 * 命中对应兵种返回 true，否则返回 false 交由旧引擎兜底。
 */
export function drawPhase2CharacterArt(
  ctx: CanvasRenderingContext2D,
  unitId: string,
  drawCtx: Phase2DrawContext,
): boolean {
  const drawer = PHASE2_DRAWERS[unitId];
  if (!drawer) return false;
  drawer(ctx, drawCtx.tick);
  return true;
}
