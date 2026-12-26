import type { BossConfig, BossId } from '@/types';

/**
 * Phase 1 Boss 静态配置表（全整数数值，概率/倍率一律走 BPS_BASE = 10000）。
 * BOSS_LANDLADY：表层阴间 Boss；BOSS_HIVE：跨时间线终极 Boss 代表。
 */
export const PHASE1_BOSSES: readonly BossConfig[] = [
  {
    id: 'BOSS_LANDLADY',
    name: '记仇老板娘',
    subtitle: '废案裁缝',
    tier: 'SURFACE',
    inPhase1: true,
    maxHp: 6000,
    attack: 180,
    attackRange: 420,
    attackIntervalTicks: 24,
    moveSpeed: 60,
    collisionRadius: 360,
    baseDamage: 110,
    spriteId: 'BOSS_LANDLADY',
    startsUncoordinated: false,
    cosmicPenaltyRateBps: 0,
    phases: ['P1', 'P2'],
    mechanismSummary:
      'P1 破框吞牌：选牌倒计时未结束时提前破框入场，吃掉双方三选一中战力最高的 1 张牌，并永久禁用本回合双方「上回合输出最高」的兵种；P2 半血锁血（p2TriggerHpBps = 5000），将场地一角化为即死封锁区（触发前强制预警 30 ticks），并在血条处伪造假空血（fakeEmptyHpBps = 1500）诱导交大招。',
    counterSummary:
      '识破假空血不交关键爆发；在即死红线预警窗口内撤出封锁区，并围绕被禁用的 MVP 兵种提前准备替补体系。',
    params: {
      devourTopCardCount: 1,
      banMvpUnitCount: 1,
      p2TriggerHpBps: 5000,
      fakeEmptyHpBps: 1500,
      redlineLockRadius: 1800,
      redlineLockDurationTicks: 120,
      redlineWarningTicks: 30,
    },
  },
  {
    id: 'BOSS_HIVE',
    name: '废案母巢',
    subtitle: '同步化身',
    tier: 'CROSS_TIMELINE',
    inPhase1: true,
    maxHp: 12000,
    attack: 220,
    attackRange: 480,
    attackIntervalTicks: 24,
    moveSpeed: 40,
    collisionRadius: 460,
    baseDamage: 135,
    spriteId: 'BOSS_HIVE',
    startsUncoordinated: true,
    cosmicPenaltyRateBps: 2500,
    phases: ['P1', 'P2', 'P3'],
    mechanismSummary:
      'P1 灵魂锚点：4 名十倍体型装甲护卫进场，专给玩家单位和基地贴灵魂锚点，谁复活/读档谁被劫持进母巢陷阱格；P2 同步化身窗口：本体阵亡触发 8 秒（160 ticks）重组窗口，战场边缘与玩家卡槽 UI 同时刷出 3 个隐藏化身，漏掉任意 1 个即满血复活并永久免疫窗口期内用过的所有系统；P3 零号背刺：读取玩家历史日志，将历史胜率最高卡组与操作日志喂给 Boss 精准反制。',
    counterSummary:
      '先派调频过载雷达 E02 持续照射赋予坐标破除无坐标态，再逐个点掉 3 个隐藏化身（含 UI 化身）打断重组；P3 换用冷门残缺组合打乱历史日志反制。',
    params: {
      guardianCount: 4,
      guardianScaleBps: 100000,
      soulAnchorDurationTicks: 200,
      reformWindowTicks: 160,
      hiddenAvatarCount: 3,
      avatarHpBps: 2500,
      rewindCooldownTicks: 60,
    },
  },
];

/** Boss ID → 静态配置的只读索引表 */
export const BOSS_CONFIG_MAP: ReadonlyMap<BossId, BossConfig> = new Map<BossId, BossConfig>(
  PHASE1_BOSSES.map((boss): [BossId, BossConfig] => [boss.id, boss]),
);
