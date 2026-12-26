# 《琉璃箱庭：废案回收站》Phase 1 外包任务工单（DeepSeek）

> **派单方**：总架构师 / 审批官（Antigravity）  
> **接单方**：外包执行工程师（DeepSeek）  
> **单一事实源（SSOT）**：`glass_terrarium_spinoff_plan.md` 与 `docs/ARCHITECTURE.md`  
> **冻结契约**：`src/types/`（只读，严禁修改）

---

## 一、 全局红线与审批规则

1. **权限隔离（硬红线）**
   * **允许写入**：`src/data/`、`src/units/simple/`、`src/ui/components/`、`src/mocks/`、`tests/`，以及更新本文件的**任务状态字段**。
   * **严禁触碰**：`src/types/`、`src/core/`、`src/network/`、`src/main.ts`、`docs/ARCHITECTURE.md`、`package.json`、`tsconfig.json`、`vite.config.ts`、`index.html`、`scripts/`。
   * 如遇契约字段不足，立即停止相关改动并在提审报告中提交【接口变更申请】。
2. **确定性禁令（硬红线）**
   * 严禁在 `src/` 下任何文件中使用 `Math.random()`、`Date.now()`、`new Date()`、`performance.now()`、`crypto.randomUUID()`。
   * 严禁使用 `any`（禁止 `: any`、`as any`、`<any>`）。
   * 所有随机与时间一律走传入的 `ctx.rng` / `input.rng` 与 `ctx.tick`。
3. **数值与坐标系约定**
   * 全整数计算：逻辑战场 `LOGICAL_WIDTH = 9000` × `LOGICAL_HEIGHT = 16000`，万分比基数 `BPS_BASE = 10000`，逻辑帧率 `TICK_RATE = 20`（1 秒 = `20 ticks`）。
4. **状态流转**
   * `TODO`（待领取）→ `READY_FOR_REVIEW`（已提审）→ `DONE`（验收通过）/ `CHANGES_REQUESTED`（打回返工）。
5. **通用验收命令（每次提审必跑）**
   ```powershell
   npm run audit:deepseek; npx tsc --noEmit; npm test
   ```

---

## 二、 任务看板总表

| 任务 ID | 任务名称 | 负责目录 | 当前状态 | 依赖任务 |
| :--- | :--- | :--- | :---: | :--- |
| `DS-P1-01` | Phase 1 静态配置表（兵种 / Boss / 残缺系统） | `src/data/` | `DONE` | 无 |
| `DS-P1-02` | 首批 6 个简单机制兵种实现 | `src/units/simple/` | `DONE` | `DS-P1-01` |
| `DS-P1-03` | 三选一卡池抽取算法与顺境值公式 | `src/data/` | `DONE` | `DS-P1-01` |
| `DS-P1-04` | 原创脱敏文案库（碎片墙 / 短语 / 陈列室） | `src/data/` | `DONE` | 无 |
| `DS-P1-05` | 9:16 竖屏基础 UI 组件与诈骗展示层 | `src/ui/components/` | `DONE` | 无 |
| `DS-P1-06` | 抖音平台本地 Mock 与基础测试套件 | `src/mocks/`, `tests/` | `DONE` | `DS-P1-01` ~ `DS-P1-03` |

---

## 三、 任务卡详情

### 任务卡 `DS-P1-01`：Phase 1 静态配置表（兵种 / Boss / 残缺系统）
* **状态**：`DONE`
* **目标文件路径**：
  * `src/data/units.ts`
  * `src/data/bosses.ts`
  * `src/data/systems.ts`
  * `src/data/index.ts`（统一 re-export `src/data/` 下模块）
