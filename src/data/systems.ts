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
    flavorText: '每天准时推送半真半假的小道情报，信了算你倒霉。',
    triggerHint: '选牌阶段触发，展示对方牌池中的真牌与诱饵各一半。',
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
    flavorText: '连续签到送三个杂兵，代价是对面全员打了鸡血。',
    triggerHint: '每回合备战触发，额外获得兵力与 1 次选牌，同时给对手叠增伤。',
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
    flavorText: '跑一次残缺模拟器只告诉你能不能赢，绝不告诉你为什么。',
    triggerHint: '开战前触发，按双方战力估算给出单次胜/负预言。',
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
    flavorText: '在阴间群里潜水顺手偷个 Buff，结果自己底牌也被群友看光。',
    triggerHint: '选牌前触发，随机偷取 1 个增益但同时曝光己方 1 张核心牌。',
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
    flavorText: '熬夜加点一时爽，下回合指定兵种直接睡死过去。',
    triggerHint: '备战阶段触发，指定 1 个兵种战力翻倍并让其下回合休眠。',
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
    flavorText: '善恶人格每 5 秒按表切换，奶队友还是炸队友全看当前脸色。',
    triggerHint: '友军阵亡或周期 tick 时触发，按当前善恶面生效回血或爆炸。',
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
    flavorText: '上一位战败前辈把被动塞进晴天娃娃，触发两次就原地自爆。',
    triggerHint: '回合末触发，首次继承前辈被动，第二次触发直接自毁扣士气。',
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
    flavorText: '把本回合的复活权典当出去，换一只不知道从哪冒出来的后期兵。',
    triggerHint: '备战阶段触发，召唤 1 只随机高阶兵种，代价是本回合己方全员禁复活。',
  },
];

/** 残缺系统 ID → 静态配置的只读索引表 */
export const SYSTEM_CONFIG_MAP: ReadonlyMap<SystemId, SystemConfig> = new Map<
  SystemId,
  SystemConfig
>(SYSTEM_CONFIGS.map((system): [SystemId, SystemConfig] => [system.id, system]));
