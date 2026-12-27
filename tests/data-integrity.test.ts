import { describe, expect, it } from 'vitest';
import type {
  BossConfig,
  BossId,
  CombatTag,
  SystemConfig,
  SystemId,
  UnitConfig,
  UnitId,
} from '@/types';
import { BASE_MAX_HP, DEPLOY_ENERGY_MAX } from '@/types';
import {
  ALL_BOSSES,
  ALL_UNITS,
  BOSS_CONFIG_MAP,
  COLLECTIBLE_UNITS,
  DEATH_EXHIBITS,
  PHASE1_BOSSES,
  PHASE1_UNITS,
  PHASE2_BOSSES,
  PHASE2_UNITS,
  PIXEL_SPRITE_MAP,
  PIXEL_SPRITES,
  QUICK_PHRASES,
  STORY_FRAGMENTS,
  SYSTEM_BEHAVIORS,
  SYSTEM_BEHAVIOR_MAP,
  SYSTEM_CONFIGS,
  SYSTEM_CONFIG_MAP,
  UNIT_CONFIG_MAP,
} from '@/data';
import { createDouyinMockAdapter } from '@/mocks/douyinMock';
import {
  PHASE1_SIMPLE_UNIT_BEHAVIORS,
  PHASE2_SIMPLE_UNIT_BEHAVIORS,
  SIMPLE_UNIT_BEHAVIORS,
  SIMPLE_UNIT_BEHAVIOR_MAP,
} from '@/units/simple';
import { hasPhase2BossArt } from '@/ui/art/Phase2BossArt';
import { hasPhase2CharacterArt } from '@/ui/art/Phase2CharacterArt';
import { PHASE2_BOSS_ART_SPECS, PHASE2_CHARACTER_ART_SPECS } from '@/ui/art/Phase2ArtSpecs';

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
    expect(UNIT_CONFIG_MAP.size).toBe(31);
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
    expect(BOSS_CONFIG_MAP.size).toBe(8);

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

  it('简单兵种行为映射与 18 个简单兵种一一对应（Phase 1 6 + Phase 2 12）', () => {
    const phase1Ids: readonly UnitId[] = ['A01', 'A02', 'B01', 'C02', 'D01', 'D02'];
    const phase2Ids: readonly UnitId[] = [
      'A03',
      'A04',
      'A06',
      'B02',
      'B03',
      'C06',
      'D03',
      'D04',
      'D05',
      'D06',
      'E03',
      'E06',
    ];
    expect(PHASE1_SIMPLE_UNIT_BEHAVIORS).toHaveLength(6);
    expect(PHASE2_SIMPLE_UNIT_BEHAVIORS).toHaveLength(12);
    expect(SIMPLE_UNIT_BEHAVIORS).toHaveLength(18);
    expect(SIMPLE_UNIT_BEHAVIOR_MAP.size).toBe(18);
    expect(SIMPLE_UNIT_BEHAVIORS.map((behavior) => behavior.unitId)).toEqual([
      ...phase1Ids,
      ...phase2Ids,
    ]);
    for (const id of [...phase1Ids, ...phase2Ids]) {
      expect(SIMPLE_UNIT_BEHAVIOR_MAP.get(id)?.unitId).toBe(id);
      expect(UNIT_CONFIG_MAP.has(id)).toBe(true);
    }
  });
});

