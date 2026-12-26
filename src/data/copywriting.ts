import type { DeathExhibitConfig, QuickPhraseConfig, StoryFragmentConfig } from '@/types';

/**
 * 原创脱敏文案库（100%《琉璃箱庭：废案回收站》世界观，不含任何第三方专有名词）。
 * 碎片墙 / 快捷短语 / 失败者陈列室三套配置均为静态只读数据，无自由文本输入设计。
 */

/** 废案碎片墙条目（解锁死法数量后拼出被墨水涂黑的《琉璃箱庭》正作碎片） */
export const STORY_FRAGMENTS: readonly StoryFragmentConfig[] = [
  {
    id: 'FRAGMENT_01',
    title: '东站台 · 末班车票',
    unlockDeathCount: 5,
    locationTag: '东站台',
    redactedText:
      '第 [墨水涂黑] 次末班车的检票口只剩半张车票，背面写着：不要把 [墨水涂黑] 带上车，也不要在南灯塔熄灯前回头。',
    teaserHook: '东站台的广播每晚只播一遍，念到的名字会被 [墨水涂黑] 轻轻划掉。',
  },
  {
    id: 'FRAGMENT_02',
    title: '西崖木门 · 门后的脚步声',
    unlockDeathCount: 10,
    locationTag: '西崖木门',
    redactedText:
      '木门每被推开一次，门后的脚步声就会多出 [墨水涂黑] 下；门缝里塞着的纸条只剩一句：「门是给 [墨水涂黑] 留的，不是给你」。',
    teaserHook: '西崖木门从来没有上锁，但没有人记得自己是怎么走出来的。',
  },
  {
    id: 'FRAGMENT_03',
    title: '南灯塔 · 第七圈灯影',
    unlockDeathCount: 15,
    locationTag: '南灯塔',
    redactedText:
      '灯塔的光扫过第 [墨水涂黑] 圈时，海面上会浮起一行被改写墨水泡开的字迹：第 0 号诺言屿并未 [墨水涂黑]。',
    teaserHook: '南灯塔的守灯人只数到六，第七圈永远留给 [墨水涂黑]。',
  },
  {
    id: 'FRAGMENT_04',
    title: '千逐失控切面 · 裂缝里的回音',
    unlockDeathCount: 20,
    locationTag: '千逐失控切面',
    redactedText:
      '切面裂开的瞬间，所有时间线同时听见同一句回音：「把 [墨水涂黑] 还给我」；回音结束后，切面上多出一道没有编号的 [墨水涂黑]。',
    teaserHook: '千逐失控切面从不愈合，它只是把伤口借给了下一条时间线。',
  },
  {
    id: 'FRAGMENT_05',
    title: '改写墨水 · 未干的第 0 页',
    unlockDeathCount: 25,
    locationTag: '里·诺言屿',
    redactedText:
      '改写墨水本应抹去废案，却把被删掉的 [墨水涂黑] 一字不漏地抄回了里·诺言屿；第 0 页的落款处，只剩一枚被泡花的 [墨水涂黑] 印章。',
    teaserHook: '所有废案都以为自己是意外，只有改写墨水记得它们原本的名字。',
  },
  {
    id: 'FRAGMENT_06',
    title: '玻璃温室 · 晴天娃娃登记簿',
    unlockDeathCount: 30,
    locationTag: '玻璃温室顶棚',
    redactedText:
      '登记簿上每一只晴天娃娃都对应一次离谱死法，最后一页写着：「第 [墨水涂黑] 号：死于太顺」，后面的批注被墨水涂黑了三遍。',
    teaserHook: '温室顶棚的晴天娃娃会随风转动，据说它们在替主人挑下一个倒霉蛋。',
  },
  {
    id: 'FRAGMENT_07',
    title: '诺言屿外环 · 雾里的钟声',
    unlockDeathCount: 35,
    locationTag: '诺言屿外环',
    redactedText:
      '雾里的钟声敲到第 [墨水涂黑] 下时，靠近度会短暂失效；有人说那是正作里 [墨水涂黑] 留下的回声，也有人说那是废案在敲门。',
    teaserHook: '钟声停下之后，诺言屿外环的雾会变薄一寸，刚好够看清 [墨水涂黑]。',
  },
  {
    id: 'FRAGMENT_08',
    title: '废案回收站 · 退件邮戳',
    unlockDeathCount: 40,
    locationTag: '废案回收站',
    redactedText:
      '退件邮戳盖着同一个日期：第 [墨水涂黑] 次失败；收件人一栏被反复改写，最后只剩下「里·诺言屿 · [墨水涂黑] 收」。',
    teaserHook: '每封退件都会回到废案回收站，唯独寄往东站台的那一封，至今没有回执。',
  },
];