* **必须遵守的接口名**：`UnitConfig`、`UnitStats`、`BossConfig`、`SystemConfig`、`BPS_BASE`、`TICK_RATE`、`LOGICAL_WIDTH`、`LOGICAL_HEIGHT`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁修改 `src/types/`、`src/core/`、`src/network/`。
* **实现要求**：
  1. **`src/data/units.ts`**：导出 `PHASE1_UNITS: readonly UnitConfig[]` 与 `UNIT_CONFIG_MAP: ReadonlyMap<UnitId, UnitConfig>`，严格包含 **12 条配置**：
     * **6 个 DeepSeek 简单兵种**（`inPhase1: true`, `implementationOwner: 'DEEPSEEK'`, `draftWeight > 0`）：`A01` 红绿灯猎手、`A02` 镜面行者、`B01` 复活甲杂兵、`C02` 潮湿水鬼、`D01` 老实泥头车、`D02` 落地堵门怪。
     * **4 个 Antigravity 高难兵种**（`inPhase1: true`, `implementationOwner: 'ANTIGRAVITY'`, `draftWeight > 0`）：`A05` 维度保安、`B04` 流浪时间猫、`C03` 薛定谔的鹅、`C04` 夺舍史莱姆。
     * **1 个跨线破局钥匙**（`inPhase1: true`, `implementationOwner: 'ANTIGRAVITY'`, `draftWeight > 0`）：`E02` 调频过载雷达（`unlockStage: 'COLLAB'`）。
     * **1 个衍生小怪**（`inPhase1: true`, `implementationOwner: 'DEEPSEEK'`, `draftWeight: 0`）：`D01_MINION` 泥头小车仔（`tags` 含 `'SUMMONED'`）。
     * 所有 `stats` 与 `params` 均为非负整数；机制/反制描述严格与 `glass_terrarium_spinoff_plan.md` 一致。
  2. **`src/data/bosses.ts`**：导出 `PHASE1_BOSSES: readonly BossConfig[]` 与 `BOSS_CONFIG_MAP: ReadonlyMap<BossId, BossConfig>`，包含：
     * `BOSS_LANDLADY`：记仇老板娘 · 废案裁缝（`tier: 'SURFACE'`, `startsUncoordinated: false`, `phases: ['P1', 'P2']`）。
     * `BOSS_HIVE`：废案母巢 · 同步化身（`tier: 'CROSS_TIMELINE'`, `startsUncoordinated: true`, `phases: ['P1', 'P2', 'P3']`, `cosmicPenaltyRateBps > 0`）。
  3. **`src/data/systems.ts`**：导出 `SYSTEM_CONFIGS: readonly SystemConfig[]` 与 `SYSTEM_CONFIG_MAP: ReadonlyMap<SystemId, SystemConfig>`，完整覆盖 `S01` ~ `S08` 全部 8 个残缺系统（每日情报、打卡签到、残缺模拟器、阴间聊天群、深蓝透支加点、善恶双面切换、前辈遗言、因果典当行），包含 `conflictsWith` 冲突关系（如 `S05` 与 `S08` 互斥或削弱）。
  4. **`src/data/index.ts`**：导出上述 3 个配置文件（完成 `DS-P1-03`、`DS-P1-04` 后同步补充 re-export）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/data-integrity.test.ts
  ```

---

### 任务卡 `DS-P1-02`：首批 6 个简单机制兵种实现
* **状态**：`DONE`
* **目标文件路径**：
  * `src/units/simple/A01_TrafficHunter.ts`
  * `src/units/simple/A02_MirrorWalker.ts`
  * `src/units/simple/B01_ReviveGrunt.ts`
  * `src/units/simple/C02_WetGhost.ts`
  * `src/units/simple/D01_HonestTruck.ts`
  * `src/units/simple/D02_GateCamper.ts`
  * `src/units/simple/index.ts`
* **必须遵守的接口名**：`UnitBehavior`、`UnitRuntimeState`、`DamageEvent`、`RuleContext`、`BPS_BASE`、`TICK_RATE`、`LOGICAL_HEIGHT`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁直接修改其他单位的 `hp` 或 `lifecycle`（必须经 `ctx.dispatchDamage` / `ctx.healEntity` / `ctx.applyStatus`）；严禁修改核心目录。
* **实现要求**：
  1. **`A01_TrafficHunter`（红绿灯猎手）**：`selectTarget` 仅锁定 `candidate.isMoving === true` 的敌方单位（站桩单位完全无视，无移动目标时返回 `null`）；`onBeforeAttack` 对移动中目标派发带 `['DIRECT', 'CRITICAL']` 的伤害（暴击倍率取配置 `params.movingCritBps`，默认 `20000`）。
  2. **`A02_MirrorWalker`（镜面行者）**：`onDamageIntercept` 仅当 `event.flags.has('DIRECT') && event.propagationDepth === 0 && !event.cancelled && !event.convertedToHeal && !ctx.hasStatus(self, 'POLLUTED')` 且 `event.sourceEntityId !== null` 时，使用 `ctx.dispatchDamage(self.entityId, event.sourceEntityId, Math.floor((event.amount * reflectBps) / BPS_BASE), ['REFLECTED'], 1)` 反弹 80% 直接伤害。**必须传 `propagationDepth = 1` 严防无限反伤**。
  3. **`B01_ReviveGrunt`（复活甲杂兵）**：`onBeforeDeath` 当 `self.reviveCount === 0` 且不处于 `READ_ONLY` 区/状态、未受 `ERASED` 时，置 `self.lifecycle = 'REVIVING'`、`self.reviveCount = 1`、`self.reviveCompleteTick = ctx.tick + 60`（3 秒 = 60 ticks）并返回 `true` 阻止死亡；`onTick` 到达 `reviveCompleteTick` 且未被外部打断则满血起立（`lifecycle = 'ALIVE'`，`hp = self.maxHp`）。
  4. **`C02_WetGhost`（潮湿水鬼）**：`onTick` 在移动间隔（如每 `20 ticks`）通过 `ctx.spawnZone` 在脚下生成 `type: 'PUDDLE'` 积水区；若自身位于 `PUDDLE` 区内则获得 `BUFF_HASTE`（或记录攻防加成）并对区内敌人施加 `SLOWED` 与 `POLLUTED`（配合克制 `A02` 镜面行者）。
  5. **`D01_HonestTruck`（老实泥头车）**：`onDamageIntercept` 当伤害会导致 `self.hp - event.amount <= 0` 且 `customCounters.hpLockTriggered !== 1` 时，将 `event.amount` 钳制使 `self.hp` 保持为 `1`，标记 `hpLockTriggered = 1`，施加 `HP_LOCKED`（`40 ticks` = 2 秒），并在自身附近召唤 2 只 `D01_MINION`（用 `customCounters` 记录召唤）；`onTick` 中若 2 秒内存活的召唤小怪被清光则提前移除 `HP_LOCKED`。
  6. **`D02_GateCamper`（落地堵门怪）**：`onSpawn` 立即读取敌方出生点 `ctx.getFactionSpawnPoint(enemyFaction)` 将自身 `pos` 瞬移至该点附近，并施加 `INVINCIBLE`（`30 ticks` = 1.5 秒）。
  7. **`src/units/simple/index.ts`**：导出 `SIMPLE_UNIT_BEHAVIORS: readonly UnitBehavior[]` 与 `SIMPLE_UNIT_BEHAVIOR_MAP: ReadonlyMap<UnitId, UnitBehavior>`。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/simple-units.test.ts
  ```

