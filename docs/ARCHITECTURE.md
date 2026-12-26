# 《琉璃箱庭：废案回收站》架构审批与规则裁决书（Phase 0 → Phase 1）

> **状态**：已审批冻结（Antigravity 独占维护，DeepSeek 只读）  
> **单一事实源（SSOT）**：仓库根目录 `glass_terrarium_spinoff_plan.md`  
> **技术路线**：纯 TypeScript 确定性逻辑核心（零 DOM / 零引擎依赖）+ 渲染与网络彻底解耦；Phase 1 在浏览器 Canvas 跑通 MVP，Phase 3 无痛迁入 Cocos Creator 3.x 并导出抖音小游戏。

---

## 一、 规划审批结论与 SSOT 差异裁定

经全面审阅仓库内 `glass_terrarium_spinoff_plan.md` 与外部参考稿 `v3_0.md`，整体玩法闭环、概念克制链与抖音小游戏合规方案**可落地，审批通过**；同时识别出 **2 处版本差异**，现统一裁定如下：

| 差异项 | `glass_terrarium_spinoff_plan.md`（SSOT） | 外部参考稿 `v3_0.md` | 架构裁定 |
| :--- | :--- | :--- | :--- |
| **联动兵种 `E06`** | **坏档怀表**（只读区：禁止回血、复活与读档，单向扣血） | 废案晴天娃娃（亡语挂顶每 3 秒滴酸墨水） | **采用【坏档怀表】**作为 `E06` 正式设定（填补反读档辅助位）；晴天娃娃“挂顶滴酸墨水”机制保留在**顺境制裁（挂 MVP 尸体）**与残缺系统 **`S07 前辈遗言`**中。 |
| **表层 Boss 数量与【记仇老板娘】变体** | 4 个表层 Boss，含 **【记仇老板娘 · 废案裁缝】**（破框吞牌 + 禁用上回合 MVP + 半血锁血划即死封锁区 + 假空血条） | 2 个表层 Boss，含【记仇老板娘 · 因果清算体】（没收策反 + 半血禁系统 + 挂晴天娃娃遮视野） | **以【记仇老板娘 · 废案裁缝】为 Phase 1 主干**，并在 `BossConfig` / `BossRuntimeState` 预留可选扩展钩子，支持后续叠加“挂晴天娃娃遮挡视野”。 |

---

## 二、 8 阶段确定性规则拦截链（Rule Pipeline）

所有伤害、治疗、状态施加、抹除与死亡结算**必须**经过 `src/core/` 中的统一规则管道，禁止兵种或 Boss 直接篡改其他单位的 `hp` 或 `lifecycle`。

核心裁决顺序严格细化自计划书铁律（`即死红线 > 无坐标态 > 领域封禁 > 因果倒置 > 镜面反伤 > 常规伤害`）：