/** 预设阴间快捷短语（四大分类，每类 5 条，严禁自由文字输入） */
export const QUICK_PHRASES: readonly QuickPhraseConfig[] = [
  // TAUNT：嘲讽
  {
    id: 'PHRASE_TAUNT_01',
    category: 'TAUNT',
    label: '站桩白嫖',
    text: '有本事别动，我红绿灯猎手看不见你。',
  },
  {
    id: 'PHRASE_TAUNT_02',
    category: 'TAUNT',
    label: '太顺警告',
    text: '别太顺，顺境值满了老板娘就来给你量体裁衣。',
  },
  {
    id: 'PHRASE_TAUNT_03',
    category: 'TAUNT',
    label: '堵门问候',
    text: '开门，送快递的，落地堵门怪已到门口。',
  },
  {
    id: 'PHRASE_TAUNT_04',
    category: 'TAUNT',
    label: '反伤嘲讽',
    text: '打我呀，镜面行者就喜欢听响。',
  },
  {
    id: 'PHRASE_TAUNT_05',
    category: 'TAUNT',
    label: '晴天娃娃',
    text: '温室顶棚还有空位，要不要给你留个挂钩？',
  },

  // COOP：合作
  {
    id: 'PHRASE_COOP_01',
    category: 'COOP',
    label: '先打雷达',
    text: '我先拆雷达，你别乱点刷新！',
  },
  {
    id: 'PHRASE_COOP_02',
    category: 'COOP',
    label: '清小怪',
    text: '泥头车锁血了，先清小怪再集火！',
  },
  {
    id: 'PHRASE_COOP_03',
    category: 'COOP',
    label: '点化身',
    text: '母巢开窗口了，三个化身一人一半！',
  },
  {
    id: 'PHRASE_COOP_04',
    category: 'COOP',
    label: '别交大招',
    text: '那是假空血，大招先留着！',
  },
  {
    id: 'PHRASE_COOP_05',
    category: 'COOP',
    label: '甩锚点',
    text: '锚点我扛，你专心打输出。',
  },

  // FAKE_ANNOUNCE：伪装系统公告
  {
    id: 'PHRASE_FAKE_ANNOUNCE_01',
    category: 'FAKE_ANNOUNCE',
    label: '系统优化',
    text: '【系统公告】检测到您过于顺风，已自动为您优化配队。',
  },
  {
    id: 'PHRASE_FAKE_ANNOUNCE_02',
    category: 'FAKE_ANNOUNCE',
    label: '网络正常',
    text: '【系统公告】对手网络正常，您的网络也没有波动，请放心继续。',
  },
  {
    id: 'PHRASE_FAKE_ANNOUNCE_03',
    category: 'FAKE_ANNOUNCE',
    label: '已选堵门',
    text: '【系统公告】对手已锁定落地堵门怪 ×3，建议提前摆好迎宾阵。',
  },
  {
    id: 'PHRASE_FAKE_ANNOUNCE_04',
    category: 'FAKE_ANNOUNCE',
    label: '卡池维护',
    text: '【系统公告】墨水池正在维护，您的下一张牌已被涂黑，请盲选。',
  },
  {
    id: 'PHRASE_FAKE_ANNOUNCE_05',
    category: 'FAKE_ANNOUNCE',
    label: '制裁预告',
    text: '【系统公告】顺境值已拉满，制裁正在赶来的路上，请保持微笑。',
  },

  // FAKE_AD：纯整活假广告
  {
    id: 'PHRASE_FAKE_AD_01',
    category: 'FAKE_AD',
    label: '假广告·回血',
    text: '【假广告】看 30 秒即可领取 1 颗心（本广告纯整活，不跳转）。',
  },
  {
    id: 'PHRASE_FAKE_AD_02',
    category: 'FAKE_AD',
    label: '假广告·提速',
    text: '【假广告】开通 2 倍速仅需 0 元，代价是对手也变成 2 倍速。',
  },
  {
    id: 'PHRASE_FAKE_AD_03',
    category: 'FAKE_AD',
    label: '假广告·复活',
    text: '【假广告】复活甲杂兵限时返场，买三送一，送的那只读条 3 秒。',
  },
  {
    id: 'PHRASE_FAKE_AD_04',
    category: 'FAKE_AD',
    label: '假广告·护肝',
    text: '【假广告】熬夜打游戏伤肝？试试改写墨水，一抹就忘。',
  },
  {
    id: 'PHRASE_FAKE_AD_05',
    category: 'FAKE_AD',
    label: '假广告·晴娃',
    text: '【假广告】温室顶棚晴天娃娃定制，记录你的每一次离谱死法。',
  },
];