---

### 任务卡 `DS-P1-03`：三选一卡池抽取算法与顺境值公式
* **状态**：`DONE`
* **目标文件路径**：
  * `src/data/draftPool.ts`
  * `src/data/prosperity.ts`
* **必须遵守的接口名**：`CardOption`、`CardActionType`、`DraftContextInput`、`ProsperityState`、`ProsperityRoundMetrics`、`ProsperityUpdateResult`、`ProsperitySanctionType`、`PROSPERITY_MAX`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；一切随机必须调用 `input.rng`。
* **实现要求**：
  1. **`src/data/draftPool.ts`**：导出纯函数 `generateDraftOptions(input: DraftContextInput): readonly CardOption[]`：
     * 固定返回最多 3 张不同选项，排除 `bannedUnitIds` 与 `draftWeight <= 0` 的衍生物。
     * 按 `unit.draftWeight` 调用 `input.rng.pickWeighted` 确定性抽取。
     * 至少覆盖 `SPAWN`；当场上某兵种已有 ≥ 2 只时可出现 `DOUBLE`（翻倍）；高回合或心数 ≤ 2 且 `ownedSystemIds.length < 3` 时允许出现 `DRAW_SYSTEM`。
     * 每张卡片的 `cardId` 必须确定性生成（例如基于 `round` + 槽位索引 + `unitId`/`systemId`）。
  2. **`src/data/prosperity.ts`**：导出 `createInitialProsperityState(): ProsperityState` 与纯函数 `updateProsperity(state: ProsperityState, metrics: ProsperityRoundMetrics): ProsperityUpdateResult`：
     * 连胜、碾压（`playerPower > enemyPower * 1.5`）、存活兵力优势均抬高顺境值；战败则适度回落（下限 `0`）。
     * 当更新后 `value >= PROSPERITY_MAX (100)` 时触发制裁，按 `sanctionsTriggered % 3` 或回合确定性轮换：`'DROP_GATE_BOSS'` / `'SYSTEM_TAKEOVER_GEESE'` / `'HANG_MVP_CORPSE'`，触发后将顺境值重置至安全区间（如 `25`）并递增 `sanctionsTriggered`。
     * 严格保证纯函数，不修改入参 `state`。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/draft-prosperity.test.ts
  ```

---

### 任务卡 `DS-P1-04`：原创脱敏文案库（碎片墙 / 短语 / 陈列室）
* **状态**：`DONE`
* **目标文件路径**：
  * `src/data/copywriting.ts`
* **必须遵守的接口名**：`StoryFragmentConfig`、`QuickPhraseConfig`、`DeathExhibitConfig`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁出现未脱敏第三方版权专有名词，100% 使用《琉璃箱庭：废案回收站》原创世界观（东站台、西崖木门、南灯塔、改写墨水、里·诺言屿、千逐失控切面等）；严禁提供自由文本聊天输入设计。
* **实现要求**：
  1. 导出 `STORY_FRAGMENTS: readonly StoryFragmentConfig[]`（≥ 6 条，含 `[墨水涂黑]` 风格线索）。
  2. 导出 `QUICK_PHRASES: readonly QuickPhraseConfig[]`（≥ 16 条，覆盖 `'TAUNT' | 'COOP' | 'FAKE_ANNOUNCE' | 'FAKE_AD'` 四个分类，每类 ≥ 4 条）。
  3. 导出 `DEATH_EXHIBITS: readonly DeathExhibitConfig[]`（≥ 8 条晴天娃娃离谱死法词条，可关联 `S01`~`S08`）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/data-integrity.test.ts
  ```

