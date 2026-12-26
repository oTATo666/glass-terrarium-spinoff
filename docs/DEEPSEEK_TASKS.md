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

## 六、 Phase 1.5 专项大改版工单（像素模型 + UI 视觉重做 + 1000血与实时派兵）

> **最高优先级**：DeepSeek 请**仅领取本节 `TODO` 任务（`DS-P15-01 ~ DS-P15-04`）**，第五节 `DEFERRED` 状态任务暂勿施工。  
> **契约依据**：`src/types/sprite.ts`、`src/types/common.ts`（`BASE_MAX_HP = 1000`、`DEPLOY_ENERGY_MAX = 100` 等常量）以及 `docs/ARCHITECTURE.md` 第七节视觉规范。  
> **权限红线**：严禁修改 `src/types/`、`src/core/`、`src/network/`、`src/ui/WebCanvasRenderer.ts`、`src/main.ts`、`index.html`、`scripts/`、`docs/ARCHITECTURE.md` 与工程配置；严禁使用 `Math.random()` / `Date.now()` / `new Date()` / `performance.now()` / `any`；UI 组件严禁使用 `innerHTML`。

### Phase 1.5 任务看板总表

| 任务 ID | 任务名称 | 负责目录 | 当前状态 | 依赖任务 |
| :--- | :--- | :--- | :---: | :--- |
| `DS-P15-01` | 全员独立像素点阵库（21 组 ≥ 2 帧动画） | `src/data/` | `TODO` | 无 |
| `DS-P15-02` | 1000 血量与实时派兵数值配置校准 | `src/data/` | `TODO` | `DS-P15-01` |
| `DS-P15-03` | 暗调蓝紫温室 × 绯红故障像素风 UI 重做 | `src/ui/components/` | `TODO` | `DS-P15-01` |
| `DS-P15-04` | 像素完整性校验与新平衡测试 | `tests/` | `TODO` | `DS-P15-01` ~ `DS-P15-02` |

---

### 任务卡 `DS-P15-01`：全员独立像素点阵库
* **状态**：`TODO`
* **目标文件路径**：
  * `src/data/pixelSprites.ts`
  * `src/data/index.ts`（追加 `export * from './pixelSprites';`）
* **必须遵守的接口名**：`PixelSpriteSpec`、`SpriteCategory`、`StaticSpriteId`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁留空白敷衍点阵；严禁修改受保护目录。
* **实现要求**：
  1. 导出 `PIXEL_SPRITES: readonly PixelSpriteSpec[]`、`PIXEL_SPRITE_MAP: ReadonlyMap<string, PixelSpriteSpec>` 与 `getPixelSprite(id: string): PixelSpriteSpec | null`。
  2. 必须完整交付 **21 组**轮廓鲜明、配色符合「暗调玻璃温室 × 绯红故障像素风」的点阵模型，透明像素统一用 `.`，**每组严格满足 `frames.length >= 2` 且每帧严格 `height` 行 × `width` 字符，所有非 `.` 字符都必须在 `palette` 中定义，非透明像素占比 > 15%**：
     * **12 个 Phase 1 兵种**（`category: 'UNIT'`, `16 × 16`）：
       * `A01` 红绿灯猎手（红黄绿信号灯头 + 狙击轮廓）
       * `A02` 镜面行者（冷青菱形镜盾 + 反射高光）
       * `A05` 维度保安（金黄肩章 + 警棍 + 墨镜）
       * `B01` 复活甲杂兵（破损钢盔 + 琥珀心核）
       * `B04` 流浪时间猫（冰蓝猫耳 + 怀表尾）
       * `C02` 潮湿水鬼（滴水兜帽 + 青绿水波）
       * `C03` 薛定谔的鹅（白鹅轮廓 + 半紫问号/纸箱边）
       * `C04` 夺舍史莱姆（荧光酸绿胶体 + 诡异双瞳）
       * `D01` 老实泥头车（重型橙黄车头 + 车灯）
       * `D01_MINION` 泥头小车仔（迷你双轮小车）
       * `D02` 落地堵门怪（紫黑重拳 + 红色降落光环）
       * `E02` 调频过载雷达（旋转青光碟盘 + 天线塔）
     * **2 个 Phase 1 Boss**（`category: 'BOSS'`, `24 × 24`）：
       * `BOSS_LANDLADY` 记仇老板娘·废案裁缝（绯红裁缝剪刀 + 黑墨发髻 + 缝线围裙）
       * `BOSS_HIVE` 废案母巢·同步化身（深紫裂隙肉囊 + 多枚金黄瞳孔 + 触须锚链）
     * **2 个基地建筑**（`category: 'BASE'`, `24 × 24`）：
       * `BASE_PLAYER` 我方玻璃温室塔（蓝紫穹顶 + 冷青核心灯）
       * `BASE_ENEMY` 敌方废案焚烧炉（黑红尖塔 + 绯红熔芯）
     * **5 个场地道具**（`category: 'PROP'`, `12 × 12`）：
       * `PROP_PUDDLE`、`PROP_SOUL_ANCHOR`、`PROP_TERU_DOLL`、`PROP_REDLINE_WARN`、`PROP_ANTI_GIMMICK`
  3. 至少为全部 12 个兵种与 2 个 Boss 提供简洁可用的 `hitPalette`（闪白/绯红受击配色）与合适的 `frameTicks`（例如 `6 ~ 10`）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/pixel-sprites.test.ts
  ```

---

### 任务卡 `DS-P15-02`：1000 血量与实时派兵数值配置校准
* **状态**：`TODO`
* **目标文件路径**：
  * `src/data/units.ts`
  * `src/data/bosses.ts`
  * `src/data/draftPool.ts`
* **必须遵守的接口名**：`UnitConfig`、`BossConfig`、`CardOption`、`DraftContextInput`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁破坏既有 `params` 核心机制键名（保持 `A01.params.movingCritBps === 20000`、`A02.params.reflectBps === 8000`、`B01.params.reviveTicks === 60`、`D01.params.hpLockTicks === 40`、`D02.params.invincibleTicks === 30` 以确保既有单测全绿）。
* **实现要求**：
  1. **`src/data/units.ts`**：为全部 12 条 `PHASE1_UNITS` 补充 `deployCost`（整数 `10 ~ 55`，`D01_MINION` 为 `0`）、`baseDamage`（整数 `35 ~ 130`，明显小于 `BASE_MAX_HP / 5 = 200`，保证攻防节奏紧凑且不秒杀基地）、`spriteId`（与 `id` 一致）；同步按 `1000 HP` 基地节奏微调常规 `stats.maxHp` / `stats.attack`（仍为非负整数，切记检查 `tests/simple-units.test.ts` 与 `tests/core-engine.test.ts` 中是否有硬编码血量依赖）。
  2. **`src/data/bosses.ts`**：为 `BOSS_LANDLADY` 与 `BOSS_HIVE` 补充 `baseDamage`（整数 `90 ~ 140`）、`spriteId`（与 `id` 一致），保持 `params` 结构完整。
  3. **`src/data/draftPool.ts`**：在 `buildSpawnCard` / `buildDoubleCard` / `buildSystemCard` 中填入整数 `cost`（`SPAWN` 取 `config.deployCost ?? 25`，`DOUBLE` 适度上浮且 `<= DEPLOY_ENERGY_MAX`，`DRAW_SYSTEM` 取 `35`）与 `spriteId`（兵种取 `config.spriteId ?? config.id`，系统卡为 `null`）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/data-integrity.test.ts tests/draft-prosperity.test.ts tests/simple-units.test.ts
  ```

