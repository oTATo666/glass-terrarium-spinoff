import type { PixelSpriteSpec } from '@/types';
import { getPixelSprite } from '@/data';

/** Phase 1.5 暗调蓝紫玻璃温室 × 绯红故障像素风配色常量 */
export const PIXEL_UI_COLORS = {
  bgOuter: '#0b0a18',
  bgMid: '#15132b',
  bgPanel: '#1d1838',
  bgDeep: '#07060f',
  cyan: '#62e6d8',
  cyanDim: '#2a8f8a',
  crimson: '#ff2e55',
  crimsonDim: '#8f1630',
  gold: '#ffd166',
  goldDim: '#b8862a',
  purple: '#a78bfa',
  purpleDim: '#6d4bd6',
  text: '#e8f1ff',
  textDim: '#9aa3c7',
  textMuted: '#6d7299',
} as const;

/** 像素风等宽数字字体栈（中文回退到系统黑体） */
export const PIXEL_FONT_FAMILY =
  "'Microsoft YaHei', 'PingFang SC', ui-monospace, 'Cascadia Mono', 'Consolas', monospace";

/** 缺省占位图标（8 × 8）：无点阵资源时的像素问号方块 */
const PLACEHOLDER_ICON: readonly string[] = [
  '.TTTTTT.',
  'TGGGGGGT',
  'TGG..GGT',
  'TGG.GG.T',
  'TGG.GG.T',
  'TGG..GGT',
  'TGG.GG.T',
  'TGG..GGT',
];

const PLACEHOLDER_COLORS: Readonly<Record<string, string>> = {
  T: PIXEL_UI_COLORS.cyan,
  G: PIXEL_UI_COLORS.gold,
};

/**
 * 将 PixelSpriteSpec 的指定帧绘制到 <canvas>：
 * - 禁用平滑（imageSmoothingEnabled = false）并设置 image-rendering: pixelated；
 * - frameIndex 自动按帧数取模；useHitPalette 为 true 且存在 hitPalette 时切换受击配色。
 */
export function drawPixelSpriteToCanvas(
  canvas: HTMLCanvasElement,
  spec: PixelSpriteSpec,
  frameIndex: number,
  scale: number,
  useHitPalette = false,
): void {
  const safeScale = Number.isFinite(scale) ? Math.max(1, Math.floor(scale)) : 1;
  const width = Math.max(1, Math.floor(spec.width));
  const height = Math.max(1, Math.floor(spec.height));
  canvas.width = width * safeScale;
  canvas.height = height * safeScale;
  canvas.style.setProperty('image-rendering', 'pixelated');

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (spec.frames.length === 0) return;
  const rawFrame = Number.isFinite(frameIndex) ? Math.floor(frameIndex) : 0;
  const normalizedFrame = ((rawFrame % spec.frames.length) + spec.frames.length) % spec.frames.length;
  const frame = spec.frames[normalizedFrame];
  const palette = useHitPalette && spec.hitPalette ? spec.hitPalette : spec.palette;

  for (let y = 0; y < height; y += 1) {
    const row = frame[y];
    if (row === undefined) continue;
    for (let x = 0; x < width; x += 1) {
      const ch = row[x];
      if (ch === undefined || ch === '.') continue;
      const color = palette[ch] ?? spec.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * safeScale, y * safeScale, safeScale, safeScale);
    }
  }
}

/**
 * 按 spriteId 创建像素小头像 <canvas>：
 * 命中 PIXEL_SPRITE_MAP 时绘制第 0 帧；未命中时绘制像素问号占位块。
 */
export function createPixelIconCanvas(spriteId: string, scale = 2): HTMLCanvasElement {
  const safeScale = Number.isFinite(scale) ? Math.max(1, Math.floor(scale)) : 2;
  const canvas = document.createElement('canvas');
  canvas.style.setProperty('image-rendering', 'pixelated');
  canvas.style.display = 'block';
  canvas.style.flex = 'none';

  const spec = getPixelSprite(spriteId);
  if (spec) {
    drawPixelSpriteToCanvas(canvas, spec, 0, safeScale, false);
    return canvas;
  }

  // 缺省占位：16 × 16 像素问号块（与兵种小头像尺寸一致）
  const size = 16 * safeScale;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = PIXEL_UI_COLORS.bgPanel;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = PIXEL_UI_COLORS.cyanDim;
  ctx.fillRect(0, 0, size, safeScale);
  ctx.fillRect(0, size - safeScale, size, safeScale);
  ctx.fillRect(0, 0, safeScale, size);
  ctx.fillRect(size - safeScale, 0, safeScale, size);
  const offset = 4 * safeScale;
  for (let y = 0; y < PLACEHOLDER_ICON.length; y += 1) {
    const row = PLACEHOLDER_ICON[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = PLACEHOLDER_COLORS[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(offset + x * safeScale, offset + y * safeScale, safeScale, safeScale);
    }
  }
  return canvas;
}
