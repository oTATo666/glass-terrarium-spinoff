# 《琉璃箱庭：废案回收站》双 Agent 开发启动包

解压到你的本地工作文件夹后，按以下 4 步即可启动开发：

## 快速开工步骤

1. **打开工作目录**：用你的 IDE（或 Antigravity 工作区）打开解压后的项目根目录。
2. **第一步（启动总控 Antigravity）**：
   复制 `prompts/01_ANTIGRAVITY_START.md` 的全部内容发给 **Google Antigravity**。
   等待它审批完 `glass_terrarium_spinoff_plan.md`，自动生成 `docs/ARCHITECTURE.md`、`src/types/` 契约接口与 `docs/DEEPSEEK_TASKS.md` 外包派单。
3. **第二步（启动外包 DeepSeek）**：
   复制 `prompts/02_DEEPSEEK_START.md` 的全部内容发给 **DeepSeek**，让它领取 `docs/DEEPSEEK_TASKS.md` 中的简单外包任务干活；与此同时 Antigravity 继续并行开发 `src/core/` 里的困难核心模块。
4. **第三步（审批合并与下一轮派单）**：
   DeepSeek 干完一批后，复制 `prompts/03_ANTIGRAVITY_REVIEW.md` 发给 **Antigravity** 进行自动验收、打回或合并，并派发下一批任务。

## 文件说明
* `glass_terrarium_spinoff_plan.md` — 项目完整总计划书 v3.0（世界观、30 兵种、8 大 Boss、8 残缺系统、抖音联机与合规方案）
* `AGENT_WORKFLOW.md` — Antigravity + DeepSeek 双 Agent 分工规范、权限隔离表与审批门禁
* `prompts/` — 开箱即用的 3 份指令模板（总控启动 / 外包启动 / 审批验收）
* `src/`、`docs/`、`tests/` — 已按权限边界预建好的标准目录骨架