---

### 任务卡 `DS-P15-03`：暗调蓝紫温室 × 绯红故障像素风 UI 视觉全面重做
* **状态**：`TODO`
* **目标文件路径**：
  * `src/ui/components/pixelCanvas.ts`（新建：像素点阵小头像 `<canvas>` 绘制辅助函数）
  * `src/ui/components/PortraitHud.ts`
  * `src/ui/components/DraftCardTray.ts`
  * `src/ui/components/ScamOverlayRenderer.ts`
  * `src/ui/components/SettlementModal.ts`
  * `src/ui/components/index.ts`
* **必须遵守的接口名**：`HudViewModel`、`CardOption`、`UIScamEvent`、`RoundSettlementView`、`PlayerCommand`、`UiAnchorSlot`、`PixelSpriteSpec`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`、`REFRESH_DRAFT_ENERGY_COST`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁 `innerHTML` 拼接动态文本（统一 `textContent`）；严禁 UI 内部自行计算概率、能量回复或血量互换；必须保留 `data-ui-anchor` 全部 6 个锚点与 `.hud-hp-swapped` class，且继续保持血条互换期间**不弹剧透文字**。
* **实现要求**：
  1. **`src/ui/components/pixelCanvas.ts`**：导出 `drawPixelSpriteToCanvas(canvas: HTMLCanvasElement, spec: PixelSpriteSpec, frameIndex: number, scale: number, useHitPalette?: boolean): void` 与 `createPixelIconCanvas(spriteId: string, scale?: number): HTMLCanvasElement`（`imageSmoothingEnabled = false`，设置 `image-rendering: pixelated`，内部直接查 `getPixelSprite`）。
  2. **整体视觉风格**：全部 4 个组件统一改版为**暗调蓝紫玻璃温室 × 绯红故障像素风**（主底 `#0b0a18`/`#15132b`，冷青边框 `#62e6d8`，绯红警告 `#ff2e55`，能量金 `#ffd166`，`2px` 锐利边框 + 硬像素阴影 `2px 2px 0 #07060f`，`tabular-nums` 等宽数字，零软大圆角）。
  3. **`PortraitHud.ts`**：
     * 顶部紧凑双 1000 血条 + 心数像素图标 + 兵力角标 + 基地半血应急脉冲徽章（读取 `side.emergencyPulseReady`）。
     * 紧凑顺境值条与阶段/回合徽章、绯红故障风格 Boss 血条/章节横幅/即死红线预警条。
     * 底部嵌入 **10 格像素实时能量条**（读取 `hud.player.deployEnergy` 与 `hud.player.deployEnergyMax`，缺省显示 `0/100`）。
  4. **`DraftCardTray.ts`**：
     * 当 `hud.phase === 'DRAFT'` 或（`hud.phase === 'COMBAT' && hud.realTimeDeployEnabled === true`）时常驻显示并可点击！
     * 点击派发规则：`hud.phase === 'DRAFT'` 发 `{ type: 'SELECT_CARD', cardId, tick }`；`hud.phase === 'COMBAT'` 发 `{ type: 'DEPLOY_CARD', cardId, tick }`。
     * 每张卡片内嵌 `createPixelIconCanvas(card.spriteId ?? card.unitId ?? '', 2)` 像素小头像与金色费用角标（读取 `card.cost`）；在 `COMBAT` 阶段能量不足时呈现灰态边框与半透明禁用视觉。
     * 刷新按钮显示能量费用角标（读取 `hud.refreshEnergyCost`），保留逃跑躲避坐标驱动与墨水涂黑遮罩。
  5. **`ScamOverlayRenderer.ts` & `SettlementModal.ts`**：同步翻新为像素故障风弹窗与按钮，保留全部既有交互回调与防软锁逻辑。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit
  ```

---

### 任务卡 `DS-P15-04`：像素完整性校验与新平衡测试
* **状态**：`TODO`
* **目标文件路径**：
  * `tests/pixel-sprites.test.ts`（新建）
  * `tests/data-integrity.test.ts`
  * `tests/draft-prosperity.test.ts`
* **必须遵守的接口名**：`PixelSpriteSpec`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`、`UnitConfig`、`BossConfig`、`CardOption`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁削弱或删掉既有核心回归测试。
* **实现要求**：
  1. **`tests/pixel-sprites.test.ts`**：校验全部 21 组 ID（12 兵种 + 2 Boss + 2 基地 + 5 道具）均存在；尺寸符合规范（兵种 `16×16`、Boss/基地 `24×24`、道具 `12×12`）；`frames.length >= 2`；每帧严格 `height` 行 × `width` 字符；所有非 `.` 像素字符都在 `palette` 中定义；`nonTransparentRatio > 0.15`。
  2. **`tests/data-integrity.test.ts`**：追加校验所有 12 兵种 `deployCost`、`baseDamage`、`spriteId` 合法（`D01_MINION.deployCost === 0`；常规单位 `0 < baseDamage < BASE_MAX_HP / 5`）且能在 `PIXEL_SPRITE_MAP` 找到对应像素点阵；2 个 Boss 的 `baseDamage` 与 `spriteId` 合法。
  3. **`tests/draft-prosperity.test.ts`**：追加校验 `generateDraftOptions` 输出的每张卡片均包含非负整数 `cost`（且 `<= DEPLOY_ENERGY_MAX`），兵种卡带合法 `spriteId`。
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