| 优先级 | 阶段常量 (`RulePriority`) | 核心职责 | 短路规则 |
| :---: | :--- | :--- | :--- |
| `0` | `ABSOLUTE_REDLINE` | **即死判定 / 存在抹除**。仅 Boss/环境红线与悖论规则触发。绕过无敌、锁血、复活、灵魂锚点、时间回溯与无坐标态，直接置 `lifecycle = 'ERASED'`。 | 立即短路后续全部阶段 |
| `10` | `UNCOORDINATED_GATE` | **无坐标态拦截 & 宇宙之罚**。拦截指向 `UNCOORDINATED` 目标的时停、高维狙击、夺舍、因果绑定与控制；同时判定 `cosmicPenaltyRateBps` 触发反情报原地自爆抹除。 | 命中则标记 `cancelled = true` 并短路 |
| `20` | `DOMAIN_SUPPRESSION` | **领域封禁 & 只读区 & 绝对数值压制**。维度保安 `A05` 破无敌/闪避/分身；静音仲裁者 `A04` 封主动技与伤害绑定；坏档怀表 `E06` 只读区禁回血/复活/回溯增血；墨水团 `E01` 失效敌我识别；绝对数值体压制常规机制。 | 改写可用标志位/数值后继续 |
| `30` | `CAUSAL_INVERSION` | **因果倒置 & 倒反天罡**。`D05` 将目标伤害 100% 转为治疗（标记 `convertedToHeal = true`）；《倒反天罡》按高攻低伤、高血掉血公式重算。 | 转为治疗后立即短路反伤与伤害结算 |
| `40` | `PRE_DAMAGE_INTERCEPT` | **免伤 / 概率分裂 / 伤害转移**。判定未被封禁的无敌/闪避；薛定谔的鹅 `C03` 50% 免疫并分裂 / 50% 暴毙（受 Lv.9999「必成加护」覆写）；替身稻草人 `C06` 仅当 `propagationDepth === 0` 时转移 50% 伤害（子事件 `depth = 1`）。 | 免疫/暴毙则短路 |
| `50` | `MIRROR_REFLECT` | **镜面反伤**。`A02` 仅当 `flags.has('DIRECT') && propagationDepth === 0 && !POLLUTED` 时，反弹 80% 伤害至攻击者（标记 `REFLECTED`、`propagationDepth = 1`）。 | 生成单跳子事件，不递归 |
| `60` | `DAMAGE_AND_HP_CLAMP` | **常规伤害 & 软锁血 & 因果账单记账**。执行位阶压制钳制（如 Lv.9999 强制掉血 1）；泥头车 `D01` 1 血锁血 2 秒并召 2 小怪；Boss 半血锁血；将实伤写入 3 秒 `CausalDebtLedger`；触发扭曲护士 `C05` 护盾与攻击转化。 | 若锁血生效则钳制 `hp >= 1` |
| `70` | `POST_DEATH_AND_TEMPORAL` | **死亡结算 → 夺舍 → 复活 / 灵魂锚点劫持 → 回溯 / 因果债结算**。严格按本阶段固定子序执行，杜绝多事件交叉死锁。 | 终结阶段 |

---

## 三、 6 大高危规则冲突与死锁审查结论

### 冲突 1：即死判定 vs 无坐标态 / 无敌 / 复活 / 回溯
* **风险**：玩家或 Boss 用无敌盾、复活甲、回溯抵消红线，或对无坐标态 Boss 使用规则处刑导致无解死锁。
* **裁决**：
  1. 生命周期彻底分离 `DEAD`（可被复活/回溯）与 `ERASED`（存在抹除）。
  2. `ERASED` 单位禁止触发亡语、夺舍、复活读条与时间回溯拉起。
  3. 玩家兵种无权直接发起 `ABSOLUTE_REDLINE`；但【嵌套悖论箱】两套矛盾环境规则叠加时，允许穿透 `UNCOORDINATED` 对 Boss 自身触发抹除。

### 冲突 2：时间回溯 vs 灵魂锚点 vs 因果债无限循环
* **风险**：时间猫与读档哥在 3 秒窗口内反复触发回溯，叠加因果债和灵魂锚点引发无限死亡-复活死循环或时钟倒退。
* **裁决**：
  1. 逻辑时钟 `ctx.tick` **单调递增绝不回退**；全局回溯冷却 `60 ticks`（3 秒），单单位回溯免疫窗 `rewindImmuneUntilTick = tick + 40`（2 秒）。
  2. **快照回滚集合（可变态）**：`pos`、`hp`（只读区内禁增血）、`lifecycle`（非 `ERASED`）、攻速冷却、`faction`（还原为原阵营以反制夺舍）。
  3. **不可回滚元数据（防循环锚点）**：`ctx.tick`、`ERASED`、`reviveCount`、`rewindImmuneUntilTick`、`SoulAnchor` 绑定关系、`CausalDebt` 账本。
  4. **固定结算顺序**：① `SoulAnchor` 先劫持复活/回溯落点至 Boss `executionPos` → ② 再结算 `CausalDebt`（生前 3 秒承伤 × 倍率）→ ③ 若因债二次致死，同帧禁止再次进入复活。

### 冲突 3：夺舍 vs Boss / 链式互夺
* **风险**：史莱姆 `C04` 击杀/被杀时策反 Boss、建筑或引发双史莱姆无限换阵营。
* **裁决**：
  1. `tier === 'BOSS'` 与 `tier === 'STRUCTURE'` 天然免疫夺舍；`UNCOORDINATED` 或处于 `ANTI_GIMMICK` 领域内免疫夺舍。
  2. 夺舍成立前提：击杀者仍为 `ALIVE`、`unitId !== 'C04'`、`possessedCount < 1`（单生命限被夺舍 1 次）。
  3. 时间回溯可回滚 `faction` 回 `originalFaction`，严格兑现“夺舍怕时间回溯”的克制链。

