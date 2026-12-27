/**
 * Phase 2 新增 19 兵种 + 6 Boss 的 2D 粗描边暗黑琉璃怪谈精绘美术规范表。
 * 与 CharacterArtRenderer / BossArtRenderer 的矢量精绘挂载接口一一对应：
 * - outlineColor 统一为粗深色描边 #090612；
 * - silhouette 描述特征剪影，primary / secondary / accent 为分层渐变主辅色；
 * - formEvolution 为三形态（常态 / 强化 / 失控或 P1 / P2 / P3）演化要点。
 */

export interface Phase2CharacterArtSpec {
  readonly id: string;
  readonly name: string;
  readonly silhouette: string;
  readonly signatureFeature: string;
  readonly outlineColor: string;
  readonly primaryColors: readonly [string, string];
  readonly secondaryColors: readonly [string, string];
  readonly accentColors: readonly [string, string];
  readonly formEvolution: readonly [string, string, string];
}

export interface Phase2BossArtSpec {
  readonly id: string;
  readonly name: string;
  readonly silhouette: string;
  readonly outlineColor: string;
  readonly primaryColors: readonly [string, string, string];
  readonly secondaryColors: readonly [string, string];
  readonly accentColors: readonly [string, string];
  readonly phaseEvolution: readonly [string, string, string];
}

const OUTLINE = '#090612';