---

## 五、 Phase 2 外包任务看板与任务卡（全量内容扩充）

> **Phase 2 契约冻结已完成**：`src/types/` 已增量补充 `MIN_DECK_SIZE` / `MAX_DECK_SIZE`、7 个 `CombatTag`、`CONCEPT_SNIPE`、`SAVE_POINT` / `GRAVITY_PULL`、`RuleContext.getActiveSystemCount?`、`SystemBehavior` 等契约，以及新建 [meta.ts](../src/types/meta.ts)。**DeepSeek 严禁再次修改 `src/types/`、`src/core/`、`src/network/`、`src/ui/WebCanvasRenderer.ts`、`src/main.ts` 与工程配置。**  
> **数量账说明**：Phase 1 `PHASE1_UNITS` 共 **12 条** = **11 个可收集兵种**（`A01, A02, A05, B01, B04, C02, C03, C04, D01, D02, E02`）+ **1 个衍生小怪**（`D01_MINION`）。因此 Phase 2 需补齐 **19 个可收集兵种**（12 个 DeepSeek 简单实现 + 7 个仅写静态配置、逻辑由 Antigravity 攻坚的高难兵种），凑齐完整 **30 个可收集兵种（`A01`~`E06`）+ 1 个衍生小怪 = 31 条总配置**。

### Phase 2 任务看板总表（⚠️ 暂缓，优先执行第六节 Phase 1.5 工单 `DS-P15-01 ~ DS-P15-04`）

| 任务 ID | 任务名称 | 负责目录 | 当前状态 | 依赖任务 |
| :--- | :--- | :--- | :---: | :--- |
| `DS-P2-01` | 全量 30 兵种与 8 大 Boss 静态配置表补齐 | `src/data/` | `DEFERRED` | 无 |
| `DS-P2-02` | Phase 2 全部 12 个简单机制兵种行为实现 | `src/units/simple/` | `DEFERRED` | `DS-P2-01` |
| `DS-P2-03` | 8 大残缺系统文案完善与基础效果触发器 | `src/data/` | `DEFERRED` | 无 |
| `DS-P2-04` | 局外静态 UI（异常图鉴 / 卡组构筑 / 陈列室）与卡组校验 | `src/data/`, `src/ui/components/` | `DEFERRED` | `DS-P2-01` |
| `DS-P2-05` | Phase 2 数据完整性、12 兵种、8 系统与卡组测试套件 | `tests/` | `DEFERRED` | `DS-P2-01` ~ `DS-P2-04` |

---

### 任务卡 `DS-P2-01`：全量 30 兵种与 8 大 Boss 静态配置表补齐
* **状态**：`DEFERRED`（等待 Phase 1.5 完成后再重启）
* **目标文件路径**：
  * `src/data/units.ts`
  * `src/data/bosses.ts`
  * `src/data/index.ts`
