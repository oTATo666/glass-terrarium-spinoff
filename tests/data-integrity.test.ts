import { describe, expect, it } from 'vitest';
import type { BossConfig, BossId, SystemConfig, SystemId, UnitConfig, UnitId } from '@/types';
import { BASE_MAX_HP } from '@/types';
import {
  BOSS_CONFIG_MAP,
  DEATH_EXHIBITS,
  PHASE1_BOSSES,
  PHASE1_UNITS,
  PIXEL_SPRITE_MAP,
  QUICK_PHRASES,
  STORY_FRAGMENTS,
  SYSTEM_CONFIGS,
  SYSTEM_CONFIG_MAP,
  UNIT_CONFIG_MAP,
} from '@/data';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';
import { SIMPLE_UNIT_BEHAVIORS, SIMPLE_UNIT_BEHAVIOR_MAP } from '@/units/simple';

function requireUnit(id: UnitId): UnitConfig {
  const unit = UNIT_CONFIG_MAP.get(id);
  if (!unit) throw new Error(`缺少兵种配置: ${id}`);
  return unit;
}

function requireBoss(id: BossId): BossConfig {
  const boss = BOSS_CONFIG_MAP.get(id);
  if (!boss) throw new Error(`缺少 Boss 配置: ${id}`);
  return boss;
}

function requireSystem(id: SystemId): SystemConfig {
  const system = SYSTEM_CONFIG_MAP.get(id);
  if (!system) throw new Error(`缺少残缺系统配置: ${id}`);
  return system;
}

