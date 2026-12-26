import type { SystemConfig, SystemId } from '@/types';

/**
 * 残缺系统静态配置表（完整覆盖 S01 ~ S08，全整数参数）。
 * conflictsWith 为对称冲突关系：同时携带时双方效果互相削弱（由核心判定器结算）。
 */
export const SYSTEM_CONFIGS: readonly SystemConfig[] = [
  {
    id: 'S01',
    name: '每日情报',
    positiveSummary: '选牌前偷看对手 2 张牌。',
    drawbackSummary: '偷看到的 1 真 1 假，不告知真伪；与 S04 阴间聊天群同时携带时互相削弱。',
    conflictsWith: ['S04'],
    maxTriggersPerMatch: -1,
    params: {
      peekCardCount: 2,
      fakeCardCount: 1,
      conflictWeakenBps: 5000,
    },
  },
  {
    id: 'S02',
    name: '打卡签到',
    positiveSummary: '每回合白嫖额外兵力与额外选牌。',
    drawbackSummary: '每签 1 次，对手下回合全队伤害 +15%。',
    conflictsWith: [],
    maxTriggersPerMatch: -1,
    params: {
      bonusUnitCount: 3,
      extraDraftCount: 1,
      enemyDamageBonusBps: 1500,
    },
  },
  {
    id: 'S03',
    name: '残缺模拟器',
    positiveSummary: '开战前推演一次胜负结果。',
    drawbackSummary: '只显示胜/负不给过程，消耗的资源不返还。',
    conflictsWith: [],
    maxTriggersPerMatch: -1,
    params: {
      simulatePerRound: 1,
      resourceCost: 1,
    },
  },
  {
    id: 'S04',
    name: '阴间聊天群',
    positiveSummary: '随机偷取对手 1 个强力 Buff。',
    drawbackSummary: '同时暴露自己手里最核心的 1 张兵种牌；与 S01 每日情报同时携带时互相削弱。',
    conflictsWith: ['S01'],
    maxTriggersPerMatch: -1,
    params: {
      stealBuffCount: 1,
      exposedCoreCardCount: 1,
      conflictWeakenBps: 5000,
    },
  },
  {
    id: 'S05',
    name: '深蓝透支加点',
    positiveSummary: '本回合指定 1 个兵种战力翻倍。',
    drawbackSummary: '下回合该兵种强制休眠无法出战；与 S08 因果典当行同时携带时互相削弱。',
    conflictsWith: ['S08'],
    maxTriggersPerMatch: -1,
    params: {
      targetUnitCount: 1,
      powerMultiplierBps: 20000,
      sleepRounds: 1,
      conflictWeakenBps: 5000,
    },
  },
  {
    id: 'S06',
    name: '善恶双面切换',
    positiveSummary: '友军阵亡时给队友回血（善面）或爆炸伤敌（恶面）。',
    drawbackSummary: '每 5 秒随机强制切换善恶，可能炸残队友或奶对面。',
    conflictsWith: [],
    maxTriggersPerMatch: -1,
    params: {
      flipIntervalTicks: 100,
      goodHealBps: 2000,
      evilDamageBps: 3000,
    },
  },
  {
    id: 'S07',
    name: '前辈遗言',
    positiveSummary: '继承上局战败者的 1 个强力被动（晴天娃娃）。',
    drawbackSummary: '触发 2 次后必定自毁并扣士气。',
    conflictsWith: [],
    maxTriggersPerMatch: 2,
    params: {
      inheritPassiveCount: 1,
      selfDestructTriggerCount: 2,
      moraleLoss: 1,
    },
  },
  {
    id: 'S08',
    name: '因果典当行',
    positiveSummary: '立刻召唤 1 只随机高阶后期兵种。',
    drawbackSummary: '典当本回合复活判定，己方全员无法复活；与 S05 深蓝透支加点同时携带时互相削弱。',
    conflictsWith: ['S05'],
    maxTriggersPerMatch: -1,
    params: {
      summonCount: 1,
      reviveBlockRounds: 1,
      conflictWeakenBps: 5000,
    },
  },
];

/** 残缺系统 ID → 静态配置的只读索引表 */
export const SYSTEM_CONFIG_MAP: ReadonlyMap<SystemId, SystemConfig> = new Map<
  SystemId,
  SystemConfig
>(SYSTEM_CONFIGS.map((system): [SystemId, SystemConfig] => [system.id, system]));