* **必须遵守的接口名**：`UnitConfig`、`UnitStats`、`BossConfig`、`CombatTag`、`BPS_BASE`、`TICK_RATE`、`LOGICAL_WIDTH`、`LOGICAL_HEIGHT`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁破坏既有 `PHASE1_UNITS`（12 条）与 `PHASE1_BOSSES`（2 条）的导出与内容；严禁修改受保护目录。
* **实现要求**：
  1. **`src/data/units.ts`**：保持 `PHASE1_UNITS`（12 条）不变，新增 `PHASE2_UNITS: readonly UnitConfig[]`（严格 **19 条**，`inPhase1: false`, `draftWeight > 0`）：
     * **12 个 DeepSeek 简单兵种**（`implementationOwner: 'DEEPSEEK'`）：
       * `A03` 系统猎犬（`MID`, `ANTI_SYSTEM`）
       * `A04` 静音仲裁者（`MID`, `SILENCE_FIELD`）
       * `A06` 越界处刑官（`LATE`, `ANTI_GATE_CAMP`）
       * `B02` SL 死士（`EARLY`, `SAVE_LOAD`）
       * `B03` 时间债主（`MID`, `CAUSAL_DEBT`）
       * `C06` 替身稻草人（`LATE`, `DAMAGE_TRANSFER`）
       * `D03` 人皮礼盒（`MID`, `TRAP_BOX`）
       * `D04` 高维狙击手（`MID`, `SNIPER`, `RANGED`）
       * `D05` 因果倒置师（`LATE`, `CAUSAL_INVERT`, `RANGED`）
       * `D06` 概念重锤手（`LATE`, `BUFF_STRIP`, `MELEE`）
       * `E03` 西崖木门·堵门本体（`COLLAB`, `PHYSICAL_WALL`, `GATE_CAMP`）
       * `E06` 坏档怀表（`COLLAB`, `READ_ONLY_FIELD`）
     * **7 个 Antigravity 高难兵种**（`implementationOwner: 'ANTIGRAVITY'`，**DeepSeek 只写静态配置，严禁写行为代码**）：
       * `B05` 平行宇宙投影（`LATE`, `ECHO_CLONE`）
       * `B06` 存档点寄生物（`LATE`, `SAVE_POINT`）
       * `C01` 伪人（`EARLY`, `DISGUISE`）
       * `C05` 扭曲护士（`LATE`, `HEAL_CONVERT`）
       * `E01` 失控的改写墨水团（`COLLAB`, `IFF_BLACKOUT`）
       * `E04` 碎裂的风铃（`COLLAB`, `SOUND_RULE`）
       * `E05` 切面投影（失控版）（`COLLAB`, `POLYMORPH`）
     * 同时导出 `ALL_UNITS: readonly UnitConfig[]`（`[...PHASE1_UNITS, ...PHASE2_UNITS]`，共 **31 条**）、`COLLECTIBLE_UNITS: readonly UnitConfig[]`（`draftWeight > 0`，严格 **30 条**，`A01`~`E06` 各 6 个）；`UNIT_CONFIG_MAP` 改为索引 `ALL_UNITS`（31 条）。
     * 所有 `stats` 与 `params` 均为非负整数；机制与反制文案严格对齐 `glass_terrarium_spinoff_plan.md`。
  2. **`src/data/bosses.ts`**：保持 `PHASE1_BOSSES`（2 条）不变，新增 `PHASE2_BOSSES: readonly BossConfig[]`（严格 **6 条**，`inPhase1: false`）：
     * 表层 Boss（3 个，`tier: 'SURFACE'`, `startsUncoordinated: false`）：`BOSS_BRANCH`（回档锚点怪·坏档枯枝）、`BOSS_TYRANT`（堵门暴君·零帧起手）、`BOSS_LOOM`（因果织布机·莫比乌斯）。
     * 跨时间线 Boss（3 个，`tier: 'CROSS_TIMELINE'`, `startsUncoordinated: true`, `cosmicPenaltyRateBps > 0`）：`BOSS_PSEUDO_GOD`（高位阶伪神·Lv.9999）、`BOSS_PARADOX_BOX`（迷雾星海·嵌套悖论箱）、`BOSS_ABSOLUTE_NUM`（绝对数值体·零帧一拳）。
     * 同时导出 `ALL_BOSSES: readonly BossConfig[]`（8 条），`BOSS_CONFIG_MAP` 索引 `ALL_BOSSES`。
  3. **`src/data/index.ts`**：确保上述新增常量统一 re-export。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/data-integrity.test.ts
  ```

---

### 任务卡 `DS-P2-02`：Phase 2 全部 12 个简单机制兵种行为实现
* **状态**：`DEFERRED`（等待 Phase 1.5 完成后再重启）
* **目标文件路径**：
  * `src/units/simple/A03_SystemHound.ts`
  * `src/units/simple/A04_SilenceArbiter.ts`
  * `src/units/simple/A06_BorderExecutioner.ts`
  * `src/units/simple/B02_SaveLoadSoldier.ts`
  * `src/units/simple/B03_TimeCreditor.ts`
  * `src/units/simple/C06_Scarecrow.ts`
  * `src/units/simple/D03_MimicGiftBox.ts`
  * `src/units/simple/D04_DimensionSniper.ts`
  * `src/units/simple/D05_CausalInverter.ts`
  * `src/units/simple/D06_ConceptHammer.ts`
  * `src/units/simple/E03_WestCliffDoor.ts`
  * `src/units/simple/E06_CorruptWatch.ts`
  * `src/units/simple/index.ts`
* **必须遵守的接口名**：`UnitBehavior`、`UnitRuntimeState`、`DamageEvent`、`RuleContext`、`BPS_BASE`、`TICK_RATE`、`LOGICAL_WIDTH`、`LOGICAL_HEIGHT`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁直接修改其他单位的 `hp` 或 `lifecycle`（必须经 `ctx.dispatchDamage` / `ctx.applyStatus` / `ctx.removeStatus`）；所有派生反伤/转移事件必须传 `propagationDepth = 1`；严禁修改受保护目录。
* **实现要求**：
  1. **`A03_SystemHound`（系统猎犬）**：`onBeforeAttack` 读取敌方系统数量（`ctx.getActiveSystemCount?.(enemyFaction) ?? 0`）与目标当前状态数，每项按 `params.bonusPerStackBps`（默认 `2500`）叠加倍率后派发 `['DIRECT', 'CRITICAL']` 伤害并返回 `false`（阻止重复普攻）。
  2. **`A04_SilenceArbiter`（静音仲裁者）**：`onSpawn`/`onTick` 周期铺设 `SILENCE` 区域并对区内非友方单位施加 `SILENCED` 状态（持续 `40 ticks`）。
  3. **`A06_BorderExecutioner`（越界处刑官）**：`onTick` 检测深入己方半场（`PLAYER` 方 `y >= LOGICAL_HEIGHT * 0.65`；`ENEMY` 方 `y <= LOGICAL_HEIGHT * 0.35`）的敌方非 `BOSS` 单位，冷却结束时瞬移到目标旁并派发 `['DIRECT', 'TRUE_DAMAGE']` 巨额处刑伤害（`params.executeDamage`）。
  4. **`B02_SaveLoadSoldier`（SL 死士）**：`onBeforeDeath` 在非 `ERASED`、非 `READ_ONLY` 区/状态、且 `self.reviveCount < 3` 时，置 `self.reviveCount += 1`、`self.lifecycle = 'ALIVE'`、`self.hp = self.maxHp`，并叠加 `BUFF_HASTE`（`expiresTick: -1` 或长时）提升攻速移速，返回 `true` 阻止死亡。
  5. **`B03_TimeCreditor`（时间债主）**：`onBeforeAttack` 普攻后给目标施加 `CAUSAL_DEBT`（`value: 15000`, `expiresTick: ctx.tick + 120`），返回 `true` 允许常规普攻结算。
  6. **`C06_Scarecrow`（替身稻草人）**：`onSpawn` 绑定敌方当前 `powerScore` 最高且非 `UNCOORDINATED` 的单位 ID 存入 `customCounters.boundTargetId`；`onDamageIntercept` 仅当 `event.propagationDepth === 0 && !event.cancelled && !event.convertedToHeal && !ctx.hasStatus(self, 'SILENCED')` 时，将 `50%` 伤害通过 `ctx.dispatchDamage(..., ['TRANSFERRED'], 1)` 转移给绑定目标。
  7. **`D03_MimicGiftBox`（人皮礼盒）**：`onSpawn` 置于战场中线附近（`y = LOGICAL_HEIGHT / 2`）且不移动；`onTick` 检测首个进入碰撞半径（`params.trapRadius`）的敌方单位，施加 `IMPRISONED`（`80 ticks` = 4 秒）并召唤 `2` 只 `D01_MINION`，用 `customCounters.triggered = 1` 确保只触发 1 次。
  8. **`D04_DimensionSniper`（高维狙击手）**：`selectTarget` 无视距离锁定敌方 `ALIVE` 且 `powerScore` 最高的单位；`onBeforeAttack` 派发 `['DIRECT', 'CONCEPT_SNIPE']` 伤害并返回 `false`。
  9. **`D05_CausalInverter`（因果倒置师）**：`onTick` 每 `100 ticks`（5 秒）锁定敌方最高 `powerScore` 且非 `UNCOORDINATED` 的单位，施加 `CAUSAL_INVERTED`（`60 ticks` = 3 秒）。
  10. **`D06_ConceptHammer`（概念重锤手）**：长前摇普攻命中时（`onBeforeAttack`），移除目标 `INVINCIBLE`、`HP_LOCKED`、`BUFF_HASTE`、`DISGUISED` 正面状态、将 `target.shield = 0` 并置 `target.reviveCount = Math.max(target.reviveCount, 99)`（清空后续复活资格），随后派发 `['DIRECT', 'TRUE_DAMAGE']` 返回 `false`。
  11. **`E03_WestCliffDoor`（西崖木门·堵门本体）**：`onSpawn` 瞬移拍在敌方出生点正中，记录 `customCounters.openTick = ctx.tick + 80`（4 秒）；期间对附近敌方施加 `IMPRISONED` / `SLOWED`；到达 `openTick` 后释放一次 `['AOE', 'NON_DIRECT']` 伤害并置 `self.customCounters.opened = 1`。
  12. **`E06_CorruptWatch`（坏档怀表）**：`onSpawn`/`onTick` 周期维护局部 `READ_ONLY` 只读区，并给区内单位施加 `READ_ONLY` 短时标记（`expiresTick: ctx.tick + 16`），禁回血/复活/回溯增血。
  13. **`src/units/simple/index.ts`**：保留并扩充 `SIMPLE_UNIT_BEHAVIORS`（**全部 18 个简单兵种**）与 `SIMPLE_UNIT_BEHAVIOR_MAP`，同时导出 `PHASE1_SIMPLE_UNIT_BEHAVIORS`（6 个）与 `PHASE2_SIMPLE_UNIT_BEHAVIORS`（12 个）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/simple-units-p2.test.ts tests/simple-units.test.ts
  ```

