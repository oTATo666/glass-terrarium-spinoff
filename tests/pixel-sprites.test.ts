import { describe, expect, it } from 'vitest';
import type { PixelSpriteSpec, SpriteCategory } from '@/types';
import {
  PIXEL_SPRITE_MAP,
  PIXEL_SPRITES,
  SPRITE_SIZE_BY_CATEGORY,
  STATIC_SPRITE_IDS,
  getPixelSprite,
} from '@/data';

const UNIT_IDS: readonly string[] = [
  'A01',
  'A02',
  'A03',
  'A04',
  'A05',
  'A06',
  'B01',
  'B02',
  'B03',
  'B04',
  'B05',
  'B06',
  'C01',
  'C02',
  'C03',
  'C04',
  'C05',
  'C06',
  'D01',
  'D01_MINION',
  'D02',
  'D03',
  'D04',
  'D05',
  'D06',
  'E01',
  'E02',
  'E03',
  'E04',
  'E05',
  'E06',
];

const BOSS_IDS: readonly string[] = [
  'BOSS_LANDLADY',
  'BOSS_HIVE',
  'BOSS_BRANCH',
  'BOSS_TYRANT',
  'BOSS_LOOM',
  'BOSS_PSEUDO_GOD',
  'BOSS_PARADOX_BOX',
  'BOSS_ABSOLUTE_NUM',
];
const BASE_IDS: readonly string[] = ['BASE_PLAYER', 'BASE_ENEMY'];
const PROP_IDS: readonly string[] = [
  'PROP_PUDDLE',
  'PROP_SOUL_ANCHOR',
  'PROP_TERU_DOLL',
  'PROP_REDLINE_WARN',
  'PROP_ANTI_GIMMICK',
];

const EXPECTED_IDS: readonly string[] = [...UNIT_IDS, ...BOSS_IDS, ...BASE_IDS, ...PROP_IDS];

const EXPECTED_SIZE: Readonly<Record<SpriteCategory, number>> = {
  UNIT: 16,
  BOSS: 24,
  BASE: 24,
  PROP: 12,
};

function expectedCategory(id: string): SpriteCategory {
  if (UNIT_IDS.includes(id)) return 'UNIT';
  if (BOSS_IDS.includes(id)) return 'BOSS';
  if (BASE_IDS.includes(id)) return 'BASE';
  return 'PROP';
}

function countNonTransparent(frame: readonly string[]): number {
  let count = 0;
  for (const row of frame) {
    for (const ch of row) {
      if (ch !== '.') count += 1;
    }
  }
  return count;
}

function countDifferingCells(
  a: readonly string[],
  b: readonly string[],
  width: number,
): number {
  let diff = 0;
  for (let y = 0; y < a.length; y += 1) {
    const rowA = a[y];
    const rowB = b[y];
    if (rowA === undefined || rowB === undefined) continue;
    for (let x = 0; x < width; x += 1) {
      if (rowA[x] !== rowB[x]) diff += 1;
    }
  }
  return diff;
}

function requireSprite(id: string): PixelSpriteSpec {
  const spec = PIXEL_SPRITE_MAP.get(id);
  if (!spec) throw new Error(`缺少像素点阵: ${id}`);
  return spec;
}