### 冲突 4：镜面反伤 / 替身稻草人 / 因果倒置无限弹球
* **风险**：两只镜面行者互殴、稻草人绑定反伤怪、或因果倒置与反伤互相触发导致栈溢出。
* **裁决**：
  1. 强制实施 **`propagationDepth <= 1` 单跳有向无环图（DAG）**：只有 `depth === 0` 的原始伤害才可触发反伤或转移，派生的子伤害一律标记 `depth = 1`，禁止再次派生。
  2. `CAUSAL_INVERSION (30)` 严格早于 `MIRROR_REFLECT (50)`，一旦转为治疗立即短路，绝不触发反伤。

### 冲突 5：UI 诈骗 vs 确定性锁步 & 防软锁
* **风险**：渲染层直接随机躲避按钮导致联机不同步，或弹窗/红线导致玩家物理上点不到按钮而软锁。
* **裁决**：
  1. 所有 UI 诈骗均由 `src/core/` 状态机基于 `ctx.rng` 与 `ctx.tick` 确定性生成 `UIScamEvent`，渲染层**只读消费**并通过 `PlayerCommand` 回传用户意图。
  2. **硬防软锁上限**：
     * 逃跑卡牌：最多躲避 `2` 次，归一化坐标强制钳制在 `[0.08, 0.92]` 安全视口内。
     * 假广告弹窗：关闭按钮最多躲避 `1` 次，且 `3s (60 ticks)` 后必定自动关闭。
     * 血条互换：仅在 `HudViewModel` 视觉层交换展示，严禁污染真实血量/兵力。
     * 单方面 2 倍速：仅将敌方实体 `timeScaleBps` 设为 `20000`，绝不改动全局 `TICK_RATE`。
     * UI 藏化身：以 `layer: 'UI_OVERLAY'` 真实实体存在于核心状态机中，通过 `CLICK_UI_AVATAR` 指令可同步结算。
     * Boss 即死红线：触发前必给 `1.5s (30 ticks)` 明确预警（`REDLINE_WARNING_TICKS`）。

### 冲突 6：200 鹅同屏超限合体与对象池
* **风险**：薛定谔的鹅无限分裂造成同屏卡顿、GC 尖峰或双端对象遍历顺序不一。
* **裁决**：
  1. 核心实体池与渲染对象池 100% 复用。
  2. 当单兵种存活数超过 `UNIT_MERGE_THRESHOLD (20)` 或全场总存活数超过 `MAX_ACTIVE_UNITS (120)` 时，按 **`entityId` 升序**确定性选取最老的 `10` 只 `mergeable === true` 的同类单位，合并为 `stackCount = 10` 的聚合实体，保证跨端状态哈希完全一致。

---

## 四、 纯 TS 确定性核心与渲染解耦架构

```text
  [浏览器 Canvas / 未来 Cocos Creator 3.x]
         │                    ▲
   PlayerCommand        RenderSnapshot / HudViewModel
         ▼                    │
  ┌────────────────────────────────────────────┐
  │       src/core/  (纯 TS 零 DOM/cc 依赖)     │
  │  FixedStepLoop (20Hz) + ObjectPool         │
  │  RulePipeline (8阶段拦截链)                 │
  │  TemporalRingBuffer (60帧 / 3s 快照)        │
  │  UIScamController + Boss AI + EntityMerge  │
  └────────────────────────────────────────────┘
         ▲                    ▲
    SeededRNG & Config    WebSocket 选牌/指令
  (src/data/, src/units/)     (src/network/)
```

