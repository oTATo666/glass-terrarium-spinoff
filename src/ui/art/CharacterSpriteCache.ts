/**
 * 离屏 4 帧 HiDPI 角色精绘精灵缓存（零运行时矢量重绘）
 * - 每个兵种仅在首次渲染时按 4 个量化相位离屏烘焙一次
 * - 同步生成预烘焙纯白受击剪影（hitCanvas，via source-atop），彻底消除 ctx.filter 掉帧
 * - 提供带演播室逆光、斜向玻璃反光与暗金角标的 2× 头像缓存
 * - Node/Vitest 无 DOM 环境自动安全降级
 */

export const SPRITE_CANVAS_SIZE = 144;
export const SPRITE_CENTER = SPRITE_CANVAS_SIZE / 2;
export const SPRITE_QUANTIZED_PHASES = 4;

export interface CachedCharacterSprite {
  readonly normalCanvas: HTMLCanvasElement;
  readonly hitCanvas: HTMLCanvasElement;
}

export type SpriteDrawRawFn = (
  ctx: CanvasRenderingContext2D,
  unitId: string,
  tick: number,
  isReviving: boolean,
) => void;

const spriteCache = new Map<string, CachedCharacterSprite>();
const portraitCache = new Map<string, HTMLCanvasElement>();

function canUseDomCanvas(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

export function getSpritePhaseFromTick(tick: number): number {
  const safeTick = Number.isFinite(tick) ? Math.floor(tick) : 0;
  return ((Math.floor(safeTick / 4) % SPRITE_QUANTIZED_PHASES) + SPRITE_QUANTIZED_PHASES) %
    SPRITE_QUANTIZED_PHASES;
}

/**
 * 获取或懒烘焙指定兵种、相位与复活状态的离屏精灵缓存（normal + hit）。
 * 无 DOM 环境返回 null，由调用方回退到直接绘制。
 */
export function getCachedCharacterSprite(
  unitId: string,
  tick: number,
  isReviving: boolean,
  drawRaw: SpriteDrawRawFn,
): CachedCharacterSprite | null {
  if (!canUseDomCanvas()) return null;

  const phase = getSpritePhaseFromTick(tick);
  const revFlag = unitId === 'B01' && isReviving ? 1 : 0;
  const key = `${unitId}|${phase}|${revFlag}`;
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = SPRITE_CANVAS_SIZE;
  normalCanvas.height = SPRITE_CANVAS_SIZE;
  const nCtx = normalCanvas.getContext('2d');
  if (!nCtx) return null;

  nCtx.imageSmoothingEnabled = true;
  nCtx.save();
  nCtx.translate(SPRITE_CENTER, SPRITE_CENTER);
  // 2× HiDPI 烘焙，留足武器/光环/大白鹅与泥头车外扩边界
  nCtx.scale(2, 2);
  drawRaw(nCtx, unitId, phase * 4, isReviving);
  nCtx.restore();

  // 在已有像素上叠加一层极轻量顶部冷青/暖金边缘高光
  nCtx.save();
  nCtx.globalCompositeOperation = 'source-atop';
  const rimGrad = nCtx.createLinearGradient(0, 12, 0, SPRITE_CANVAS_SIZE - 16);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  rimGrad.addColorStop(0.28, 'rgba(130, 240, 232, 0.05)');
  rimGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0)');
  rimGrad.addColorStop(1, 'rgba(18, 10, 36, 0.18)');
  nCtx.fillStyle = rimGrad;
  nCtx.fillRect(0, 0, SPRITE_CANVAS_SIZE, SPRITE_CANVAS_SIZE);
  nCtx.restore();

  // 预烘焙受击高亮剪影（零 ctx.filter 运行时开销）
  const hitCanvas = document.createElement('canvas');
  hitCanvas.width = SPRITE_CANVAS_SIZE;
  hitCanvas.height = SPRITE_CANVAS_SIZE;
  const hCtx = hitCanvas.getContext('2d');
  if (!hCtx) {
    const fallback: CachedCharacterSprite = { normalCanvas, hitCanvas: normalCanvas };
    spriteCache.set(key, fallback);
    return fallback;
  }

  hCtx.drawImage(normalCanvas, 0, 0);
  hCtx.save();
  hCtx.globalCompositeOperation = 'source-atop';
  const flashGrad = hCtx.createLinearGradient(0, 0, 0, SPRITE_CANVAS_SIZE);
  flashGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  flashGrad.addColorStop(0.65, 'rgba(255, 242, 200, 0.85)');
  flashGrad.addColorStop(1, 'rgba(255, 196, 130, 0.75)');
  hCtx.fillStyle = flashGrad;
  hCtx.fillRect(0, 0, SPRITE_CANVAS_SIZE, SPRITE_CANVAS_SIZE);
  hCtx.restore();

  const entry: CachedCharacterSprite = { normalCanvas, hitCanvas };
  spriteCache.set(key, entry);
  return entry;
}

/**
 * 克隆一份缓存好的肖像 canvas（用于同一兵种同时出现在多个卡槽/图鉴格中）。
 */
export function getCachedPortraitCanvas(
  cacheKey: string,
  width: number,
  height: number,
  bake: (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const safeW = Math.max(16, Math.floor(width));
  const safeH = Math.max(16, Math.floor(height));
  const fullKey = `${cacheKey}|${safeW}x${safeH}`;

  let source = portraitCache.get(fullKey);
  if (!source) {
    source = document.createElement('canvas');
    source.width = safeW;
    source.height = safeH;
    const ctx = source.getContext('2d');
    if (ctx) {
      bake(source, ctx);
    }
    portraitCache.set(fullKey, source);
  }

  const clone = document.createElement('canvas');
  clone.width = safeW;
  clone.height = safeH;
  const cloneCtx = clone.getContext('2d');
  if (cloneCtx) {
    cloneCtx.drawImage(source, 0, 0);
  }
  return clone;
}

export function clearCharacterSpriteCache(): void {
  spriteCache.clear();
  portraitCache.clear();
}
