# 《废案回收站》（`glass-terrarium-spinoff`）全仓库安全审计报告

- **审计日期**：2027-01-01
- **审计目标仓库**：`D:\琉璃箱庭：废案回收站\glass_terrarium_spinoff_starter`
- **审计范围**：
  - 全工作树文件：`src/`、`relay-worker/`、`scripts/`、`public/`、`docs/`、`prompts/`、`tests/`、`package.json`、`package-lock.json`（102 个包）、`.gitignore`、`index.html` 及构建产物 `dist/`。
  - 实时依赖漏洞核验：已成功执行 `npm audit --json`（在线返回 3 条漏洞记录，全部位于 `devDependencies`）。
- **环境限制声明**：
  - 当前会话沙箱对 `.git/` 目录无读权限，**未扫描历史提交对象**。建议在本机补充执行 `git log -p` 或 `gitleaks detect --source .` 以排除历史提交曾误传敏感信息。

---

## 一、分级总览

| 严重级别 | 数量 | 摘要 |
| :--- | :---: | :--- |
| **P0 Critical（源码/凭据/隐私）** | **0** | 零硬编码密钥/私钥/Token 泄漏，零私聊与个人数据（PII）残留，生产 `dist/` 零运行时依赖 |
| **P1 High** | **2** | ① **`npm audit` 报 Critical（仅开发态）**：`vitest@3.2.7` / `tinypool@1.1.1` 原型污染 RCE 小工具链（`GHSA-5gmw-xhrv-c9v3`、`GHSA-85c8-ppgw-ccpr`）；因仅限 `devDependencies` 且未打包进 `dist/`，实际生产风险降级，但仍属 CI/本机高优修复项；② `relay-worker/src/index.ts` 缺少 WebSocket `Origin` 校验与鉴权，存在跨站 WebSocket 劫持（CSWSH）及第三方蹭用 Cloudflare DO 计费风险 |
| **P2 Medium** | **4** | ① **`npm audit` Moderate（开发态）**：`@vitest/mocker` 路径穿越与未鉴权 mock 注入（`GHSA-82fw-gwwq-j7x9`、`GHSA-qxg6-89mg-rqv8`）；② **`picomatch@4.0.7`**（`tinyglobby` 传递开发依赖）存在已知 ReDoS / globstar 绕过风险（CVE-2026-112366 / CVE-2026-138148，虽未被 `npm audit` 当次列出但仍建议跟踪升级）；③ `relay-worker/src/index.ts` 缺乏消息 `type` 白名单、真实 UTF-8 字节上限与速率限制；④ `WebSocketRelayTransport.ts` / `MultiplayerSession.ts` 缺乏远端 JSON 帧运行时 Schema 校验且允许明文 `ws://` |
| **P3 Low** | **3** | ① `esbuild@0.25.12`（开发依赖）内嵌 Go 运行时二进制可能触发部分 SCA 工具告警（构建态无暴露）；② `relay-worker/` 缺独立 `package.json`/锁文件，且 `.gitignore` 未显式忽略 `.dev.vars*` 与 `.wrangler/`；③ 房间邀请码正则 `^[A-Z0-9]{4,8}$` 允许 4 位短码，存在低熵蹭房可能 |
| **Info（核实干净）** | **5** | 密钥零泄漏、PII/私聊零残留、前端零 XSS 注入点、`vite@6.4.6` & `rollup@4.71.1` 已免疫关键 CVE、WebRTC STUN IP 暴露说明 |

---

## 二、逐项发现详情

### 2.1 密钥 / 私聊 / 个人数据残留扫描（结论：**干净，0 项泄漏**）

对全部源码、配置、文档、提示词、测试及 `dist/` 构建产物执行正则与人工复核：
- **云凭据与 API Key**（`AKIA...`、`AIza...`、`ghp_...`、`github_pat_...`、`sk-...`、`xox...`、`BEGIN PRIVATE KEY`、`Bearer ...`、`CF_API_TOKEN`、`CLOUDFLARE_API_TOKEN`、硬编码 `password`/`secret`/`api_key`）：**0 命中**。
- **`relay-worker/wrangler.jsonc`**：仅包含公开 Worker 名、入口与 DO 绑定，无 `account_id`、无密钥、无真实生产域名。
- **敏感域名 / 地址命中（均为无害占位符或 npm funding）**：
  - `src/ui/components/InviteLobbyPanel.ts:178`：UI 输入框占位符 `'例如 wss://your-worker.workers.dev'`。
  - `package-lock.json`：仅包含上游包开源仓库 `sponsors` URL。
