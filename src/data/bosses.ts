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

/**
 * Phase 2 新增 Boss 静态配置表（6 个：3 个表层 Boss + 3 个跨时间线高难 Boss）。
 * 全整数数值，spriteId 与 id 一致，跨时间线 Boss 一律以无坐标态开局。
 */
export const PHASE2_BOSSES: readonly BossConfig[] = [
  // ---------------------------------------------------------------------------
  // 表层 Boss（3）
  // ---------------------------------------------------------------------------
  {
    id: 'BOSS_BRANCH',
    name: '回档锚点怪',
    subtitle: '坏档枯枝',
    tier: 'SURFACE',
    inPhase1: false,
    maxHp: 9000,
    attack: 170,
    attackRange: 460,
    attackIntervalTicks: 24,
    moveSpeed: 55,
    collisionRadius: 380,
    baseDamage: 105,
    spriteId: 'BOSS_BRANCH',
    startsUncoordinated: false,
    cosmicPenaltyRateBps: 0,
    phases: ['P1', 'P2'],
    mechanismSummary:
      'P1 枯枝挂满回档锚点，周期性从坏档里捞回已阵亡的兵种；首次打空会假死 5 秒（100 ticks）并以 50% 血再生。P2 坏档彻底迸裂，强制重抽 2 张牌并高频派锚点锁死复活坐标。',
    counterSummary: '假死窗口内不要交爆发技能，先清掉枯枝上的锚点再压 P2 血线。',
    params: {
      falseDeathWindowTicks: 100,
      anchorCount: 2,
      reviveHpBps: 5000,
      forcedRedraftCount: 2,
    },
  },
  {
    id: 'BOSS_TYRANT',
    name: '堵门暴君',
    subtitle: '零帧起手',
    tier: 'SURFACE',
    inPhase1: false,
    maxHp: 10000,
    attack: 190,
    attackRange: 420,
    attackIntervalTicks: 22,
    moveSpeed: 70,
    collisionRadius: 400,
    baseDamage: 120,
    spriteId: 'BOSS_TYRANT',
    startsUncoordinated: false,
    cosmicPenaltyRateBps: 0,
    phases: ['P1', 'P2'],
    mechanismSummary:
      'P1 开局直接堵住我方出兵口，周期性铺设重力力场把部队吸到门前；打空后进入 P2 零帧起手状态，夺舍 1 名我方前排并把暴君砸进阵型中央。',
    counterSummary: '留好击退与免控，别把主力堆在门口，P2 优先处理被夺舍单位。',
    params: {
      gravityFieldIntervalTicks: 80,
      gravityFieldRadius: 2000,
      possessCount: 1,
      dropOffsetX: 0,
    },
  },
  {
    id: 'BOSS_LOOM',
    name: '因果织布机',
    subtitle: '莫比乌斯',
    tier: 'SURFACE',
    inPhase1: false,
    maxHp: 11000,
    attack: 160,
    attackRange: 620,
    attackIntervalTicks: 26,
    moveSpeed: 45,
    collisionRadius: 440,
    baseDamage: 115,
    spriteId: 'BOSS_LOOM',
    startsUncoordinated: false,
    cosmicPenaltyRateBps: 0,
    phases: ['P1', 'P2'],
    mechanismSummary:
      '拥有 2 条命：第一条命被打空后织布机倒转 3 秒（60 ticks），把己方输出与冷却一起回卷重算；第二条命进入双线并行形态，同时用两条时间线夹击我方牌序。',
    counterSummary: '别在倒转窗口里倾泻大招，预留控制打断第二条命的双线合击。',
    params: {
      lives: 2,
      rewindTicks: 60,
      rewindWindowTicks: 60,
      bossRewindImmuneBps: 10000,
    },
  },

  // ---------------------------------------------------------------------------
  // 跨时间线高难 Boss（3）
  // ---------------------------------------------------------------------------
  {
    id: 'BOSS_PSEUDO_GOD',
    name: '高位阶伪神',
    subtitle: 'Lv.9999',
    tier: 'CROSS_TIMELINE',
    inPhase1: false,
    maxHp: 15000,
    attack: 230,
    attackRange: 520,
    attackIntervalTicks: 26,
    moveSpeed: 35,
    collisionRadius: 500,
    baseDamage: 145,
    spriteId: 'BOSS_PSEUDO_GOD',
    startsUncoordinated: true,
    cosmicPenaltyRateBps: 3000,
    phases: ['P1', 'P2', 'P3'],
    mechanismSummary:
      '三阶段位阶压制战：P1 带无坐标态与 3 层强制必成加护，所有常规攻击伤害被钳制为 1，只能靠真实伤害与机制削盾；P2 开启位阶反转，将受击伤害以 200% 反震；P3 伪神露馅，全屏等级压制并加速反情报自爆。',
    counterSummary: '先派 E02 照出坐标，再用真实伤害与系统削弱破加护，别用低倍率普攻刮痧。',
    params: {
      guaranteedProcBps: 10000,
      rankCrushDamageCap: 1,
      rankCrushThreshold: 9999,
      reflectBackBps: 20000,
    },
  },
  {
    id: 'BOSS_PARADOX_BOX',
    name: '迷雾星海',
    subtitle: '嵌套悖论箱',
    tier: 'CROSS_TIMELINE',
    inPhase1: false,
    maxHp: 16000,
    attack: 200,
    attackRange: 560,
    attackIntervalTicks: 28,
    moveSpeed: 30,
    collisionRadius: 520,
    baseDamage: 140,
    spriteId: 'BOSS_PARADOX_BOX',
    startsUncoordinated: true,
    cosmicPenaltyRateBps: 2800,
    phases: ['P1', 'P2', 'P3'],
    mechanismSummary:
      '三阶段嵌套箱庭战：战场被切成 3 间矛盾子房间（移动即死 / 静止即死 / 治疗转真实伤害），每 6 秒强制打乱顺序；P2 起箱子开始自我抹除下层房间，P3 分裂出 3 个悖论隔板并持续雾化视野。',
    counterSummary: '看清房间规则再移动与停步，优先打碎悖论隔板，不要盲目治疗。',
    params: {
      roomCount: 3,
      roomShuffleIntervalTicks: 120,
      selfEraseDelayTicks: 60,
      dividerEraseBps: 3500,
    },
  },
  {
    id: 'BOSS_ABSOLUTE_NUM',
    name: '绝对数值体',
    subtitle: '零帧一拳',
    tier: 'CROSS_TIMELINE',
    inPhase1: false,
    maxHp: 18000,
    attack: 260,
    attackRange: 480,
    attackIntervalTicks: 30,
    moveSpeed: 40,
    collisionRadius: 540,
    baseDamage: 160,
    spriteId: 'BOSS_ABSOLUTE_NUM',
    startsUncoordinated: true,
    cosmicPenaltyRateBps: 3200,
    phases: ['P1', 'P2', 'P3'],
    mechanismSummary:
      '三阶段数值碾压战：P1 血量翻倍且场地后侧藏有 3 座供能桩，未拆桩时常规机制强制失效；P2 零帧蓄力后一拳轰掉半屏单位；P3 全部供能桩过载自爆，数值体进入无硬直连拳状态。',
    counterSummary: '优先绕后拆掉 3 座供能桩解除机制压制，并在零帧蓄力预警时立刻散开阵型。',
    params: {
      pylonCount: 3,
      pylonHpBps: 2000,
      crushHalfScreenBps: 5000,
      baseOnePunchDamage: 260,
    },
  },
];

/** Phase 1 + Phase 2 全量 8 个 Boss 配置 */
export const ALL_BOSSES: readonly BossConfig[] = [...PHASE1_BOSSES, ...PHASE2_BOSSES];

/** Boss ID → 静态配置的只读索引表（索引全部 8 个 Boss） */
export const BOSS_CONFIG_MAP: ReadonlyMap<BossId, BossConfig> = new Map<BossId, BossConfig>(
  ALL_BOSSES.map((boss): [BossId, BossConfig] => [boss.id, boss]),
);
