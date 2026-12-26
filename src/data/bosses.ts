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
    phases: ['P1', 'P2', 'P3'],
    mechanismSummary:
      '三阶段撤退进化战（每阶段独立 2000 血锁血，禁一套秒杀）：P1 破框吞牌并禁用上回合 MVP；打空后撤退穹顶幕间休整（返还 +30 能量并派镜面鹅群护卫）；P2 绯红双剪形态返场，触发假空血诈骗与 30 tick 红线即死封锁；P3 觉醒丝线轮盘形态返场，高频交替双角红线处刑。',
    counterSummary:
      '击退阶段时趁幕间快速清护卫并攒费换反制牌；识破 P2 假空血，并在 P2/P3 红线预警窗口内撤出封锁区。',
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
      '三阶段撤退进化战（独立血条 3500 / 4000 / 4500）：P1 生物茧壳无坐标态，派 4 名高血护卫并贴灵魂锚点；打空后撤退幕间（返还 +30 能量并派复活甲鹅群试探）；P2 裂壳复眼返场，同步刷出 3 个隐藏化身（战场边缘 + 2 个 UI 角落，点爆全部削去 50% 当前阶段血量，超时则免疫当前系统）；P3 零号叙事觉醒返场，读取历史日志封禁主力并高频贴灵魂锚点。',
    counterSummary:
      'P1 先派 E02 雷达照出坐标；P2 迅速点爆 3 个隐藏化身重创母巢；P3 切换冷门组合并把握幕间休整喘息。',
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