/** 失败者陈列室：晴天娃娃离谱死法词条（可关联残缺系统 S01 ~ S08） */
export const DEATH_EXHIBITS: readonly DeathExhibitConfig[] = [
  {
    id: 'EXHIBIT_01',
    title: '晴天娃娃 No.001 · 假弹窗遮眼',
    causeTag: 'UI诈骗',
    description:
      '被假广告弹窗挡得严严实实，关闭按钮还会缩到角落躲猫猫；等他终于点掉弹窗，脚下已经是改写墨水桶。',
    relatedSystemId: null,
  },
  {
    id: 'EXHIBIT_02',
    title: '晴天娃娃 No.002 · 签到签到手软',
    causeTag: '顺境反噬',
    description:
      '每回合打卡签到领兵领到手抽筋，结果给对手叠了满层 +15% 伤害，被一口气吹成风筝挂上顶棚。',
    relatedSystemId: 'S02',
  },
  {
    id: 'EXHIBIT_03',
    title: '晴天娃娃 No.003 · 深蓝透支爆卡',
    causeTag: '残缺副作用',
    description:
      '深蓝透支加点全押一个大哥，翻倍时确实威风；下回合大哥强制休眠，他被一群泥头小车仔抬走。',
    relatedSystemId: 'S05',
  },
  {
    id: 'EXHIBIT_04',
    title: '晴天娃娃 No.004 · 善恶抽到恶面',
    causeTag: '友军误伤',
    description:
      '善恶双面切换准时翻到恶面，友军阵亡炸出一圈火花，没伤到敌人，先把自己送上了挂钩。',
    relatedSystemId: 'S06',
  },
  {
    id: 'EXHIBIT_05',
    title: '晴天娃娃 No.005 · 典当复活判定',
    causeTag: '复活被没收',
    description:
      '因果典当行换来的高阶兵种还没捂热，自己的复活判定已经先被典当；当场去世，概不赎回。',
    relatedSystemId: 'S08',
  },
  {
    id: 'EXHIBIT_06',
    title: '晴天娃娃 No.006 · 假情报冲锋',
    causeTag: '情报误判',
    description:
      '把每日情报里那条假消息当圣旨，全军直冲即死封锁区，红线亮起时他还以为自己赢麻了。',
    relatedSystemId: 'S01',
  },
  {
    id: 'EXHIBIT_07',
    title: '晴天娃娃 No.007 · 前辈遗言自毁',
    causeTag: '自毁扣士气',
    description:
      '继承的前辈被动确实好用，可惜触发两次就自毁扣士气；第三次想触发时，人已经没了。',
    relatedSystemId: 'S07',
  },
  {
    id: 'EXHIBIT_08',
    title: '晴天娃娃 No.008 · 群聊暴露核心牌',
    causeTag: '核心牌泄底',
    description:
      '阴间聊天群偷 Buff 偷得正开心，顺手把自己最核心的兵种牌亮给对手，下一回合被针对到原地蒸发。',
    relatedSystemId: 'S04',
  },
  {
    id: 'EXHIBIT_09',
    title: '晴天娃娃 No.009 · 模拟器只显示胜',
    causeTag: '推演失真',
    description:
      '残缺模拟器推演出一个漂亮的「胜」字，过程不给、资源不退；真正开打后，他连怎么输的都没看见。',
    relatedSystemId: 'S03',
  },
  {
    id: 'EXHIBIT_10',
    title: '晴天娃娃 No.010 · 站桩看戏',
    causeTag: '规则处刑',
    description:
      '面对红绿灯猎手还站在原地摆造型，被暴击一枪送走；临终遗言：「我不是移动目标啊」。',
    relatedSystemId: null,
  },
];