* **固定步长**：`TICK_RATE = 20`（`TICK_MS = 50ms`），3 秒回溯窗口环形缓冲区仅占 `60` 帧快照。
* **全整数确定性数学**：逻辑战场 `9000 × 16000`（对应 9:16 竖屏设计分辨率 `900 × 1600`，`COORD_SCALE = 10`）；所有比例与概率统一万分比 `BPS_BASE = 10000`；所有随机源统一通过可序列化的 `SeededRNG`，杜绝不同机型浮点差异。
* **Cocos Creator 3.x 无痛迁移与抖音合规**：
  * `src/core/`、`src/types/`、`src/data/`、`src/units/simple/` 不引用 `window`、`document`、`cc` 或 `tt`。
  * Phase 3 只需新增 Cocos 端 `IRendererBridge` 与 `PlatformAdapter` 真实现，核心战斗逻辑零重写。
  * 主包仅含启动页与纯 TS 核心脚本（严格 ≤ 4MB），30 兵种与 8 Boss 图集/音效走 CDN Asset Bundle 按需加载（本地分包总和 ≤ 20MB）。

---

## 五、 目录权限边界与自动化审批门禁

| 路径 | 归属 | 规则 |
| :--- | :--- | :--- |
| `docs/ARCHITECTURE.md` | **Antigravity** | 独占修改，DeepSeek 只读 |
| `src/types/`、`src/core/`、`src/network/`、`src/main.ts` | **Antigravity** | 独占修改，DeepSeek 严禁触碰 |
| `index.html`、`scripts/`、`package.json`、`tsconfig.json`、`vite.config.ts` | **Antigravity** | 独占修改，DeepSeek 严禁触碰 |
| `docs/DEEPSEEK_TASKS.md` | **协同工单** | Antigravity 派单与审批，DeepSeek 仅更新任务状态 |
| `src/data/`、`src/units/simple/`、`src/ui/components/`、`src/mocks/`、`tests/` | **DeepSeek（外包）** | 按冻结契约编写，必须通过审批门禁 |

**每次 DeepSeek 提审必须执行的 4 道门禁**：
1. `npm run audit:deepseek` — 检查零越权（未改核心/配置目录）+ 零非确定性 API（无 `Math.random` / `Date.now` / `new Date` / `performance.now` / `crypto.randomUUID`）+ 零 `any`。
2. `npx tsc --noEmit` — 严格模式 0 Error。
3. `npm test` — 配置校验与全部单元测试 100% 通过。
4. 架构师人工复核边界条件、数值与契约对齐后，方可标记 `DONE` 并合并。

---

## 六、 Phase 1 首批内容映射表

| 类别 | ID 与名称 | 实现归属 | 说明 |
| :--- | :--- | :--- | :--- |
| **简单兵种（6）** | `A01` 红绿灯猎手、`A02` 镜面行者、`B01` 复活甲杂兵、`C02` 潮湿水鬼、`D01` 老实泥头车、`D02` 落地堵门怪 | **DeepSeek** (`src/units/simple/`) | 配置与逻辑全部外包 |
| **衍生小怪（1）** | `D01_MINION` 泥头小车仔（`draftWeight = 0`） | **DeepSeek** (`src/data/`) | 供 `D01` 锁血时召唤，不进抽牌池 |
| **高难兵种（4）** | `A05` 维度保安、`B04` 流浪时间猫、`C03` 薛定谔的鹅、`C04` 夺舍史莱姆 | **Antigravity** (`src/core/`) | 依赖领域封禁、时间回溯、合体与夺舍 |
| **联动钥匙（1）** | `E02` 调频过载雷达 | **Antigravity** (`src/core/`) | 照射赋予坐标、破除高维 Boss 无坐标态 |
| **高难 Boss（2）** | `BOSS_LANDLADY` 记仇老板娘·废案裁缝、`BOSS_HIVE` 废案母巢·同步化身 | **Antigravity** (`src/core/`) | Phase 1 表层 + 跨时间线代表 Boss |
| **残缺系统（8）** | `S01` ~ `S08` 完整静态配置表 | **DeepSeek** (`src/data/`) | 供抽系统 UI 与后续 Phase 2 接入 |

---

## 七、 Phase 1.5 专项升级规范（像素模型 + UI 视觉重做 + 1000血与实时派兵）

> **立项动因**：根据 Phase 1 试玩反馈，暂缓扩充 Phase 2 的 30 兵种，优先完成核心视觉辨识度与对局节奏重塑，解决“纯文字圆盘占位”、“10000 血木桩基地”与“战斗期间锁死卡槽”三大体验短板。

