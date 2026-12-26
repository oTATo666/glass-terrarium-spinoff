/** 像素点阵资源分类 */
export type SpriteCategory = 'UNIT' | 'BOSS' | 'BASE' | 'PROP';

/** 固定建筑与场地道具像素 ID */
export type StaticSpriteId =
  | 'BASE_PLAYER'
  | 'BASE_ENEMY'
  | 'PROP_PUDDLE'
  | 'PROP_SOUL_ANCHOR'
  | 'PROP_TERU_DOLL'
  | 'PROP_REDLINE_WARN'
  | 'PROP_ANTI_GIMMICK';

/**
 * 代码驱动的像素点阵模型契约（Phase 1.5 冻结）。
 * - 透明像素统一使用字符 '.'；
 * - frames 至少包含 2 帧动画，每帧严格 height 行 × width 字符；
 * - 零外部图片依赖，同时兼容 Web Canvas 与 Cocos Creator 3.x。
 */
export interface PixelSpriteSpec {
  readonly id: string;
  readonly category: SpriteCategory;
  readonly width: number;
  readonly height: number;
  /** 单帧停留逻辑帧数（20Hz 下 6 = 0.3s/帧） */
  readonly frameTicks: number;
  readonly palette: Readonly<Record<string, string>>;
  readonly hitPalette?: Readonly<Record<string, string>>;
  readonly skillPalette?: Readonly<Record<string, string>>;
  readonly frames: readonly (readonly string[])[];
}
