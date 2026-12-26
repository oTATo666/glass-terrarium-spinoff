# 双 Agent 协作开发总控方案（Google Antigravity 主控 + DeepSeek 外包）

## 一、 角色分工与指挥链

```text
[制作人 / 你]
     │  下发《glass_terrarium_spinoff_plan.md》
     ▼
[Google Antigravity] ── 总架构师 / 审批官 / 高难攻坚（Tech Lead）
     │  1. 审批整体技术规划，冻结核心接口契约 (src/types/)
     │  2. 拆分“简单外包工单”写入 docs/DEEPSEEK_TASKS.md
     │  3. 亲手编写高难度核心引擎与复杂机制 (src/core/, src/network/)
     │  4. 验收 DeepSeek 提交的代码（防越权 / 类型检查 / 确定性检查 / 单测）
     ▼
[DeepSeek] ── 外包执行工程师（Worker）
     │  只认 Antigravity 冻结的接口与工单
     │  负责配置表、简单兵种、常规 UI、文案、Mock 与单元测试
     └── 完成后写提审报告，交回 Antigravity 审批合并
```

---

## 二、 目录权限隔离（硬性红线）

| 目录 / 文件 | 负责 Agent | 权限规则 | 存放内容 |
| :--- | :--- | :--- | :--- |
| `docs/ARCHITECTURE.md` | **Antigravity** | 独占修改（DeepSeek 只读） | 审批后的技术架构、规则裁决优先级、解耦设计 |
| `src/types/` | **Antigravity** | 独占修改（DeepSeek 只读） | 冻结的 TypeScript 核心接口契约 |
| `src/core/` | **Antigravity** | 独占修改（DeepSeek 严禁触碰） | 确定性战斗循环、对象池、规则拦截链、时间快照回溯、UI 诈骗劫持、高难 Boss AI |
| `src/network/` | **Antigravity** | 独占修改（DeepSeek 严禁触碰） | WebSocket 选牌/种子同步、双人甩锚点状态机、抖音 SDK 真实桥接 |
| `docs/DEEPSEEK_TASKS.md` | **协同工单** | Antigravity 派单与审批，DeepSeek 更新状态 | 外包任务卡、验收标准、返工意见 |
| `src/data/` | **DeepSeek（外包）** | 按契约编写，Antigravity 审批 | 30 兵种表、8 残缺系统表、Boss 参数、阴间短语、废案碎片文本 |
| `src/units/simple/` | **DeepSeek（外包）** | 按契约编写，Antigravity 审批 | 简单机制兵种的具体逻辑实现 |
| `src/ui/components/` | **DeepSeek（外包）** | 按契约编写，Antigravity 审批 | 竖屏基础 HUD、卡槽、图鉴、卡组选择、结算页、失败者陈列室 |
| `src/mocks/` & `tests/` | **DeepSeek（外包）** | 按契约编写，Antigravity 审批 | 抖音平台本地 Mock、配置完整性校验脚本、基础单元测试 |

---

## 三、 困难任务（Antigravity）vs 简单外包（DeepSeek）清单

### Phase 0：规划审批与骨架冻结
* **Antigravity**：审查 `glass_terrarium_spinoff_plan.md` 规则死锁风险 → 输出 `docs/ARCHITECTURE.md` → 初始化 TS 工程与 `src/types/` 契约 → 生成 `docs/DEEPSEEK_TASKS.md` 派单。

### Phase 1：Web 可玩原型（MVP）
* **Antigravity（攻坚）**：
  * 固定步长确定性战斗循环（20Hz/60Hz）+ 对象池 + 超限合体（`×10`）
  * 规则拦截链（`即死红线 > 无坐标态 > 领域封禁 > 因果倒置 > 镜面反伤 > 常规伤害`）
  * 3 秒环形缓冲区时间快照与回溯引擎（支持回溯再吃一遍伤害、时间猫局部回拨、灵魂锚点劫持复活位置）
  * UI 诈骗劫持层（逃跑按钮、血条互换、假广告弹窗、倒计时暗改、UI 藏化身）
  * 高难机制怪（夺舍、伪人、维度保安、切面投影）+ 【记仇老板娘】&【废案母巢】
* **DeepSeek（外包）**：
  * 首批 10 兵种数据配置 + 简单兵种实现（泥头车、落地堵门怪、红绿灯猎手、复活甲杂兵、水鬼、镜面行者）
  * 三选一卡池抽取算法与顺境值增减公式
  * 9:16 竖屏基础 UI 组件（血条/心心/顺境条/卡槽/结算页）+ 整活文案与废案碎片库
  * 配置表校验脚本与基础单元测试

### Phase 2：全量内容扩充
* **Antigravity（攻坚）**：【Lv.9999 伪神】、【嵌套悖论箱】、【绝对数值体】三大跨线 Boss；系统冲突判定器；玩家操作日志持久化与章节名横幅；200 鹅同屏压测与死锁兜底。
* **DeepSeek（外包）**：余下 20 兵种与 8 残缺系统配置及简单实现；异常图鉴、卡组构筑、失败者陈列室静态界面与成就表。

### Phase 3：联机与抖音平台移植
* **Antigravity（攻坚）**：轻量 WebSocket 房间服（选牌+种子+哈希防作弊）；双人合作+甩锚点卖队友状态机；Cocos Creator 3.x 移植、4MB 主包分包优化、抖音真实 SDK 接入。
* **DeepSeek（外包）**：抖音 `tt.*` API 本地 Mock；20 套异步 PvP 兜底镜像阵容表；预设阴间快捷短语组件。

---

## 四、 Antigravity 审批门禁（4 条硬指标，不达标一律打回）

1. **零越权**：`git diff --name-only` 检查，DeepSeek 严禁触碰 `src/types/`、`src/core/`、`src/network/`。
2. **零类型错**：`npx tsc --noEmit` 必须 0 Error，严禁滥用 `any`。
3. **确定性合规**：所有逻辑/兵种/抽卡代码**严禁使用 `Math.random()` 或 `Date.now()`**，必须统一走 `ctx.rng` 和 `ctx.tick`。
4. **测试全绿**：配置校验脚本与对应单元测试 100% Pass。