- **私聊 / 个人数据（PII）**（真实姓名、手机号、邮箱、身份证、微信/QQ、本地用户目录 `C:\Users\` / `D:\`、私人聊天记录关键词）：**0 命中**。
- **自由文本聊天风险**：项目文档与实现均遵循“严禁自由文字聊天输入”红线，仅支持预设短语与联机协议枚举消息（`glass_terrarium_spinoff_plan.md` 中“阴间聊天群”仅为游戏卡牌 `S04` 名称）。
- **构建产物 `dist/`**：扫描 `dist/` 全部文件，**0 命中**任何本地路径、密钥或个人数据。

### 2.2 依赖漏洞审计（`npm audit --json` 实测 + `package-lock.json` 102 包）

> 本项目 `package.json` **无任何生产 `dependencies`**，全部依赖均为 `devDependencies`（构建与测试工具链），不随游戏前端静态资源发布至浏览器。

| 依赖包 | 当前版本 | 级别（`npm audit` / 情报） | 关联公告 | 影响面与修复方案 |
| :--- | :--- | :--- | :--- | :--- |
| `tinypool`（传递自 `vitest`） | `1.1.1` | **Critical** | `GHSA-5gmw-xhrv-c9v3`（worker options 原型污染致 RCE，影响 `<=2.1.0`）；`GHSA-85c8-ppgw-ccpr`（`run()` options 原型污染致 RCE，影响 `<2.1.2`） | 仅开发/CI 测试运行态；不可信测试配置下存在风险。升级 `vitest` 至 `5.1.2` 修复 |
| `vitest`（直接 `devDep`） | `3.2.7` | **Critical**（聚合） | 依赖 `tinypool` 与 `@vitest/mocker`；另含 `GHSA-82fw-gwwq-j7x9` | 仅开发/CI 测试运行态。`npm install -D vitest@5.1.2`（大版本升级，需回归全量测试） |
| `@vitest/mocker`（传递自 `vitest`） | 随 `vitest@3.2.7` | **Moderate**（CVSS 5.9 / 4.7） | `GHSA-82fw-gwwq-j7x9`（Redirect Mock 路径穿越读任意文件，`<4.1.11`）；`GHSA-qxg6-89mg-rqv8`（未鉴权手动 mock 注册代码注入，`<4.1.12`） | 仅测试服务开启时存在风险。随 `vitest@5.1.2` 一并修复 |
| `picomatch`（传递自 `tinyglobby`） | `4.0.7` | **Medium**（外部情报） | `CVE-2026-112366`（extglob ReDoS）；`CVE-2026-138148`（globstar 换行绕过） | 仅构建/文件匹配态。关注上游修补版本或通过 `overrides` 升级 |
| `esbuild`（传递自 `vite`） | `0.25.12` | **Low**（信息性） | 部分 SCA 会标记内嵌 Go 运行时历史 CVE（旧 CORS `GHSA-67mh-4wv8-2f99` 已于 `0.25.0` 修复） | 构建态不对外暴露，实际风险极低 |
| `vite` | `6.4.6` | **Clean** | 已修复 `CVE-2026-140097`（Critical RCE）、`CVE-2026-118662`、`CVE-2026-112945` | 保持勿用 `--host` 暴露开发服至公网 |
| `rollup` | `4.71.1` | **Clean** | 已修复 `CVE-2026-27606`（Arbitrary File Write） | 安全 |

`npm audit --json` 原始汇总：`{"info":0,"low":0,"moderate":1,"high":0,"critical":2,"total":3}`，官方修复路径：`vitest@5.1.2`（semver major）。

### 2.3 应用与中继层代码安全审计

1. **[P1 High] `relay-worker/src/index.ts` 缺少 WebSocket `Origin` 校验与鉴权**
   - 位置：`InviteRoomDO.fetch` 与默认 `fetch`（`/api/room/<INVITE_CODE>?role=HOST|GUEST`）。
   - 风险：任何第三方网站均可直接对任意房间码发起 WebSocket 升级（CSWSH / 跨站蹭房），并可能消耗 Cloudflare Durable Objects 请求与连接配额。
   - 建议：在升级 WebSocket 前校验 `request.headers.get('Origin')` 是否在允许域名白名单内；可选为房主建房签发随机一次性令牌或接入 Rate Limiting / Turnstile。

2. **[P2 Medium] `relay-worker/src/index.ts` 缺乏消息 `type` 白名单、真实 UTF-8 字节上限与速率限制**
   - 位置：`InviteRoomDO.webSocketMessage`（L53–63）。
   - 细节：`message.length > 32768` 检查的是 JavaScript UTF-16 码元长度，多字节 UTF-8 报文实际字节可达 ~98KB；仅校验 `'type' in parsed`，未限定合法 `LockstepWireMessage.type` 枚举，也未限制单连接每秒转发频率。
   - 建议：改用 `new TextEncoder().encode(message).byteLength > MAX_MESSAGE_BYTES`；对 `parsed.type` 实施严格 `Set` 白名单；增加每连接简单令牌桶/滑窗限速（超出即丢弃或以 `1008` 关闭）。

3. **[P2 Medium] 前端传输层缺乏运行时 Schema 校验且允许明文 `ws://`**
   - 位置：`src/network/WebSocketRelayTransport.ts`（L8–17、L20–45）及 `src/network/MultiplayerSession.ts`。
   - 细节：`parseWireMessage` 仅检查 `typeof obj.type === 'string'` 后直接 `obj as unknown as LockstepWireMessage` 强转；畸形报文（如 `commands` 非数组、`deckUnitIds` 非数组）可能在对端引发未捕获异常。此外用户输入自定义 `relayUrl` 时允许 `ws://` / `http://`，在非本地调试环境下会明文传输房间报文。
   - 建议：在 `parseWireMessage` 中按 `msg.type` 补充轻量字段类型守卫；生产 HTTPS 页面默认拒绝非 `127.0.0.1` / `localhost` 的明文 `ws://` 连接。