describe('DS-P2-02 / DS-P15-01 像素点阵库完整性（Phase 2 扩充后 46 组）', () => {
  it('严格交付 46 组唯一 ID（31 兵种 + 8 Boss + 2 基地 + 5 道具）', () => {
    expect(UNIT_IDS).toHaveLength(31);
    expect(BOSS_IDS).toHaveLength(8);
    expect(EXPECTED_IDS).toHaveLength(46);

    expect(PIXEL_SPRITES).toHaveLength(46);
    expect(PIXEL_SPRITE_MAP.size).toBe(46);

    const actualIds = PIXEL_SPRITES.map((spec) => spec.id);
    expect(new Set(actualIds).size).toBe(46);
    expect(actualIds.slice().sort()).toEqual(EXPECTED_IDS.slice().sort());

    // Phase 2 新增 19 兵种 + 6 Boss 在点阵库中全部独立成组
    const phase2UnitIds = [
      'A03', 'A04', 'A06', 'B02', 'B03', 'B05', 'B06', 'C01', 'C05', 'C06',
      'D03', 'D04', 'D05', 'D06', 'E01', 'E03', 'E04', 'E05', 'E06',
    ];
    const phase2BossIds = [
      'BOSS_BRANCH', 'BOSS_TYRANT', 'BOSS_LOOM',
      'BOSS_PSEUDO_GOD', 'BOSS_PARADOX_BOX', 'BOSS_ABSOLUTE_NUM',
    ];
    expect(phase2UnitIds).toHaveLength(19);
    expect(phase2BossIds).toHaveLength(6);
    for (const id of phase2UnitIds) {
      expect(PIXEL_SPRITE_MAP.get(id)?.id, id).toBe(id);
    }
    for (const id of phase2BossIds) {
      expect(PIXEL_SPRITE_MAP.get(id)?.id, id).toBe(id);
    }

    for (const id of EXPECTED_IDS) {
      expect(PIXEL_SPRITE_MAP.get(id)?.id).toBe(id);
      expect(getPixelSprite(id)).toBe(PIXEL_SPRITE_MAP.get(id));
    }
    expect(getPixelSprite('NOT_EXIST_SPRITE')).toBeNull();

    expect(STATIC_SPRITE_IDS).toEqual([...BASE_IDS, ...PROP_IDS]);
    expect(SPRITE_SIZE_BY_CATEGORY).toEqual(EXPECTED_SIZE);
  });

  it('分类与尺寸符合规范（兵种 16×16、Boss/基地 24×24、道具 12×12）', () => {
    for (const spec of PIXEL_SPRITES) {
      const category = expectedCategory(spec.id);
      const size = EXPECTED_SIZE[category];
      expect(spec.category, spec.id).toBe(category);
      expect(spec.width, spec.id).toBe(size);
      expect(spec.height, spec.id).toBe(size);
      expect(SPRITE_SIZE_BY_CATEGORY[spec.category], spec.id).toBe(size);
      expect(spec.id.length, spec.id).toBeGreaterThan(0);
      expect(Number.isInteger(spec.frameTicks), spec.id).toBe(true);
      expect(spec.frameTicks, spec.id).toBeGreaterThanOrEqual(6);
      expect(spec.frameTicks, spec.id).toBeLessThanOrEqual(10);
    }
  });

  it('每组 >= 2 帧、每帧严格 height 行 × width 字符、调色板字符 100% 合法', () => {
    for (const spec of PIXEL_SPRITES) {
      expect(spec.frames.length, `${spec.id}.frames.length`).toBeGreaterThanOrEqual(2);

      // 调色板键必须是单字符且值为合法十六进制色值
      const paletteKeys = Object.keys(spec.palette);
      expect(paletteKeys.length, `${spec.id}.palette`).toBeGreaterThan(0);
      for (const key of paletteKeys) {
        expect(key.length, `${spec.id}.palette key "${key}"`).toBe(1);
        expect(key, `${spec.id}.palette 严禁定义透明字符 '.'`).not.toBe('.');
        expect(spec.palette[key], `${spec.id}.palette["${key}"]`).toMatch(/^#[0-9a-fA-F]{6}$/);
      }

      for (const [frameIndex, frame] of spec.frames.entries()) {
        const label = `${spec.id}.frames[${frameIndex}]`;
        expect(frame.length, `${label} 行数`).toBe(spec.height);
        for (const [rowIndex, row] of frame.entries()) {
          expect(row.length, `${label} 第 ${rowIndex} 行宽度`).toBe(spec.width);
          for (const ch of row) {
            if (ch === '.') continue;
            expect(
              Object.prototype.hasOwnProperty.call(spec.palette, ch),
              `${label} 第 ${rowIndex} 行字符 "${ch}" 未在 palette 中定义`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it('每帧非透明像素占比严格 > 15%，且帧间存在肉眼可见的动态变化', () => {
    for (const spec of PIXEL_SPRITES) {
      const totalPixels = spec.width * spec.height;
      for (const [frameIndex, frame] of spec.frames.entries()) {
        const ratio = countNonTransparent(frame) / totalPixels;
        expect(ratio, `${spec.id}.frames[${frameIndex}] 非透明占比`).toBeGreaterThan(0.15);
      }

      // 相邻帧必须有实际像素差异（拒绝复制粘贴静态帧）
      for (let i = 1; i < spec.frames.length; i += 1) {
        const diff = countDifferingCells(spec.frames[i - 1], spec.frames[i], spec.width);
        expect(diff, `${spec.id} 帧 ${i - 1} 与帧 ${i} 差异像素数`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('全部 31 个兵种与 8 个 Boss 提供完整可用的 hitPalette', () => {
    for (const id of [...UNIT_IDS, ...BOSS_IDS]) {
      const spec = requireSprite(id);
      expect(spec.hitPalette, `${id}.hitPalette`).toBeDefined();
      const hitPalette = spec.hitPalette;
      if (!hitPalette) throw new Error(`缺少 hitPalette: ${id}`);

      for (const [key, color] of Object.entries(hitPalette)) {
        expect(key.length, `${id}.hitPalette key`).toBe(1);
        expect(color, `${id}.hitPalette["${key}"]`).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
      for (const frame of spec.frames) {
        for (const row of frame) {
          for (const ch of row) {
            if (ch === '.') continue;
            expect(
              Object.prototype.hasOwnProperty.call(hitPalette, ch),
              `${id}.hitPalette 缺少受击字符 "${ch}"`,
            ).toBe(true);
          }
        }
      }
    }
  });
});