/** 19 个 Phase 2 新增兵种的 2D 粗描边精绘规范 */
export const PHASE2_CHARACTER_ART_SPECS: readonly Phase2CharacterArtSpec[] = [
  {
    id: 'A03', name: '系统猎犬',
    silhouette: '前倾四足机械犬剪影，细长天线与张口獠牙',
    signatureFeature: '头顶青色系统天线、绯红复眼面罩、肩背芯片散热鳍',
    outlineColor: OUTLINE,
    primaryColors: ['#62e6d8', '#1f7a82'],
    secondaryColors: ['#2a3350', '#4a5a86'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    formEvolution: ['常态：低伏追踪姿态，天线规律闪烁', '强化：背鳍展开并亮起青色扫描波', '失控：复眼转红并拖出撕咬残影'],
  },
  {
    id: 'A04', name: '静音仲裁者',
    silhouette: '高耸肩兜帽法袍剪影，悬浮静音法环',
    signatureFeature: '面部哑光声波面罩、胸口被划掉的扬声器徽记、环形声波法阵',
    outlineColor: OUTLINE,
    primaryColors: ['#62e6d8', '#1f7a82'],
    secondaryColors: ['#2b2448', '#4a3f78'],
    accentColors: ['#e8fffb', '#ffd166'],
    formEvolution: ['常态：静音法环缓慢旋转，声波纹路收束', '强化：法环分裂双层并扩大静音结界', '失控：法袍鼓胀，声波倒流为黑色静默漩涡'],
  },
  {
    id: 'A06', name: '越界处刑官',
    silhouette: '宽肩重甲执刑者剪影，斜扛长柄处刑戟',
    signatureFeature: '金色单眼面甲、戟刃上的红线界标、腰间越界锁链',
    outlineColor: OUTLINE,
    primaryColors: ['#ffd166', '#b8862a'],
    secondaryColors: ['#3a2a1e', '#6b4a2a'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    formEvolution: ['常态：长戟顿地，界标红线贴地延伸', '强化：面甲亮起执行倒计时，锁链绷直', '失控：界标爆裂，戟刃化作瞬移红痕'],
  },
  {
    id: 'B02', name: 'SL 死士',
    silhouette: '低重心持刃步兵剪影，头盔嵌着存档盘',
    signatureFeature: '青色读档进度环、背后插着三枚存档卡带、手中短刃',
    outlineColor: OUTLINE,
    primaryColors: ['#40548f', '#27345c'],
    secondaryColors: ['#62e6d8', '#245e6e'],
    accentColors: ['#f4f7ff', '#ffd166'],
    formEvolution: ['常态：头盔存档盘缓慢旋转，读档环半亮', '强化：每复活一次叠加青色加速残影', '失控：进度环碎裂，三枚卡带同时闪烁'],
  },
  {
    id: 'B03', name: '时间债主',
    silhouette: '瘦高礼帽风衣债主剪影，手提沙漏账本',
    signatureFeature: '礼帽金边、胸前因果债契、漏沙总在倒流的怀表沙漏',
    outlineColor: OUTLINE,
    primaryColors: ['#4c3a78', '#2c2148'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    formEvolution: ['常态：风衣下摆微扬，沙漏金沙下坠', '强化：债契亮起红字，金链缠上手臂', '失控：沙漏倒悬，风衣化作讨债账页旋涡'],
  },
  {
    id: 'C06', name: '替身稻草人',
    silhouette: '十字木架撑起的破布稻草人剪影，歪戴草帽',
    signatureFeature: '紫色替身丝线、缝补布面、胸口绯红稻草结',
    outlineColor: OUTLINE,
    primaryColors: ['#5c4335', '#3a2a24'],
    secondaryColors: ['#d9b26a', '#a07a3a'],
    accentColors: ['#a78bfa', '#ff2e55'],
    formEvolution: ['常态：草帽随呼吸轻晃，丝线垂落', '强化：丝线绷紧连向远处目标，布面鼓胀', '失控：替身草偶从背后浮出并同步摆臂'],
  },
  {
    id: 'D03', name: '人皮礼盒',
    silhouette: '敦实礼盒剪影，顶盖系着宽缎带并露出牙齿',
    signatureFeature: '盒盖缝隙里的绯红双眼、金色蝴蝶结、底部小爪',
    outlineColor: OUTLINE,
    primaryColors: ['#ff2e55', '#8f1630'],
    secondaryColors: ['#3b1d2c', '#ffd166'],
    accentColors: ['#f4f7ff', '#a78bfa'],
    formEvolution: ['常态：盒盖轻微起伏，缎带飘动', '强化：盒盖半开露出锁链与白牙', '失控：礼盒完全张开，紫色禁锢雾喷出'],
  },
  {
    id: 'D04', name: '高维狙击手',
    silhouette: '单膝跪姿修长狙击手剪影，超长狙击枪横贯画面',
    signatureFeature: '枪口高维裂隙环、青色瞄准镜、斗篷上的维度坐标刻痕',
    outlineColor: OUTLINE,
    primaryColors: ['#4c3f86', '#2a2448'],
    secondaryColors: ['#62e6d8', '#1f7a82'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    formEvolution: ['常态：瞄准镜青色十字锁定，枪身稳定', '强化：枪口裂隙环扩张，充能粒子汇聚', '失控：整条枪管被空间裂缝包裹并贯穿屏幕'],
  },
  {
    id: 'D05', name: '因果倒置师',
    silhouette: '倒三角斗篷术士剪影，头顶悬浮反向沙漏环',
    signatureFeature: '双环因果天平、上下相反的箭头纹、青金双色沙漏',
    outlineColor: OUTLINE,
    primaryColors: ['#2a6e68', '#173d3b'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#62e6d8', '#f4f7ff'],
    formEvolution: ['常态：反向沙漏环缓慢对转，斗篷垂落', '强化：上下箭头同时点亮，因果丝线倒流', '失控：斗篷上下翻转，目标与施术者因果缠绕'],
  },
  {
    id: 'D06', name: '概念重锤手',
    silhouette: '敦厚重甲巨汉剪影，双手高举夸张概念巨锤',
    signatureFeature: '锤头金色概念符文、胸甲橙红裂纹、铁链护腕',
    outlineColor: OUTLINE,
    primaryColors: ['#8f2f2f', '#5a1f1f'],
    secondaryColors: ['#2a3350', '#ffd166'],
    accentColors: ['#ff8a3d', '#f4f7ff'],
    formEvolution: ['常态：重锤后举蓄力，裂纹微亮', '强化：锤头符文燃起橙红光，铁链绷紧', '失控：重锤砸地，概念冲击波呈环状扩散'],
  },
  {
    id: 'E03', name: '西崖木门·堵门本体',
    silhouette: '竖立巨型雕花木门剪影，门环化作双目',
    signatureFeature: '金色门环双瞳、青色门缝符文、西崖裂纹木纹',
    outlineColor: OUTLINE,
    primaryColors: ['#725034', '#4a3222'],
    secondaryColors: ['#62e6d8', '#1f7a82'],
    accentColors: ['#ffd166', '#ff2e55'],
    formEvolution: ['常态：木门紧闭，门环微晃，符文脉动', '强化：木门渗出青光，门缝符文逐格点亮', '失控：门轴轰然洞开，蓄力冲击波从门内喷薄'],
  },
  {
    id: 'E06', name: '坏档怀表',
    silhouette: '悬浮巨型怀表剪影，表链垂落如触须',
    signatureFeature: '碎裂表镜后的单只绯红竖瞳、错乱青色表针、坏档紫雾',
    outlineColor: OUTLINE,
    primaryColors: ['#5a3d86', '#33224a'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#62e6d8', '#ff2e55'],
    formEvolution: ['常态：表针逆行抖动，表链轻摆', '强化：青色只读光环外扩，紫雾溢出表壳', '失控：表镜彻底炸裂，坏档方块向四周崩解'],
  },
  {
    id: 'B05', name: '平行宇宙投影',
    silhouette: '主投影与侧后方残影双人重叠剪影',
    signatureFeature: '半透明青色主影、紫色平行残影、胸前时间线裂缝',
    outlineColor: OUTLINE,
    primaryColors: ['#62e6d8', '#24757e'],
    secondaryColors: ['#35508a', '#1c2a4e'],
    accentColors: ['#a78bfa', '#f4f7ff'],
    formEvolution: ['常态：单一青色投影，残影若隐若现', '强化：紫色残影分离并与动作延迟同步', '失控：三层平行投影同时开火'],
  },
  {
    id: 'B06', name: '存档点寄生物',
    silhouette: '蘑菇状晶体寄生体与底座合成剪影',
    signatureFeature: '青色发光菌盖、底座存档水晶、紫色孢子触须',
    outlineColor: OUTLINE,
    primaryColors: ['#2f6b3a', '#1d4427'],
    secondaryColors: ['#62e6d8', '#1f7a82'],
    accentColors: ['#a78bfa', '#ff2e55'],
    formEvolution: ['常态：菌盖呼吸鼓动，孢子缓缓上升', '强化：底座存档水晶点亮，触须缠绕底座', '失控：菌盖裂开发出青色复活脉冲'],
  },
  {
    id: 'C01', name: '伪人',
    silhouette: '溜肩连帽人形剪影，面具轮廓略微歪斜',
    signatureFeature: '惨白不对称为度的双眼、拉链裂口、袖口隐藏短刃',
    outlineColor: OUTLINE,
    primaryColors: ['#8893a3', '#5a6370'],
    secondaryColors: ['#232a3a', '#37415a'],
    accentColors: ['#ff2e55', '#a78bfa'],
    formEvolution: ['常态：兜帽低垂，面部伪装像素闪烁', '强化：面具出现裂纹并从缝隙渗出紫光', '失控：面具脱落露出绯红真容与利爪'],
  },
  {
    id: 'C05', name: '扭曲护士',
    silhouette: '宽裙护士剪影，一手提着夸张巨型针筒',
    signatureFeature: '染血护士帽、翠绿药液针筒、背后扭曲的输液管触手',
    outlineColor: OUTLINE,
    primaryColors: ['#e8eef8', '#a8b6cf'],
    secondaryColors: ['#ff2e55', '#8f1630'],
    accentColors: ['#5cff9d', '#1f6b45'],
    formEvolution: ['常态：针筒滴落绿色药液，裙摆轻摆', '强化：背后输液管展开成触手，眼睛亮绿', '失控：针筒炸裂成翠绿雾团，裙摆染红'],
  },
  {
    id: 'E01', name: '失控的改写墨水团',
    silhouette: '摊开流淌的不规则墨团剪影，边缘滴落触须',
    signatureFeature: '团身多只白色眼睛、紫色墨水漩涡、青色涂改条纹',
    outlineColor: OUTLINE,
    primaryColors: ['#4c2e86', '#2a1c4a'],
    secondaryColors: ['#62e6d8', '#1f7a82'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    formEvolution: ['常态：墨团缓慢蠕动，滴落墨滴', '强化：白色眼睛睁开并浮现青色改写纹', '失控：墨团炸开成墨潮，吞没地面区域'],
  },
  {
    id: 'E04', name: '碎裂的风铃',
    silhouette: '悬挂玻璃风铃串剪影，底部碎裂成尖片',
    signatureFeature: '金色铃舌、青色声波纹、玻璃裂纹与坠落碎屑',
    outlineColor: OUTLINE,
    primaryColors: ['#ffd166', '#b8862a'],
    secondaryColors: ['#62e6d8', '#1f7a82'],
    accentColors: ['#f4f7ff', '#ff2e55'],
    formEvolution: ['常态：风铃轻晃，青色声波纹一圈圈荡开', '强化：玻璃裂纹蔓延，铃舌加速摆动', '失控：整串风铃炸裂，尖片与声波环四散'],
  },
  {
    id: 'E05', name: '切面投影（失控版）',
    silhouette: '三张不同朝向的棱面人形叠合剪影',
    signatureFeature: '紫 / 青 / 红三色切面、金色棱线、不断互换位置的头部',
    outlineColor: OUTLINE,
    primaryColors: ['#6440a8', '#3a2360'],
    secondaryColors: ['#62e6d8', '#24757e'],
    accentColors: ['#ff2e55', '#ffd166'],
    formEvolution: ['常态：三个切面同步呼吸，棱线闪烁', '强化：切面开始相位错位并互换颜色', '失控：三面崩解重组为狂暴冲锋棱柱'],
  },
];

/** 6 个 Phase 2 新增 Boss 的 2D 粗描边三形态精绘规范 */
export const PHASE2_BOSS_ART_SPECS: readonly Phase2BossArtSpec[] = [
  {
    id: 'BOSS_BRANCH', name: '回档锚点怪',
    silhouette: '盘根错节的枯枝巨树，枝头挂满发光存档锚点',
    outlineColor: OUTLINE,
    primaryColors: ['#3e2c22', '#6b4e38', '#1a1210'],
    secondaryColors: ['#ffd166', '#8f6b2a'],
    accentColors: ['#62e6d8', '#ff2e55'],
    phaseEvolution: ['P1：枯枝低垂，金色锚点如果实缓慢明灭', 'P2：树枝猛烈伸展，锚点转为赤红并迸出坏档火花', 'P3：整棵树化作回档风暴，枝干裂出青色读档裂缝'],
  },
  {
    id: 'BOSS_TYRANT', name: '堵门暴君',
    silhouette: '披着巨门盾甲的魁梧暴君，右臂是夸张巨型门环拳套',
    outlineColor: OUTLINE,
    primaryColors: ['#6b1c22', '#9c2b32', '#262b3f'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#f4f7ff', '#ff2e55'],
    phaseEvolution: ['P1：暴君倚门而立，金色目缝缓缓张开', 'P2：胸甲裂纹透出橙红，门盾燃起绯红重力场', 'P3：门盾碎裂重组为巨拳，零帧起手蓄力'],
  },
  {
    id: 'BOSS_LOOM', name: '因果织布机',
    silhouette: '悬浮的巨型织布机拱架，中央悬着莫比乌斯织梭',
    outlineColor: OUTLINE,
    primaryColors: ['#2e2148', '#4f3a78', '#140e26'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#62e6d8', '#ff2e55'],
    phaseEvolution: ['P1：织梭顺向穿梭，金色经纬线平稳编织', 'P2：织梭倒转，绯红因果线与青光交织爆闪', 'P3：莫比乌斯环彻底翻转，双线时间流对冲'],
  },
  {
    id: 'BOSS_PSEUDO_GOD', name: '高位阶伪神',
    silhouette: '端坐云座的多臂神像，背后悬着多重光环与巨眼',
    outlineColor: OUTLINE,
    primaryColors: ['#f4f0e0', '#c9c2a8', '#3a2a5c'],
    secondaryColors: ['#ffd166', '#8f6b2a'],
    accentColors: ['#a78bfa', '#ff2e55'],
    phaseEvolution: ['P1：金色光环圣洁闭合，神像双目紧闭', 'P2：光环逆转成紫，神像睁眼并浮现反震裂纹', 'P3：伪神外皮剥落，露出密密麻麻的绯红真眼'],
  },
  {
    id: 'BOSS_PARADOX_BOX', name: '迷雾星海',
    silhouette: '星海迷雾中层层嵌套的立方箱庭，箱门半开渗出星光',
    outlineColor: OUTLINE,
    primaryColors: ['#2a1d4a', '#4a2f86', '#120c24'],
    secondaryColors: ['#62e6d8', '#1f6f7a'],
    accentColors: ['#ff2e55', '#f4f7ff'],
    phaseEvolution: ['P1：外层箱体缓慢自转，迷雾中星点漂浮', 'P2：内层箱子裂开并错位，青色星轨外溢', 'P3：全部箱体同时爆开，绯红悖论隔板四散'],
  },
  {
    id: 'BOSS_ABSOLUTE_NUM', name: '绝对数值体',
    silhouette: '由数值棱柱构成的巨神兵，右臂是遮天巨拳',
    outlineColor: OUTLINE,
    primaryColors: ['#f4f7ff', '#a9b1c9', '#1e2438'],
    secondaryColors: ['#ffd166', '#b8862a'],
    accentColors: ['#ff2e55', '#8f1630'],
    phaseEvolution: ['P1：白色机体静立，红色核心缓慢泵动', 'P2：金色供能棱柱展开，巨拳亮起零帧蓄力环', 'P3：机体全红过载，背后三根供能桩爆出光柱'],
  },
];

/** 兵种 ID → 2D 精绘规范索引 */
export const PHASE2_CHARACTER_ART_SPEC_MAP: ReadonlyMap<string, Phase2CharacterArtSpec> = new Map(
  PHASE2_CHARACTER_ART_SPECS.map((spec): [string, Phase2CharacterArtSpec] => [spec.id, spec]),
);

/** Boss ID → 2D 精绘规范索引 */
export const PHASE2_BOSS_ART_SPEC_MAP: ReadonlyMap<string, Phase2BossArtSpec> = new Map(
  PHASE2_BOSS_ART_SPECS.map((spec): [string, Phase2BossArtSpec] => [spec.id, spec]),
);