---

### 任务卡 `DS-P2-03`：8 大残缺系统文案完善与基础效果触发器
* **状态**：`DEFERRED`（等待 Phase 1.5 完成后再重启）
* **目标文件路径**：
  * `src/data/systems.ts`
  * `src/data/systemEffects.ts`
  * `src/data/index.ts`
* **必须遵守的接口名**：`SystemConfig`、`SystemBehavior`、`SystemEffectContext`、`SystemEffectResult`、`SystemTriggerPhase`、`BPS_BASE`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；一切随机必须走 `ctx.rng`；严禁修改受保护目录。
* **实现要求**：
  1. **`src/data/systems.ts`**：保留既有字段与对称 `conflictsWith` 关系，为 `S01 ~ S08` 全部补齐 `flavorText` 与 `triggerHint` 原创阴间文案。
  2. **`src/data/systemEffects.ts`**：导出 `SYSTEM_BEHAVIORS: readonly SystemBehavior[]`、`SYSTEM_BEHAVIOR_MAP: ReadonlyMap<SystemId, SystemBehavior>`，全部纯函数确定性实现并响应 `ctx.effectivenessBps`（冲突削弱 `5000` 时按比例衰减正面数值）：
     * `S01`（`PRE_DRAFT`）：从敌方卡组抽 1 张真牌 + 从 `COLLECTIBLE_UNITS` 抽 1 张假牌，返回 `peekedEnemyUnitIds`（共 2 张，不标记真伪）。
     * `S02`（`PRE_COMBAT`）：按 `effectivenessBps` 计算额外 `extraDraftCount` 与 `bonusSpawnUnitIds`（从己方卡组挑），固定副作用 `enemyNextRoundDamageBonusBps: 1500`。
     * `S03`（`PRE_COMBAT`）：比较 `playerPowerEstimate` 与 `enemyPowerEstimate` 并叠加确定性波动返回 `simulatedOutcome: 'WIN' | 'LOSE'`（不给过程）。
     * `S04`（`PRE_COMBAT`）：返回一个 `stolenBuffType`（如 `'BUFF_HASTE'`）并暴露 `exposedOwnUnitId`（己方卡组首张或最高分）。
     * `S05`（`PRE_COMBAT`）：从 `playerDeckUnitIds` 确定性选 1 个作为 `boostedUnitId`，同时设 `sleepNextRoundUnitId` 为同一单位。
     * `S06`（`ON_ALLY_DEATH`）：按 `Math.floor(ctx.tick / 100) % 2 === 0` 切换 `alignmentMode: 'GOOD_HEAL' | 'EVIL_EXPLODE'`。
     * `S07`（`ROUND_END`）：若 `ctx.state.triggersUsed + 1 >= 2` 返回 `selfDestructed: true, moraleDelta: -1`，否则正常继承提示。
     * `S08`（`PRE_COMBAT`）：从 `COLLECTIBLE_UNITS` 中 `unlockStage === 'LATE'` 的兵种用 `ctx.rng.pick` 挑 1 只放入 `bonusSpawnUnitIds`，并固定返回 `blockOwnReviveThisRound: true`。
  3. **`src/data/index.ts`**：re-export `systemEffects`。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/systems-p2.test.ts
  ```

---

### 任务卡 `DS-P2-04`：局外静态 UI（异常图鉴 / 卡组构筑 / 陈列室）与卡组校验
* **状态**：`DEFERRED`（等待 Phase 1.5 完成后再重启）
* **目标文件路径**：
  * `src/data/deckValidation.ts`
  * `src/ui/components/AnomalyCompendium.ts`
  * `src/ui/components/DeckBuilderPanel.ts`
  * `src/ui/components/DeathGalleryPanel.ts`
  * `src/ui/components/index.ts`
  * `src/data/index.ts`
* **必须遵守的接口名**：`CompendiumViewModel`、`DeckBuilderViewModel`、`DeathGalleryViewModel`、`DeckValidationResult`、`MetaUiCommand`、`MIN_DECK_SIZE`、`MAX_DECK_SIZE`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁使用 `innerHTML` 拼动态文本（统一 `textContent`）；组件只读渲染 ViewModel 并通过 `onCommand: (cmd: MetaUiCommand) => void` 回调。
* **实现要求**：
  1. **`src/data/deckValidation.ts`**：导出纯函数 `validateDeck(selectedUnitIds: readonly UnitId[], unlockedUnitIds: readonly UnitId[], unitMap: ReadonlyMap<UnitId, UnitConfig>): DeckValidationResult`：校验张数在 `[MIN_DECK_SIZE(4), MAX_DECK_SIZE(6)]`、无重复 ID、均存在且 `draftWeight > 0`（拒绝 `D01_MINION`）、均已解锁；不合格时返回清晰中文 `reason`。
  2. **`AnomalyCompendium.ts`**：异常图鉴面板（3 页签：`兵种 / Boss / 残缺系统`），展示已解锁详情与未解锁剪影占位，点击条目回调 `SELECT_COMPENDIUM_ENTRY`，底部支持 `CLOSE_META_PANEL`。
  3. **`DeckBuilderPanel.ts`**：4~6 张出战卡组构筑面板，显示当前已选数量、校验结果提示、每个兵种选中态与点击回调 `TOGGLE_DECK_UNIT`，底部提供 `RESET_DEFAULT_DECK` 与 `CONFIRM_DECK`（非法时禁用确认按钮）。
  4. **`DeathGalleryPanel.ts`**：失败者陈列室 & 废案碎片墙面板，展示晴天娃娃离谱死法徽章墙（点击回调 `SELECT_EXHIBIT`）及按 `totalDeaths` 解锁的 `[墨水涂黑]` 正作线索碎片墙。
  5. **`src/ui/components/index.ts`** 与 **`src/data/index.ts`**：补充 re-export。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit
  ```