### 7.1 1000 HP 基地 + 半血应急击退脉冲
* **常量冻结**：`BASE_MAX_HP = 1000`、`BASE_EMERGENCY_PULSE_HP_BPS = 5000`（500 HP）、`BASE_EMERGENCY_PULSE_KNOCKBACK = 2600`、`BASE_EMERGENCY_PULSE_DAMAGE = 120`。
* **独立攻城伤害**：`UnitConfig.baseDamage` / `BossConfig.baseDamage` 独立于单位间普攻伤害，确保 1000 血基地既紧张刺激又不会被单个重炮瞬间秒杀。
* **半血反制机制**：任一方基地首次降至 `<= 500 HP` 时，核心触发单次 `BASE_PULSE`（击退门前敌方单位 + 120 范围伤害 + `emergencyPulseFlashTicks` 闪红提示），并在 HUD 中通过 `emergencyPulseReady` 展示护卫状态。

### 7.2 战斗中双方实时持续派兵（确定性锁步兼容）
* **部署能量**：`DEPLOY_ENERGY_MAX = 100`、`DEPLOY_ENERGY_INITIAL = 40`、`DEPLOY_ENERGY_REGEN_PER_TICK = 1`（20Hz 下每秒回复 20 点）、`REFRESH_DRAFT_ENERGY_COST = 15`。
* **常驻卡槽与单槽替换**：当 `HudViewModel.realTimeDeployEnabled === true` 时，`COMBAT` 阶段底部三选一卡槽保持常驻可点击；玩家点击发送 `PlayerCommand.DEPLOY_CARD`，核心校验能量并扣费出兵，然后基于 `ctx.rng` 确定性补发该槽位新卡。
* **敌方 AI 同步出兵**：敌方拥有对称的部署能量条与确定性抽牌出兵逻辑，双方边打边刷兵持续对推，全流程严格由 `tick + SeededRNG` 驱动，无缝兼容 Phase 3 WebSocket 联机指令同步。

### 7.3 代码驱动像素图形模型规范（`src/types/sprite.ts`）
* **零外部图片依赖**：采用 `PixelSpriteSpec` 纯 TS 字符矩阵点阵，透明像素统一用 `.`，兼容浏览器 Canvas 离屏像素缓存（`imageSmoothingEnabled = false`）与未来 Cocos Creator 3.x `Texture2D` 动态生成，同时大幅控制抖音小游戏 4MB 主包体积。
* **尺寸与帧数红线**：
  * **12 个 Phase 1 兵种**：`16 × 16`，至少 `2` 帧动画（支持可选 `hitPalette` / `skillPalette`）。
  * **2 个 Phase 1 Boss**：`24 × 24`，至少 `2` 帧动画。
  * **双方基地（`BASE_PLAYER` / `BASE_ENEMY`）**：`24 × 24`，至少 `2` 帧动画。
  * **5 个场地道具（`PROP_PUDDLE` / `PROP_SOUL_ANCHOR` / `PROP_TERU_DOLL` / `PROP_REDLINE_WARN` / `PROP_ANTI_GIMMICK`）**：`12 × 12`，至少 `2` 帧动画。

### 7.4 暗调玻璃温室 × 复古像素故障风 UI 规范
* **主色调系统**：
  * 温室深蓝紫底色：`#0b0a18`（外框）→ `#15132b`（中景玻璃）→ `#1d1838`（底板）
  * 玻璃冷青高光与网格：`#62e6d8`（我方/可用/边框主 accent）
  * 绯红警报与故障高亮：`#ff2e55`（敌方/红线预警/故障重影）
  * 能量与锚点金：`#ffd166`（部署能量/灵魂锚点/费用角标）
* **像素造型语言**：统一 `2px` 锐利直角像素边框 + 硬偏移像素阴影（`2px 2px 0 #07060f`），禁用软糯大圆角与模糊玻璃；等宽像素感字体排版，紧凑数字 `font-variant-numeric: tabular-nums`。
* **默认纯净竖屏界面**：核心集成阶段将原本占位的右侧调试控制台改为**默认折叠的角落抽屉按钮**（如右上角 `[DBG]` 像素小图标），默认打开浏览器即呈现完整精致的 9:16 竖屏游戏画面。