describe('DS-P1-01 静态配置表完整性', () => {
  it('Phase 1 兵种严格 12 条且 ID 唯一', () => {
    expect(PHASE1_UNITS).toHaveLength(12);
    const ids = PHASE1_UNITS.map((unit) => unit.id);
    expect(new Set(ids).size).toBe(12);
    expect(UNIT_CONFIG_MAP.size).toBe(12);
    for (const unit of PHASE1_UNITS) {
      expect(UNIT_CONFIG_MAP.get(unit.id)).toBe(unit);
      expect(unit.inPhase1).toBe(true);
      expect(unit.name.length).toBeGreaterThan(0);
      expect(unit.mechanismSummary.length).toBeGreaterThan(0);
      expect(unit.counterSummary.length).toBeGreaterThan(0);
      expect(Number.isInteger(unit.draftWeight)).toBe(true);
      expect(unit.draftWeight).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(unit.baseSpawnCount)).toBe(true);
      expect(unit.baseSpawnCount).toBeGreaterThan(0);
      expect(Number.isInteger(unit.powerScore)).toBe(true);
      expect(unit.powerScore).toBeGreaterThan(0);
    }
  });

  it('兵种归属与抽牌权重符合工单：6 简单 + 4 高难 + 1 钥匙 + 1 衍生小怪', () => {
    const deepseekSimpleIds = ['A01', 'A02', 'B01', 'C02', 'D01', 'D02'];
    for (const id of deepseekSimpleIds) {
      const unit = requireUnit(id);
      expect(unit.implementationOwner).toBe('DEEPSEEK');
      expect(unit.inPhase1).toBe(true);
      expect(unit.draftWeight).toBeGreaterThan(0);
    }

    const antigravityIds = ['A05', 'B04', 'C03', 'C04', 'E02'];
    for (const id of antigravityIds) {
      const unit = requireUnit(id);
      expect(unit.implementationOwner).toBe('ANTIGRAVITY');
      expect(unit.inPhase1).toBe(true);
      expect(unit.draftWeight).toBeGreaterThan(0);
    }
    expect(requireUnit('E02').unlockStage).toBe('COLLAB');

    const minion = requireUnit('D01_MINION');
    expect(minion.implementationOwner).toBe('DEEPSEEK');
    expect(minion.inPhase1).toBe(true);
    expect(minion.draftWeight).toBe(0);
    expect(minion.tags).toContain('SUMMONED');

    const owners = PHASE1_UNITS.filter((unit) => unit.implementationOwner === 'DEEPSEEK');
    expect(owners).toHaveLength(7);
  });

  it('所有兵种 stats 与 params 均为非负整数', () => {
    for (const unit of PHASE1_UNITS) {
      for (const [key, value] of Object.entries(unit.stats)) {
        expect(Number.isInteger(value), `${unit.id}.stats.${key}`).toBe(true);
        expect(value, `${unit.id}.stats.${key}`).toBeGreaterThanOrEqual(0);
      }
      expect(unit.stats.maxHp, `${unit.id}.stats.maxHp`).toBeGreaterThan(0);
      expect(unit.stats.attackIntervalTicks, `${unit.id}.stats.attackIntervalTicks`).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(unit.params)) {
        expect(Number.isInteger(value), `${unit.id}.params.${key}`).toBe(true);
        expect(value, `${unit.id}.params.${key}`).toBeGreaterThanOrEqual(0);
      }
    }
    expect(requireUnit('A01').deployCost).toBe(30);
    expect(requireUnit('A01').params.movingCritBps).toBe(24000);
    expect(requireUnit('A01').params.splashRadius).toBe(700);
    expect(requireUnit('A01').params.splashRatioBps).toBe(6500);
    expect(requireUnit('A02').params.reflectBps).toBe(13500);
    expect(requireUnit('B01').params.reviveTicks).toBe(60);
    expect(requireUnit('C02').params.puddleIntervalTicks).toBe(28);
    expect(requireUnit('C02').params.puddleLifetimeTicks).toBe(120);
    expect(requireUnit('C02').params.puddleRadius).toBe(1200);
    expect(requireUnit('D01').params.hpLockTicks).toBe(40);
    expect(requireUnit('D02').params.invincibleTicks).toBe(30);
  });

  it('2 个 Phase 1 Boss 配置完整', () => {
    expect(PHASE1_BOSSES).toHaveLength(2);
    expect(BOSS_CONFIG_MAP.size).toBe(2);

    const landlady = requireBoss('BOSS_LANDLADY');
    expect(landlady.tier).toBe('SURFACE');
    expect(landlady.startsUncoordinated).toBe(false);
    expect(landlady.phases).toEqual(['P1', 'P2', 'P3']);
    expect(landlady.name).toContain('记仇老板娘');

    const hive = requireBoss('BOSS_HIVE');
    expect(hive.tier).toBe('CROSS_TIMELINE');
    expect(hive.startsUncoordinated).toBe(true);
    expect(hive.phases).toEqual(['P1', 'P2', 'P3']);
    expect(hive.cosmicPenaltyRateBps).toBeGreaterThan(0);

    for (const boss of PHASE1_BOSSES) {
      expect(boss.inPhase1).toBe(true);
      expect(BOSS_CONFIG_MAP.get(boss.id)).toBe(boss);
      expect(Number.isInteger(boss.maxHp)).toBe(true);
      expect(boss.maxHp).toBeGreaterThan(0);
      expect(Number.isInteger(boss.attack)).toBe(true);
      expect(boss.attack).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(boss.attackRange)).toBe(true);
      expect(Number.isInteger(boss.attackIntervalTicks)).toBe(true);
      expect(boss.attackIntervalTicks).toBeGreaterThan(0);
      expect(Number.isInteger(boss.moveSpeed)).toBe(true);
      expect(Number.isInteger(boss.collisionRadius)).toBe(true);
      expect(Number.isInteger(boss.cosmicPenaltyRateBps)).toBe(true);
      expect(boss.cosmicPenaltyRateBps).toBeGreaterThanOrEqual(0);
      expect(boss.mechanismSummary.length).toBeGreaterThan(0);
      expect(boss.counterSummary.length).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(boss.params)) {
        expect(Number.isInteger(value), `${boss.id}.params.${key}`).toBe(true);
        expect(value, `${boss.id}.params.${key}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('8 个残缺系统 S01 ~ S08 齐全且冲突关系对称有效', () => {
    expect(SYSTEM_CONFIGS).toHaveLength(8);
    expect(SYSTEM_CONFIG_MAP.size).toBe(8);
    expect(SYSTEM_CONFIGS.map((system) => system.id)).toEqual([
      'S01',
      'S02',
      'S03',
      'S04',
      'S05',
      'S06',
      'S07',
      'S08',
    ]);

    for (const system of SYSTEM_CONFIGS) {
      expect(SYSTEM_CONFIG_MAP.get(system.id)).toBe(system);
      expect(system.name.length).toBeGreaterThan(0);
      expect(system.positiveSummary.length).toBeGreaterThan(0);
      expect(system.drawbackSummary.length).toBeGreaterThan(0);
      expect(Number.isInteger(system.maxTriggersPerMatch)).toBe(true);
      for (const [key, value] of Object.entries(system.params)) {
        expect(Number.isInteger(value), `${system.id}.params.${key}`).toBe(true);
        expect(value, `${system.id}.params.${key}`).toBeGreaterThanOrEqual(0);
      }
      for (const conflictId of system.conflictsWith) {
        const other = requireSystem(conflictId);
        expect(other.conflictsWith).toContain(system.id);
      }
    }

    expect(requireSystem('S05').conflictsWith).toContain('S08');
    expect(requireSystem('S08').conflictsWith).toContain('S05');
  });

  it('简单兵种行为映射与 6 个 DeepSeek 简单兵种一一对应', () => {
    expect(SIMPLE_UNIT_BEHAVIORS).toHaveLength(6);
    expect(SIMPLE_UNIT_BEHAVIOR_MAP.size).toBe(6);
    for (const id of ['A01', 'A02', 'B01', 'C02', 'D01', 'D02']) {
      expect(SIMPLE_UNIT_BEHAVIOR_MAP.get(id)?.unitId).toBe(id);
      expect(UNIT_CONFIG_MAP.has(id)).toBe(true);
    }
  });
});

describe('DS-P15-02 1000 血量与实时派兵数值配置校准', () => {
  it('全部 12 条兵种补齐 deployCost / baseDamage / spriteId 且对应像素点阵存在', () => {
    expect(BASE_MAX_HP).toBe(1000);
    const baseDamageCap = BASE_MAX_HP / 5;

    for (const unit of PHASE1_UNITS) {
      expect(Number.isInteger(unit.deployCost), `${unit.id}.deployCost`).toBe(true);
      expect(Number.isInteger(unit.baseDamage), `${unit.id}.baseDamage`).toBe(true);
      expect(Number.isInteger(unit.stats.maxHp), `${unit.id}.stats.maxHp`).toBe(true);
      expect(unit.stats.maxHp, `${unit.id}.stats.maxHp`).toBeGreaterThan(0);
      expect(Number.isInteger(unit.stats.attack), `${unit.id}.stats.attack`).toBe(true);
      expect(unit.stats.attack, `${unit.id}.stats.attack`).toBeGreaterThanOrEqual(0);

      const deployCost = unit.deployCost ?? -1;
      if (unit.id === 'D01_MINION') {
        expect(deployCost, 'D01_MINION.deployCost').toBe(0);
      } else {
        expect(deployCost, `${unit.id}.deployCost 下限`).toBeGreaterThanOrEqual(10);
        expect(deployCost, `${unit.id}.deployCost 上限`).toBeLessThanOrEqual(55);
      }

      const baseDamage = unit.baseDamage ?? -1;
      expect(baseDamage, `${unit.id}.baseDamage 下限`).toBeGreaterThanOrEqual(35);
      expect(baseDamage, `${unit.id}.baseDamage 上限`).toBeLessThanOrEqual(130);
      expect(baseDamage, `${unit.id}.baseDamage 不得秒杀基地`).toBeGreaterThan(0);
      expect(baseDamage, `${unit.id}.baseDamage 须小于 BASE_MAX_HP / 5`).toBeLessThan(baseDamageCap);

      expect(unit.spriteId, `${unit.id}.spriteId`).toBe(unit.id);
      const sprite = PIXEL_SPRITE_MAP.get(unit.spriteId ?? '');
      expect(sprite, `${unit.id} 像素点阵`).toBeDefined();
      expect(sprite?.category).toBe('UNIT');
      expect(sprite?.width).toBe(16);
      expect(sprite?.height).toBe(16);
    }

    // 保留既有核心机制参数键名，并校验反制增强后的参数口径
    expect(requireUnit('A01').deployCost).toBe(30);
    expect(requireUnit('A01').params.movingCritBps).toBe(24000);
    expect(requireUnit('A02').params.reflectBps).toBe(13500);
    expect(requireUnit('B01').params.reviveTicks).toBe(60);
    expect(requireUnit('C02').params.puddleIntervalTicks).toBe(28);
    expect(requireUnit('C02').params.puddleLifetimeTicks).toBe(120);
    expect(requireUnit('C02').params.puddleRadius).toBe(1200);
    expect(requireUnit('D01').params.hpLockTicks).toBe(40);
    expect(requireUnit('D02').params.invincibleTicks).toBe(30);
  });

  it('2 个 Boss 补齐 baseDamage 与 spriteId 且对应像素点阵存在', () => {
    for (const boss of PHASE1_BOSSES) {
      expect(Number.isInteger(boss.baseDamage), `${boss.id}.baseDamage`).toBe(true);
      const baseDamage = boss.baseDamage ?? -1;
      expect(baseDamage, `${boss.id}.baseDamage 下限`).toBeGreaterThanOrEqual(90);
      expect(baseDamage, `${boss.id}.baseDamage 上限`).toBeLessThanOrEqual(140);

      expect(boss.spriteId, `${boss.id}.spriteId`).toBe(boss.id);
      const sprite = PIXEL_SPRITE_MAP.get(boss.spriteId ?? '');
      expect(sprite, `${boss.id} 像素点阵`).toBeDefined();
      expect(sprite?.category).toBe('BOSS');
      expect(sprite?.width).toBe(24);
      expect(sprite?.height).toBe(24);
    }
  });
});

describe('DS-P1-04 原创脱敏文案库', () => {
  it('碎片墙 >= 6 条，全部带 [墨水涂黑] 线索且 ID 唯一', () => {
    expect(STORY_FRAGMENTS.length).toBeGreaterThanOrEqual(6);
    expect(new Set(STORY_FRAGMENTS.map((fragment) => fragment.id)).size).toBe(
      STORY_FRAGMENTS.length,
    );
    for (const fragment of STORY_FRAGMENTS) {
      expect(fragment.title.length).toBeGreaterThan(0);
      expect(fragment.locationTag.length).toBeGreaterThan(0);
      expect(fragment.teaserHook.length).toBeGreaterThan(0);
      expect(fragment.redactedText).toContain('[墨水涂黑]');
      expect(Number.isInteger(fragment.unlockDeathCount)).toBe(true);
      expect(fragment.unlockDeathCount).toBeGreaterThan(0);
    }
  });

  it('快捷短语 >= 16 条且 TAUNT / COOP / FAKE_ANNOUNCE / FAKE_AD 每类 >= 4 条', () => {
    expect(QUICK_PHRASES.length).toBeGreaterThanOrEqual(16);
    expect(new Set(QUICK_PHRASES.map((phrase) => phrase.id)).size).toBe(QUICK_PHRASES.length);
    const categories = ['TAUNT', 'COOP', 'FAKE_ANNOUNCE', 'FAKE_AD'] as const;
    for (const category of categories) {
      const inCategory = QUICK_PHRASES.filter((phrase) => phrase.category === category);
      expect(inCategory.length, category).toBeGreaterThanOrEqual(4);
    }
    for (const phrase of QUICK_PHRASES) {
      expect(phrase.label.length).toBeGreaterThan(0);
      expect(phrase.text.length).toBeGreaterThan(0);
    }
  });

  it('失败者陈列室 >= 8 条晴天娃娃词条，关联系统 ID 合法', () => {
    expect(DEATH_EXHIBITS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(DEATH_EXHIBITS.map((exhibit) => exhibit.id)).size).toBe(DEATH_EXHIBITS.length);
    for (const exhibit of DEATH_EXHIBITS) {
      expect(exhibit.title).toContain('晴天娃娃');
      expect(exhibit.causeTag.length).toBeGreaterThan(0);
      expect(exhibit.description.length).toBeGreaterThan(0);
      if (exhibit.relatedSystemId !== null) {
        expect(SYSTEM_CONFIG_MAP.has(exhibit.relatedSystemId), exhibit.relatedSystemId).toBe(true);
      }
    }
  });
});

describe('DS-P1-06 抖音平台本地 Mock', () => {
  it('内存存储读写正常，不依赖 window.localStorage，其余异步 API 确定性返回', async () => {
    const adapter = createDouyinMockAdapter();
    expect(adapter.platformName).toBe('MOCK');

    expect(adapter.getStorage<{ hearts: number }>('missing-key')).toBeNull();
    adapter.setStorage('profile', { hearts: 4, deck: ['A01', 'D02'] });
    expect(adapter.getStorage<{ hearts: number; deck: string[] }>('profile')).toEqual({
      hearts: 4,
      deck: ['A01', 'D02'],
    });
    adapter.setStorage('profile', { hearts: 2, deck: ['D01'] });
    expect(adapter.getStorage<{ hearts: number; deck: string[] }>('profile')).toEqual({
      hearts: 2,
      deck: ['D01'],
    });

    // 不同 Mock 实例之间存储隔离
    const another = createDouyinMockAdapter();
    expect(another.getStorage('profile')).toBeNull();

    expect(await adapter.showRewardedAd('mock-placement')).toEqual({ completed: true });

    adapter.startRecording();
    const clip = await adapter.stopRecording();
    expect(clip.videoPath).not.toBeNull();
    expect(clip.durationSec).toBe(15);
    expect(await adapter.stopRecording()).toEqual({ videoPath: null, durationSec: 0 });

    expect(await adapter.shareClip('高光 15 秒', clip.videoPath)).toBe(true);
    expect(await adapter.shareClip('高光 15 秒', null)).toBe(false);
    expect(adapter.hasSidebarSupport()).toBe(true);
    expect(await adapter.navigateToSidebar()).toBe(true);
    expect(await adapter.addShortcut()).toBe(true);
  });
});