describe('DS-P15-02 1000 血量与实时派兵数值配置校准', () => {
  it('全部 12 条兵种补齐 deployCost / baseDamage / spriteId 且对应像素点阵存在', () => {
    expect(BASE_MAX_HP).toBe(1000);
    expect(DEPLOY_ENERGY_MAX).toBe(100);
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

interface Phase2UnitExpectation {
  readonly name: string;
  readonly unlockStage: UnitConfig['unlockStage'];
  readonly owner: 'DEEPSEEK' | 'ANTIGRAVITY';
  readonly requiredTags: readonly CombatTag[];
}

const PHASE2_UNIT_EXPECTATIONS: readonly (readonly [UnitId, Phase2UnitExpectation])[] = [
  ['A03', { name: '系统猎犬', unlockStage: 'MID', owner: 'DEEPSEEK', requiredTags: ['ANTI_SYSTEM'] }],
  ['A04', { name: '静音仲裁者', unlockStage: 'MID', owner: 'DEEPSEEK', requiredTags: ['SILENCE_FIELD'] }],
  ['A06', { name: '越界处刑官', unlockStage: 'LATE', owner: 'DEEPSEEK', requiredTags: ['ANTI_GATE_CAMP'] }],
  ['B02', { name: 'SL 死士', unlockStage: 'EARLY', owner: 'DEEPSEEK', requiredTags: ['SAVE_LOAD'] }],
  ['B03', { name: '时间债主', unlockStage: 'MID', owner: 'DEEPSEEK', requiredTags: ['CAUSAL_DEBT'] }],
  ['C06', { name: '替身稻草人', unlockStage: 'LATE', owner: 'DEEPSEEK', requiredTags: ['DAMAGE_TRANSFER'] }],
  ['D03', { name: '人皮礼盒', unlockStage: 'MID', owner: 'DEEPSEEK', requiredTags: ['TRAP_BOX'] }],
  ['D04', { name: '高维狙击手', unlockStage: 'MID', owner: 'DEEPSEEK', requiredTags: ['SNIPER', 'RANGED'] }],
  ['D05', { name: '因果倒置师', unlockStage: 'LATE', owner: 'DEEPSEEK', requiredTags: ['CAUSAL_INVERT', 'RANGED'] }],
  ['D06', { name: '概念重锤手', unlockStage: 'LATE', owner: 'DEEPSEEK', requiredTags: ['BUFF_STRIP', 'MELEE'] }],
  ['E03', { name: '西崖木门·堵门本体', unlockStage: 'COLLAB', owner: 'DEEPSEEK', requiredTags: ['PHYSICAL_WALL', 'GATE_CAMP'] }],
  ['E06', { name: '坏档怀表', unlockStage: 'COLLAB', owner: 'DEEPSEEK', requiredTags: ['READ_ONLY_FIELD'] }],
  ['B05', { name: '平行宇宙投影', unlockStage: 'LATE', owner: 'ANTIGRAVITY', requiredTags: ['ECHO_CLONE'] }],
  ['B06', { name: '存档点寄生物', unlockStage: 'LATE', owner: 'ANTIGRAVITY', requiredTags: ['SAVE_POINT'] }],
  ['C01', { name: '伪人', unlockStage: 'EARLY', owner: 'ANTIGRAVITY', requiredTags: ['DISGUISE'] }],
  ['C05', { name: '扭曲护士', unlockStage: 'LATE', owner: 'ANTIGRAVITY', requiredTags: ['HEAL_CONVERT'] }],
  ['E01', { name: '失控的改写墨水团', unlockStage: 'COLLAB', owner: 'ANTIGRAVITY', requiredTags: ['IFF_BLACKOUT'] }],
  ['E04', { name: '碎裂的风铃', unlockStage: 'COLLAB', owner: 'ANTIGRAVITY', requiredTags: ['SOUND_RULE'] }],
  ['E05', { name: '切面投影（失控版）', unlockStage: 'COLLAB', owner: 'ANTIGRAVITY', requiredTags: ['POLYMORPH'] }],
];

interface Phase2BossExpectation {
  readonly name: string;
  readonly subtitle: string;
  readonly tier: BossConfig['tier'];
  readonly phases: readonly string[];
}

const PHASE2_BOSS_EXPECTATIONS: readonly (readonly [BossId, Phase2BossExpectation])[] = [
  ['BOSS_BRANCH', { name: '回档锚点怪', subtitle: '坏档枯枝', tier: 'SURFACE', phases: ['P1', 'P2'] }],
  ['BOSS_TYRANT', { name: '堵门暴君', subtitle: '零帧起手', tier: 'SURFACE', phases: ['P1', 'P2'] }],
  ['BOSS_LOOM', { name: '因果织布机', subtitle: '莫比乌斯', tier: 'SURFACE', phases: ['P1', 'P2'] }],
  ['BOSS_PSEUDO_GOD', { name: '高位阶伪神', subtitle: 'Lv.9999', tier: 'CROSS_TIMELINE', phases: ['P1', 'P2', 'P3'] }],
  ['BOSS_PARADOX_BOX', { name: '迷雾星海', subtitle: '嵌套悖论箱', tier: 'CROSS_TIMELINE', phases: ['P1', 'P2', 'P3'] }],
  ['BOSS_ABSOLUTE_NUM', { name: '绝对数值体', subtitle: '零帧一拳', tier: 'CROSS_TIMELINE', phases: ['P1', 'P2', 'P3'] }],
];

describe('DS-P2-01 全量 30 兵种与 8 大 Boss 静态配置表', () => {
  it('数量账：ALL_UNITS 31（PHASE2 19）/ COLLECTIBLE_UNITS 30 / ALL_BOSSES 8（PHASE2 6）', () => {
    expect(PHASE1_UNITS).toHaveLength(12);
    expect(PHASE2_UNITS).toHaveLength(19);
    expect(ALL_UNITS).toHaveLength(31);
    expect(COLLECTIBLE_UNITS).toHaveLength(30);
    expect(UNIT_CONFIG_MAP.size).toBe(31);

    expect(PHASE1_BOSSES).toHaveLength(2);
    expect(PHASE2_BOSSES).toHaveLength(6);
    expect(ALL_BOSSES).toHaveLength(8);
    expect(BOSS_CONFIG_MAP.size).toBe(8);

    expect(new Set(ALL_UNITS.map((unit) => unit.id)).size).toBe(31);
    expect(new Set(ALL_BOSSES.map((boss) => boss.id)).size).toBe(8);
    for (const unit of ALL_UNITS) {
      expect(UNIT_CONFIG_MAP.get(unit.id)).toBe(unit);
    }
    for (const boss of ALL_BOSSES) {
      expect(BOSS_CONFIG_MAP.get(boss.id)).toBe(boss);
    }

    expect(ALL_UNITS.filter((unit) => unit.inPhase1)).toHaveLength(12);
    expect(PHASE2_UNITS.every((unit) => !unit.inPhase1 && unit.draftWeight > 0)).toBe(true);
    expect(PHASE2_BOSSES.every((boss) => !boss.inPhase1)).toBe(true);
    expect(COLLECTIBLE_UNITS.every((unit) => unit.draftWeight > 0)).toBe(true);
    expect(COLLECTIBLE_UNITS.some((unit) => unit.id === 'D01_MINION')).toBe(false);
  });

  it('Phase 2 19 条兵种：12 简单 + 7 高难，阶段 / 归属 / 标签 / 字段符合工单', () => {
    const expectationMap = new Map<UnitId, Phase2UnitExpectation>(PHASE2_UNIT_EXPECTATIONS);
    expect(expectationMap.size).toBe(19);

    expect(PHASE2_UNITS.filter((unit) => unit.implementationOwner === 'DEEPSEEK')).toHaveLength(12);
    expect(PHASE2_UNITS.filter((unit) => unit.implementationOwner === 'ANTIGRAVITY')).toHaveLength(7);

    for (const unit of PHASE2_UNITS) {
      const exp = expectationMap.get(unit.id);
      expect(exp, unit.id).toBeDefined();
      if (!exp) continue;
      expect(unit.name, unit.id).toBe(exp.name);
      expect(unit.unlockStage, unit.id).toBe(exp.unlockStage);
      expect(unit.implementationOwner, unit.id).toBe(exp.owner);
      expect(unit.inPhase1, unit.id).toBe(false);
      expect(unit.draftWeight, unit.id).toBeGreaterThan(0);
      expect(unit.mechanismSummary.length, unit.id).toBeGreaterThan(0);
      expect(unit.counterSummary.length, unit.id).toBeGreaterThan(0);
      for (const tag of exp.requiredTags) {
        expect(unit.tags, `${unit.id}.tags`).toContain(tag);
      }
      for (const [key, value] of Object.entries(unit.stats)) {
        expect(Number.isInteger(value), `${unit.id}.stats.${key}`).toBe(true);
        expect(value, `${unit.id}.stats.${key}`).toBeGreaterThanOrEqual(0);
      }
      expect(unit.stats.maxHp, unit.id).toBeGreaterThan(0);
      expect(unit.stats.attackIntervalTicks, unit.id).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(unit.params)) {
        expect(Number.isInteger(value), `${unit.id}.params.${key}`).toBe(true);
        expect(value, `${unit.id}.params.${key}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('全部 31 条兵种配齐 deployCost(10~65，衍生小怪为 0) / baseDamage(30~150，< 200) / spriteId 并命中像素点阵', () => {
    expect(BASE_MAX_HP).toBe(1000);
    expect(DEPLOY_ENERGY_MAX).toBe(100);
    const baseDamageCap = BASE_MAX_HP / 5;

    for (const unit of ALL_UNITS) {
      const deployCost = unit.deployCost ?? -1;
      expect(Number.isInteger(deployCost), `${unit.id}.deployCost`).toBe(true);
      if (unit.id === 'D01_MINION') {
        expect(deployCost, 'D01_MINION.deployCost').toBe(0);
      } else {
        expect(deployCost, `${unit.id}.deployCost 下限`).toBeGreaterThanOrEqual(10);
        expect(deployCost, `${unit.id}.deployCost 上限`).toBeLessThanOrEqual(65);
        expect(deployCost, `${unit.id}.deployCost 能量池上限`).toBeLessThanOrEqual(
          DEPLOY_ENERGY_MAX,
        );
      }

      const baseDamage = unit.baseDamage ?? -1;
      expect(Number.isInteger(baseDamage), `${unit.id}.baseDamage`).toBe(true);
      expect(baseDamage, `${unit.id}.baseDamage 下限`).toBeGreaterThanOrEqual(30);
      expect(baseDamage, `${unit.id}.baseDamage 上限`).toBeLessThanOrEqual(150);
      expect(baseDamage, `${unit.id}.baseDamage 不得秒杀基地`).toBeLessThan(baseDamageCap);

      expect(unit.spriteId, `${unit.id}.spriteId`).toBe(unit.id);
      const sprite = PIXEL_SPRITE_MAP.get(unit.spriteId ?? '');
      expect(sprite, `${unit.id} 像素点阵`).toBeDefined();
      expect(sprite?.category, unit.id).toBe('UNIT');
      expect(sprite?.width, unit.id).toBe(16);
      expect(sprite?.height, unit.id).toBe(16);
    }
  });

  it('Phase 2 6 个 Boss：3 表层（P1/P2 无惩罚）+ 3 跨线（无坐标开局 / P1~P3 / 宇宙惩罚 > 0）', () => {
    const expectationMap = new Map<BossId, Phase2BossExpectation>(PHASE2_BOSS_EXPECTATIONS);
    expect(expectationMap.size).toBe(6);

    for (const boss of PHASE2_BOSSES) {
      const exp = expectationMap.get(boss.id);
      expect(exp, boss.id).toBeDefined();
      if (!exp) continue;
      expect(boss.name, boss.id).toBe(exp.name);
      expect(boss.subtitle, boss.id).toBe(exp.subtitle);
      expect(boss.tier, boss.id).toBe(exp.tier);
      expect(boss.inPhase1, boss.id).toBe(false);
      expect(boss.phases, boss.id).toEqual(exp.phases);

      if (exp.tier === 'CROSS_TIMELINE') {
        expect(boss.startsUncoordinated, boss.id).toBe(true);
        expect(boss.cosmicPenaltyRateBps, boss.id).toBeGreaterThan(0);
      } else {
        expect(boss.startsUncoordinated, boss.id).toBe(false);
        expect(boss.cosmicPenaltyRateBps, boss.id).toBe(0);
      }

      expect(Number.isInteger(boss.maxHp), boss.id).toBe(true);
      expect(boss.maxHp, boss.id).toBeGreaterThan(0);
      expect(Number.isInteger(boss.attack), boss.id).toBe(true);
      expect(boss.attack, boss.id).toBeGreaterThan(0);
      expect(Number.isInteger(boss.attackIntervalTicks), boss.id).toBe(true);
      expect(boss.attackIntervalTicks, boss.id).toBeGreaterThan(0);
      expect(boss.mechanismSummary.length, boss.id).toBeGreaterThan(0);
      expect(boss.counterSummary.length, boss.id).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(boss.params)) {
        expect(Number.isInteger(value), `${boss.id}.params.${key}`).toBe(true);
        expect(value, `${boss.id}.params.${key}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('全部 8 个 Boss 均配齐 baseDamage(90~160) / spriteId 并命中 24×24 像素点阵', () => {
    for (const boss of ALL_BOSSES) {
      const baseDamage = boss.baseDamage ?? -1;
      expect(Number.isInteger(baseDamage), `${boss.id}.baseDamage`).toBe(true);
      expect(baseDamage, `${boss.id}.baseDamage 下限`).toBeGreaterThanOrEqual(90);
      expect(baseDamage, `${boss.id}.baseDamage 上限`).toBeLessThanOrEqual(160);
      expect(boss.spriteId, `${boss.id}.spriteId`).toBe(boss.id);
      const sprite = PIXEL_SPRITE_MAP.get(boss.spriteId ?? '');
      expect(sprite, `${boss.id} 像素点阵`).toBeDefined();
      expect(sprite?.category, boss.id).toBe('BOSS');
      expect(sprite?.width, boss.id).toBe(24);
      expect(sprite?.height, boss.id).toBe(24);
    }
  });
});

describe('DS-P2-02 Phase 2 2D 粗描边精绘规范与挂载覆盖', () => {
  it('19 个 Phase 2 兵种精绘规范齐全：统一粗描边 #090612 + 主辅色 + 三形态演化 + 渲染挂载', () => {
    expect(PHASE2_CHARACTER_ART_SPECS).toHaveLength(19);
    const specIds = PHASE2_CHARACTER_ART_SPECS.map((spec) => spec.id);
    expect(new Set(specIds).size).toBe(19);
    expect(specIds.slice().sort()).toEqual(PHASE2_UNITS.map((unit) => unit.id).slice().sort());

    for (const spec of PHASE2_CHARACTER_ART_SPECS) {
      expect(spec.outlineColor, spec.id).toBe('#090612');
      expect(spec.silhouette.length, spec.id).toBeGreaterThan(0);
      expect(spec.signatureFeature.length, spec.id).toBeGreaterThan(0);
      expect(spec.formEvolution, spec.id).toHaveLength(3);
      for (const stage of spec.formEvolution) {
        expect(stage.length, spec.id).toBeGreaterThan(0);
      }
      expect(spec.primaryColors, spec.id).toHaveLength(2);
      expect(spec.secondaryColors, spec.id).toHaveLength(2);
      expect(spec.accentColors, spec.id).toHaveLength(2);
      for (const color of [...spec.primaryColors, ...spec.secondaryColors, ...spec.accentColors]) {
        expect(color, spec.id).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
      expect(hasPhase2CharacterArt(spec.id), spec.id).toBe(true);
    }
    expect(hasPhase2CharacterArt('A01')).toBe(false);
    expect(hasPhase2CharacterArt('D01_MINION')).toBe(false);
  });

  it('6 个 Phase 2 Boss 精绘规范齐全：统一粗描边 #090612 + 主辅色 + 三阶段演化 + 渲染挂载', () => {
    expect(PHASE2_BOSS_ART_SPECS).toHaveLength(6);
    const specIds = PHASE2_BOSS_ART_SPECS.map((spec) => spec.id);
    expect(new Set(specIds).size).toBe(6);
    expect(specIds.slice().sort()).toEqual(PHASE2_BOSSES.map((boss) => boss.id).slice().sort());

    for (const spec of PHASE2_BOSS_ART_SPECS) {
      expect(spec.outlineColor, spec.id).toBe('#090612');
      expect(spec.silhouette.length, spec.id).toBeGreaterThan(0);
      expect(spec.phaseEvolution, spec.id).toHaveLength(3);
      for (const stage of spec.phaseEvolution) {
        expect(stage.length, spec.id).toBeGreaterThan(0);
      }
      expect(spec.primaryColors, spec.id).toHaveLength(3);
      expect(spec.secondaryColors, spec.id).toHaveLength(2);
      expect(spec.accentColors, spec.id).toHaveLength(2);
      for (const color of [...spec.primaryColors, ...spec.secondaryColors, ...spec.accentColors]) {
        expect(color, spec.id).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
      expect(hasPhase2BossArt(spec.id), spec.id).toBe(true);
    }
    expect(hasPhase2BossArt('BOSS_LANDLADY')).toBe(false);
    expect(hasPhase2BossArt('BOSS_HIVE')).toBe(false);
  });

  it('像素点阵库总计 46 组（31 兵种 + 8 Boss + 2 基地 + 5 道具）', () => {
    expect(PIXEL_SPRITES).toHaveLength(46);
    expect(PIXEL_SPRITE_MAP.size).toBe(46);
  });
});

describe('DS-P2-04 残缺系统文案完善与效果触发器覆盖', () => {
  it('S01 ~ S08 补齐非空原创 flavorText 与 triggerHint，行为触发器一一对应', () => {
    expect(SYSTEM_BEHAVIORS).toHaveLength(8);
    expect(SYSTEM_BEHAVIOR_MAP.size).toBe(8);
    expect(SYSTEM_BEHAVIORS.map((behavior) => behavior.systemId)).toEqual([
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
      expect((system.flavorText ?? '').length, `${system.id}.flavorText`).toBeGreaterThan(0);
      expect((system.triggerHint ?? '').length, `${system.id}.triggerHint`).toBeGreaterThan(0);
      const behavior = SYSTEM_BEHAVIOR_MAP.get(system.id);
      expect(behavior?.systemId, system.id).toBe(system.id);
      expect(behavior?.triggerPhases.length, system.id).toBeGreaterThan(0);
      expect(typeof behavior?.trigger, system.id).toBe('function');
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