---

### 任务卡 `DS-P2-05`：Phase 2 数据完整性、12 兵种、8 系统与卡组测试套件
* **状态**：`DEFERRED`（等待 Phase 1.5 完成后再重启）
* **目标文件路径**：
  * `tests/data-integrity.test.ts`
  * `tests/simple-units-p2.test.ts`
  * `tests/systems-p2.test.ts`
* **必须遵守的接口名**：`UnitConfig`、`BossConfig`、`SystemBehavior`、`SystemEffectContext`、`DeckValidationResult`、`MIN_DECK_SIZE`、`MAX_DECK_SIZE`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁破坏既有 Phase 1 测试断言（若更新 `UNIT_CONFIG_MAP.size` 断言，保留 `PHASE1_UNITS.length === 12` 与 `PHASE1_BOSSES.length === 2` 回归断言）。
* **实现要求**：
  1. **`tests/data-integrity.test.ts`**：新增校验 `PHASE2_UNITS` 严格 19 条、`COLLECTIBLE_UNITS` 严格 30 条（`A/B/C/D/E` 各 6 个且 `draftWeight > 0`）、`ALL_UNITS` 31 条（唯一 ID、全非负整数）、`ALL_BOSSES` 8 条（4 表层 + 4 跨线）、`SIMPLE_UNIT_BEHAVIORS` 18 条、`validateDeck` 全边界用例（<4 张、>6 张、重复、未解锁、含 `D01_MINION`、合法 4/6 张）。
  2. **`tests/simple-units-p2.test.ts`**：逐一测试 `DS-P2-02` 的 12 个简单兵种核心行为（重点断言：`C06` 反伤/转移 `propagationDepth === 1` 不死循环、`B02` 最多 3 次复活且受 `READ_ONLY`/`ERASED` 阻止、`D04` 锁定最高 `powerScore` 且带 `CONCEPT_SNIPE`、`D06` 清空正面状态与复活资格、`E03` 4 秒后触发 AOE、`E06` 铺只读区）。
  3. **`tests/systems-p2.test.ts`**：逐一测试 `S01 ~ S08` 确定性触发、同 seed 一致性、`effectivenessBps = 5000` 冲突削弱、`S07` 触发 2 次自毁、`S08` 封禁复活。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npm test
  ```

---

## 六、 Phase 1.5 专项大改版工单（像素模型 + UI 视觉重做 + 1000血与实时派兵）

> **最高优先级**：DeepSeek 请**仅领取本节 `TODO` 任务（`DS-P15-01 ~ DS-P15-04`）**，第五节 `DEFERRED` 状态任务暂勿施工。  
> **契约依据**：`src/types/sprite.ts`、`src/types/common.ts`（`BASE_MAX_HP = 1000`、`DEPLOY_ENERGY_MAX = 100` 等常量）以及 `docs/ARCHITECTURE.md` 第七节视觉规范。  
> **权限红线**：严禁修改 `src/types/`、`src/core/`、`src/network/`、`src/ui/WebCanvasRenderer.ts`、`src/main.ts`、`index.html`、`scripts/`、`docs/ARCHITECTURE.md` 与工程配置；严禁使用 `Math.random()` / `Date.now()` / `new Date()` / `performance.now()` / `any`；UI 组件严禁使用 `innerHTML`。

### Phase 1.5 任务看板总表

| 任务 ID | 任务名称 | 负责目录 | 当前状态 | 依赖任务 |
| :--- | :--- | :--- | :---: | :--- |
| `DS-P15-01` | 全员独立像素点阵库（21 组 ≥ 2 帧动画） | `src/data/` | `TODO` | 无 |
| `DS-P15-02` | 1000 血量与实时派兵数值配置校准 | `src/data/` | `TODO` | `DS-P15-01` |
| `DS-P15-03` | 暗调蓝紫温室 × 绯红故障像素风 UI 重做 | `src/ui/components/` | `TODO` | `DS-P15-01` |
| `DS-P15-04` | 像素完整性校验与新平衡测试 | `tests/` | `TODO` | `DS-P15-01` ~ `DS-P15-02` |

---

### 任务卡 `DS-P15-01`：全员独立像素点阵库
* **状态**：`TODO`
* **目标文件路径**：
  * `src/data/pixelSprites.ts`
  * `src/data/index.ts`（追加 `export * from './pixelSprites';`）
* **必须遵守的接口名**：`PixelSpriteSpec`、`SpriteCategory`、`StaticSpriteId`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁留空白敷衍点阵；严禁修改受保护目录。
* **实现要求**：
  1. 导出 `PIXEL_SPRITES: readonly PixelSpriteSpec[]`、`PIXEL_SPRITE_MAP: ReadonlyMap<string, PixelSpriteSpec>` 与 `getPixelSprite(id: string): PixelSpriteSpec | null`。
  2. 必须完整交付 **21 组**轮廓鲜明、配色符合「暗调玻璃温室 × 绯红故障像素风」的点阵模型，透明像素统一用 `.`，**每组严格满足 `frames.length >= 2` 且每帧严格 `height` 行 × `width` 字符，所有非 `.` 字符都必须在 `palette` 中定义，非透明像素占比 > 15%**：
     * **12 个 Phase 1 兵种**（`category: 'UNIT'`, `16 × 16`）：
       * `A01` 红绿灯猎手（红黄绿信号灯头 + 狙击轮廓）
       * `A02` 镜面行者（冷青菱形镜盾 + 反射高光）
       * `A05` 维度保安（金黄肩章 + 警棍 + 墨镜）
       * `B01` 复活甲杂兵（破损钢盔 + 琥珀心核）
       * `B04` 流浪时间猫（冰蓝猫耳 + 怀表尾）
       * `C02` 潮湿水鬼（滴水兜帽 + 青绿水波）
       * `C03` 薛定谔的鹅（白鹅轮廓 + 半紫问号/纸箱边）
       * `C04` 夺舍史莱姆（荧光酸绿胶体 + 诡异双瞳）
       * `D01` 老实泥头车（重型橙黄车头 + 车灯）
       * `D01_MINION` 泥头小车仔（迷你双轮小车）
       * `D02` 落地堵门怪（紫黑重拳 + 红色降落光环）
       * `E02` 调频过载雷达（旋转青光碟盘 + 天线塔）
     * **2 个 Phase 1 Boss**（`category: 'BOSS'`, `24 × 24`）：
       * `BOSS_LANDLADY` 记仇老板娘·废案裁缝（绯红裁缝剪刀 + 黑墨发髻 + 缝线围裙）
       * `BOSS_HIVE` 废案母巢·同步化身（深紫裂隙肉囊 + 多枚金黄瞳孔 + 触须锚链）
     * **2 个基地建筑**（`category: 'BASE'`, `24 × 24`）：
       * `BASE_PLAYER` 我方玻璃温室塔（蓝紫穹顶 + 冷青核心灯）
       * `BASE_ENEMY` 敌方废案焚烧炉（黑红尖塔 + 绯红熔芯）
     * **5 个场地道具**（`category: 'PROP'`, `12 × 12`）：
       * `PROP_PUDDLE`、`PROP_SOUL_ANCHOR`、`PROP_TERU_DOLL`、`PROP_REDLINE_WARN`、`PROP_ANTI_GIMMICK`
  3. 至少为全部 12 个兵种与 2 个 Boss 提供简洁可用的 `hitPalette`（闪白/绯红受击配色）与合适的 `frameTicks`（例如 `6 ~ 10`）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/pixel-sprites.test.ts
  ```