---

### 任务卡 `DS-P1-05`：9:16 竖屏基础 UI 组件与诈骗展示层
* **状态**：`DONE`
* **目标文件路径**：
  * `src/ui/components/PortraitHud.ts`
  * `src/ui/components/DraftCardTray.ts`
  * `src/ui/components/ScamOverlayRenderer.ts`
  * `src/ui/components/SettlementModal.ts`
  * `src/ui/components/index.ts`
* **必须遵守的接口名**：`HudViewModel`、`CardOption`、`UIScamEvent`、`RoundSettlementView`、`PlayerCommand`、`UiAnchorSlot`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；UI 层严禁计算战斗/概率/顺境值，只允许渲染传入的只读视图模型并回调 `onCommand: (cmd: PlayerCommand) => void`；严禁使用 `innerHTML` 拼接动态文本（统一使用 `textContent` 防 XSS）。
* **实现要求**：
  1. **`PortraitHud.ts`**：渲染 9:16 顶部/底部双方血条、心数、兵力数、顺境值条、2 倍速按钮、Boss 血条、章节名横幅、即死红线预警条；支持 `hud.isHpSwapped` 视觉互换提示，并暴露锚点 DOM 供 `UI_HIDDEN_AVATAR` 挂载（带 `data-ui-anchor` 属性匹配 `UiAnchorSlot`）。
  2. **`DraftCardTray.ts`**：渲染三选一卡牌槽与刷新按钮；支持 `isBlackedOut`（墨水涂黑盲选遮罩）与 `RUNAWAY_CARD`（基于事件给定的 `nextNormX`/`nextNormY` 平移躲避，严禁组件内自行随机）。
  3. **`ScamOverlayRenderer.ts`**：渲染 `FAKE_AD_POPUP`（纯整活假弹窗，关闭按钮最多躲避 `closeDodgeMax` 次，点击触发 `DISMISS_FAKE_AD`）、`FAKE_SYSTEM_ANNOUNCEMENT`（伪装系统公告横幅）、以及 `UI_HIDDEN_AVATAR`（可点击隐藏化身，点击触发 `CLICK_UI_AVATAR`）。
  4. **`SettlementModal.ts`**：渲染回合/整局结算弹窗（胜负、心数、MVP 兵种、顺境制裁提示、内鬼称号、败者 3 选 1 残缺系统槽、`START_NEXT_ROUND` 按钮）。
  5. **`index.ts`**：统一导出上述 4 个组件类或工厂函数。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit
  ```

---

### 任务卡 `DS-P1-06`：抖音平台本地 Mock 与基础测试套件
* **状态**：`DONE`
* **目标文件路径**：
  * `src/mocks/douyinMock.ts`
  * `tests/helpers/testRng.ts`
  * `tests/helpers/mockRuleContext.ts`
  * `tests/data-integrity.test.ts`
  * `tests/simple-units.test.ts`
  * `tests/draft-prosperity.test.ts`
* **必须遵守的接口名**：`PlatformAdapter`、`SeededRNG`、`SeededRNGState`、`RuleContext`、`UnitConfig`、`BossConfig`、`SystemConfig`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`（测试辅助器中也请使用确定性 `mulberry32` 与固定 `tick`）；严禁修改 `src/core/` / `src/types/` / `src/network/`。
* **实现要求**：
  1. **`src/mocks/douyinMock.ts`**：导出 `createDouyinMockAdapter(): PlatformAdapter`，用内存 `Map<string, string>` 实现 `getStorage`/`setStorage`（严禁依赖 `window.localStorage` 以确保 Node 测试环境可跑），其余异步 API 返回可控确定性结果。
  2. **`tests/helpers/testRng.ts`**：实现确定性 `createTestRng(seed: number): SeededRNG`（`mulberry32`，完整支持 `getState`/`setState`/`pickWeighted`/`shuffle`）。
  3. **`tests/helpers/mockRuleContext.ts`**：实现轻量内存版 `RuleContext` 供 `tests/simple-units.test.ts` 单测使用。
  4. **`tests/data-integrity.test.ts`**：校验 12 个 Phase 1 兵种 ID 唯一、整数数值合法、`D01_MINION.draftWeight === 0`、2 个 Boss 配置完整、8 个残缺系统齐全、文案库各类数量达标、抖音 Mock 存储读写正常。
  5. **`tests/simple-units.test.ts`**：逐一测试 6 个简单兵种核心机制（重点断言：`A01` 不打站桩单位、`A02` 反伤 `propagationDepth === 1` 不死循环、`B01` 首次死亡 60 ticks 复活、`C02` 铺积水区并污染敌人、`D01` 1 血锁血召 2 小怪、`D02` 落地敌方出生点且自带 30 ticks 无敌）。
  6. **`tests/draft-prosperity.test.ts`**：断言同一 `seed` 下 `generateDraftOptions` 输出 100% 一致；不含 `D01_MINION` 与 `bannedUnitIds`；连胜推满顺境值必然触发制裁并正确回落。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npm test
  ```

---

## 四、 Phase 1 首批验收结论（Antigravity）

* **门禁与测试**：`npm run audit:deepseek` PASS（29 文件 0 违规、零越权）、`npx tsc --noEmit` PASS（0 Error）、`npm test` PASS（3 个测试文件 / 34 个用例全绿）。
* **语义复核**：
  1. `A01.onBeforeAttack` 自行派发暴击伤害并返回 `false` 阻止默认普攻，完全符合核心约定。
  2. `HudViewModel.isHpSwapped` 数值互换由 `src/core/` 在生成视图模型时完成，组件只读渲染，边界合理；居中显式提示文案在合并后的 Step 4 UI 联调微调中转为轻量视觉故障效果。
  3. `B01` 修改自身 `lifecycle`/`reviveCount`、`D01` 钳制 `event.amount` 与核心 8 阶段规则拦截链及 3 秒快照回溯完全兼容。
  4. `src/ui/components/` 的 `mount`/`render`/`getAnchorElement`/`onCommand` 可直接与 `WebCanvasRenderer` 接线；非 `DRAFT` 阶段刷新按钮显隐由 Step 4 联调微调收口。
* **结论**：`DS-P1-01` ~ `DS-P1-06` **全部验收通过（`DONE`）**，正式合入基线并启动 Step 4 核心引擎开发。