4. **[P3 Low] `relay-worker/` 部署配置与 `.gitignore` 加固**
   - `relay-worker/` 缺少独立 `package.json` 与锁文件，Wrangler/Workers 类型依赖版本未固定。
   - 根目录 `.gitignore` 忽略了 `.env` / `.env.local`，但未显式忽略 `.dev.vars`、`.dev.vars.*` 与 `.wrangler/`，建议补充以防后续配置 Cloudflare Worker 本地变量时误提交。

5. **[P3 Low] 邀请码最小长度偏短**
   - 位置：`relay-worker/src/index.ts` L8（`ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/`）。
   - 虽然客户端生成器固定产出 6 位大写字母数字（`InviteCode.ts`），但服务端仍接受 4 位短码，建议统一收紧为 `^[A-Z0-9]{6,8}$`。

6. **[Info] 前端 XSS / 代码注入与 WebRTC 隐私基线**
   - 全量扫描 `src/` 与 `relay-worker/`：零真实 `innerHTML` / `outerHTML` / `document.write` / `insertAdjacentHTML` / `dangerouslySetInnerHTML` / `eval` / `new Function` 调用，所有 UI 渲染均使用 DOM API 与 `textContent`。
   - `src/network/WebRtcManualTransport.ts` 默认使用 `stun:stun.l.google.com:19302`；P2P 直连按 ICE 协议会暴露客户端公网候选 IP 给对端，属于 WebRTC 预期行为，建议在联机大厅 P2P 页签向玩家明示。

---

## 三、优先修复路线图

1. **立即（P1）**：
   - 在 `relay-worker/src/index.ts` 增加 `Origin` 白名单校验、消息 `type` 白名单、真实 UTF-8 字节上限与基础限流。
   - 在独立分支评估并执行 `npm install -D vitest@5.1.2`（验证全部测试与 `audit:gate` 通过后合并），清零 `npm audit` 全部 3 条漏洞告警。
2. **短期（P2/P3）**：
   - 为 `WebSocketRelayTransport.ts` 增加 `LockstepWireMessage` 运行时结构守卫，并在 HTTPS 生产环境拦截非本地明文 `ws://`。
   - `.gitignore` 增补 `.dev.vars`、`.dev.vars.*`、`.wrangler/`；将 `ROOM_CODE_PATTERN` 最小长度收紧为 6 位。
   - 本机（具备 `.git` 读取权限）补充运行一次历史密钥扫描：
     ```powershell
     gitleaks detect --source "D:\琉璃箱庭：废案回收站\glass_terrarium_spinoff_starter"
     ```

---

## 四、第二轮安全修缮处置记录（2027-01-01）

- **已升级 `vitest` `3.2.7` → `5.1.2`**（移除 `tinypool@1.1.1` 及旧版 `@vitest/mocker`），**已全部清零 `npm audit` 漏洞告警**：
  - 复测 `npm audit --json`：`{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}`（EXIT=0）。
  - 回归验证：`typecheck`（EXIT=0）、`test:lockstep`（3/3）、`npm test`（13 文件 / 149 用例全绿）、`audit:gate`（0 violations）、`vite build`（EXIT=0）。
- **已加固 `.gitignore`**：新增 `.dev.vars`、`.dev.vars.*`、`.wrangler/`，防止后续 Cloudflare Worker 本地环境变量与构建缓存误入库。
- **剩余待办（需后续专项评估）**：`relay-worker/src/index.ts` 的 WebSocket `Origin` 校验、消息 `type` 白名单/UTF-8 字节上限/限流及客户端 `WebSocketRelayTransport.ts` 运行时 Schema 守卫仍按第三节路线图跟进。