---

### 任务卡 `DS-P15-02`：1000 血量与实时派兵数值配置校准
* **状态**：`TODO`
* **目标文件路径**：
  * `src/data/units.ts`
  * `src/data/bosses.ts`
  * `src/data/draftPool.ts`
* **必须遵守的接口名**：`UnitConfig`、`BossConfig`、`CardOption`、`DraftContextInput`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁破坏既有 `params` 核心机制键名（保持 `A01.params.movingCritBps === 20000`、`A02.params.reflectBps === 8000`、`B01.params.reviveTicks === 60`、`D01.params.hpLockTicks === 40`、`D02.params.invincibleTicks === 30` 以确保既有单测全绿）。
* **实现要求**：
  1. **`src/data/units.ts`**：为全部 12 条 `PHASE1_UNITS` 补充 `deployCost`（整数 `10 ~ 55`，`D01_MINION` 为 `0`）、`baseDamage`（整数 `35 ~ 130`，明显小于 `BASE_MAX_HP / 5 = 200`，保证攻防节奏紧凑且不秒杀基地）、`spriteId`（与 `id` 一致）；同步按 `1000 HP` 基地节奏微调常规 `stats.maxHp` / `stats.attack`（仍为非负整数，切记检查 `tests/simple-units.test.ts` 与 `tests/core-engine.test.ts` 中是否有硬编码血量依赖）。
  2. **`src/data/bosses.ts`**：为 `BOSS_LANDLADY` 与 `BOSS_HIVE` 补充 `baseDamage`（整数 `90 ~ 140`）、`spriteId`（与 `id` 一致），保持 `params` 结构完整。
  3. **`src/data/draftPool.ts`**：在 `buildSpawnCard` / `buildDoubleCard` / `buildSystemCard` 中填入整数 `cost`（`SPAWN` 取 `config.deployCost ?? 25`，`DOUBLE` 适度上浮且 `<= DEPLOY_ENERGY_MAX`，`DRAW_SYSTEM` 取 `35`）与 `spriteId`（兵种取 `config.spriteId ?? config.id`，系统卡为 `null`）。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npx vitest run tests/data-integrity.test.ts tests/draft-prosperity.test.ts tests/simple-units.test.ts
  ```

---

### 任务卡 `DS-P15-03`：暗调蓝紫温室 × 绯红故障像素风 UI 视觉全面重做
* **状态**：`TODO`
* **目标文件路径**：
  * `src/ui/components/pixelCanvas.ts`（新建：像素点阵小头像 `<canvas>` 绘制辅助函数）
  * `src/ui/components/PortraitHud.ts`
  * `src/ui/components/DraftCardTray.ts`
  * `src/ui/components/ScamOverlayRenderer.ts`
  * `src/ui/components/SettlementModal.ts`
  * `src/ui/components/index.ts`
* **必须遵守的接口名**：`HudViewModel`、`CardOption`、`UIScamEvent`、`RoundSettlementView`、`PlayerCommand`、`UiAnchorSlot`、`PixelSpriteSpec`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`、`REFRESH_DRAFT_ENERGY_COST`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁 `innerHTML` 拼接动态文本（统一 `textContent`）；严禁 UI 内部自行计算概率、能量回复或血量互换；必须保留 `data-ui-anchor` 全部 6 个锚点与 `.hud-hp-swapped` class，且继续保持血条互换期间**不弹剧透文字**。
* **实现要求**：
  1. **`src/ui/components/pixelCanvas.ts`**：导出 `drawPixelSpriteToCanvas(canvas: HTMLCanvasElement, spec: PixelSpriteSpec, frameIndex: number, scale: number, useHitPalette?: boolean): void` 与 `createPixelIconCanvas(spriteId: string, scale?: number): HTMLCanvasElement`（`imageSmoothingEnabled = false`，设置 `image-rendering: pixelated`，内部直接查 `getPixelSprite`）。
  2. **整体视觉风格**：全部 4 个组件统一改版为**暗调蓝紫玻璃温室 × 绯红故障像素风**（主底 `#0b0a18`/`#15132b`，冷青边框 `#62e6d8`，绯红警告 `#ff2e55`，能量金 `#ffd166`，`2px` 锐利边框 + 硬像素阴影 `2px 2px 0 #07060f`，`tabular-nums` 等宽数字，零软大圆角）。
  3. **`PortraitHud.ts`**：
     * 顶部紧凑双 1000 血条 + 心数像素图标 + 兵力角标 + 基地半血应急脉冲徽章（读取 `side.emergencyPulseReady`）。
     * 紧凑顺境值条与阶段/回合徽章、绯红故障风格 Boss 血条/章节横幅/即死红线预警条。
     * 底部嵌入 **10 格像素实时能量条**（读取 `hud.player.deployEnergy` 与 `hud.player.deployEnergyMax`，缺省显示 `0/100`）。
  4. **`DraftCardTray.ts`**：
     * 当 `hud.phase === 'DRAFT'` 或（`hud.phase === 'COMBAT' && hud.realTimeDeployEnabled === true`）时常驻显示并可点击！
     * 点击派发规则：`hud.phase === 'DRAFT'` 发 `{ type: 'SELECT_CARD', cardId, tick }`；`hud.phase === 'COMBAT'` 发 `{ type: 'DEPLOY_CARD', cardId, tick }`。
     * 每张卡片内嵌 `createPixelIconCanvas(card.spriteId ?? card.unitId ?? '', 2)` 像素小头像与金色费用角标（读取 `card.cost`）；在 `COMBAT` 阶段能量不足时呈现灰态边框与半透明禁用视觉。
     * 刷新按钮显示能量费用角标（读取 `hud.refreshEnergyCost`），保留逃跑躲避坐标驱动与墨水涂黑遮罩。
  5. **`ScamOverlayRenderer.ts` & `SettlementModal.ts`**：同步翻新为像素故障风弹窗与按钮，保留全部既有交互回调与防软锁逻辑。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit
  ```

---

### 任务卡 `DS-P15-04`：像素完整性校验与新平衡测试
* **状态**：`TODO`
* **目标文件路径**：
  * `tests/pixel-sprites.test.ts`（新建）
  * `tests/data-integrity.test.ts`
  * `tests/draft-prosperity.test.ts`
* **必须遵守的接口名**：`PixelSpriteSpec`、`BASE_MAX_HP`、`DEPLOY_ENERGY_MAX`、`UnitConfig`、`BossConfig`、`CardOption`（均从 `@/types` 导入）。
* **严禁事项**：严禁使用 `Math.random()` / `Date.now()` / `any`；严禁削弱或删掉既有核心回归测试。
* **实现要求**：
  1. **`tests/pixel-sprites.test.ts`**：校验全部 21 组 ID（12 兵种 + 2 Boss + 2 基地 + 5 道具）均存在；尺寸符合规范（兵种 `16×16`、Boss/基地 `24×24`、道具 `12×12`）；`frames.length >= 2`；每帧严格 `height` 行 × `width` 字符；所有非 `.` 像素字符都在 `palette` 中定义；`nonTransparentRatio > 0.15`。
  2. **`tests/data-integrity.test.ts`**：追加校验所有 12 兵种 `deployCost`、`baseDamage`、`spriteId` 合法（`D01_MINION.deployCost === 0`；常规单位 `0 < baseDamage < BASE_MAX_HP / 5`）且能在 `PIXEL_SPRITE_MAP` 找到对应像素点阵；2 个 Boss 的 `baseDamage` 与 `spriteId` 合法。
  3. **`tests/draft-prosperity.test.ts`**：追加校验 `generateDraftOptions` 输出的每张卡片均包含非负整数 `cost`（且 `<= DEPLOY_ENERGY_MAX`），兵种卡带合法 `spriteId`。
* **验收命令**：
  ```powershell
  npm run audit:deepseek; npx tsc --noEmit; npm test
  ```
