# Qoder MCP Hub 计划书（Plan）

> 版本 1.0 · 2026-12-03 · 状态：M1 已完成，M2 正在实施
> 本文是**唯一的需求与验收依据**。实现与本文件冲突时，以本文件为准；要改需求，先改本文。

---

## 0. 一页摘要

**做什么**：给 Qoder / QBot 补上一层「MCP 发现与配置」的基础设施。
三个交付物捆在一个仓库里：**机器可读目录**（货架）+ **qmcp CLI**（安装）+ **自动体检**（可信度）。

**给谁**：在 Qoder（800 万用户池）里想接 MCP 但被 `settings.json` 卡住的中文开发者；
以及从 Grok Bot / Cursor 迁移过来、发现配置抄不过来的那批人。

**成功标准**（可量化，按优先级）：
1. 外部用户能**不改一行源码**完成「找到 → 接入 → 验证」闭环（`list → show → add → doctor`）。
2. 目录里每条都带**可机器复核**的存活证据（`catalog/health.json`），不吃「人工说验过」这一套。
3. 3 个月内 star 300–800（中性预期）；10k+ 明确**不作为目标**（见 §10）。

**一句话定位**：不是又一个 awesome-list，是**一个会自己体检的 Qoder MCP 目录**。

---

## 1. 问题定义

| # | 用户实际卡在哪 | 官方现状 | 本项目的回答 |
| --- | --- | --- | --- |
| P1 | 找不到 MCP 服务器 | QBot 无连接器市场；官方生态早期 | 13→50 条人工筛选目录，带「能干什么」人话描述 |
| P2 | 配置抄过来用不了 | Qoder 配置比 Claude Desktop 多 `type`/`trust`/`includeTools`/作用域/懒加载，直接抄必炸 | 目录内部统一模型，落地时翻译成目标端格式（§5） |
| P3 | 接上了不知道通不通 | 无内置探测；一个不回握手的服务器能拖住整轮 | `qmcp doctor` 单条握手；`qmcp health` 全量周检 |
| P4 | 配错了弄坏配置 | 手写 JSON 易错 | 默认 dry-run，`--write` 才写，写前备份，坏 JSON 直接退出 |
| P5 | 列表一周就过期 | 所有 awesome-list 的宿命 | CI 每周体检，失败自动降级并开 issue |

---

## 2. 完全体形态（v1.0 定义）

v1.0 = 下面五件全部成立，缺一条都不算完成：

- **A. 目录**：`catalog/servers.json` ≥ 50 条，字段通过 schema 校验，README 表格 100% 由它生成。
- **B. CLI**：`list / show / add / doctor / health / export / validate` 七个命令，零运行时依赖，Node ≥ 18，三平台可用。
- **C. 体检**：`health` 输出 `catalog/health.json`；GitHub Actions 每周自动跑；失败条目在 README 上标红并可追踪。
- **D. 多端**：同一份目录可导出 Qoder / Cursor / Claude Code / Grok Bot 四种目标端配置（`export`）。
- **E. 分发**：`npx qoder-mcp-hub <cmd>` 可直接用（npm 已发）；README 有 30 秒上手 + 6 个坑清单。

**明确不做**（防止范围膨胀）：
不做 MCP 运行时/网关、不做托管服务器、不做 Web UI 站点、不做账号体系、不替用户保管密钥。

---

## 3. 技术路径与里程碑

| 里程碑 | 内容 | 验收 | 状态 |
| --- | --- | --- | --- |
| **M1** | 目录 + CLI（list/show/add/doctor/validate）+ 合并备份 + CI + 测试 | `node bin/qmcp.mjs validate` 通过；`node test/smoke.mjs` 全绿 | ✅ 已完成 |
| **M2**（本次） | `health` 全量体检 + `export` 多端导出 + health.json + 周更 CI + README 体检区块 | 见 §9 验收清单 V1–V8 | 🔄 进行中 |
| **M3** | 条目扩到 30–50；把能跑的全部提成 🟡；npm 首发 `0.2.0` | 目录 ≥30 条且 ≥60% 有 health 记录 | 🔄 条目已达 30 条；npm 发布由 Codex 负责 |
| **M4** | Grok Bot / Cursor 迁移专题 + 多端 profile 打磨 + 社区 PR 模板 | 至少 3 个外部 PR 合并 | ⬜ 待办 |

**技术路径的核心判断**：这个项目 90% 的价值来自**数据与可信度**，不是代码量。
所以先做「能自动产出证据的管道」（M2），再做「往管道里灌数据」（M3）。顺序反了就是一次性列表。

---

## 4. 数据模型

### 4.1 `catalog/servers.json`（人写的，唯一事实来源）

```jsonc
{
  "schemaVersion": 1,
  "updatedAt": "YYYY-MM-DD",
  "categories": [{ "id": "docs", "name": "文档与检索" }],
  "servers": [{
    "id": "kebab-case，全局唯一，CLI 参数",
    "name": "显示名", "vendor": "维护方", "category": "必须是已声明 id",
    "summary": "一句话，说能干什么，不写营销词",
    "transport": "stdio | http | sse",
    "command": "stdio 必填", "args": ["可含 {{VAR}}"],
    "url": "http/sse 必填", "headers": { "K": "可含 {{VAR}}" },
    "env": [{ "name": "VAR", "required": true, "hint": "", "url": "" }],
    "auth": "none | apikey | oauth",
    "tools": ["真实工具名"], "risk": "low | medium | high",
    "docs": "链接", "license": "MIT",
    "verified": "listed | smoke | qoder",   // 人工判定，禁止自动改写
    "checkedAt": "YYYY-MM-DD", "notes": "踩坑提示"
  }]
}
```

**不变量**（CI 强制）：
1. `{{VAR}}` 与 `env[].name` 必须双向一一对应（用了要声明，声明了要用）。
2. `id` 匹配 `/^[a-z0-9][a-z0-9-]*$/` 且不重复。
3. `category` 必须在 `categories` 内。
4. `verified` 只能人工改；`health` **只写 health.json，绝不回写 verified**。
5. `required:false` 的变量缺失时，包含它的整个参数/header 被丢弃（不留 `--flag` 空尾）。

### 4.2 `catalog/health.json`（机器写的，只读证据）

```jsonc
{
  "schemaVersion": 1,
  "updatedAt": "ISO8601",
  "scope": "remote | all",
  "summary": { "ok": 5, "fail": 1, "skipped": 7, "total": 13 },
  "entries": {
    "context7": { "status": "ok | fail | skipped", "at": "ISO8601", "ms": 812, "tools": ["..."], "note": "server v1.2.3", "reason": "need credentials" }
  }
}
```

规则：
- 有 `required` 变量或 `auth: "oauth"` 且未登录 → `skipped`（reason: `need credentials` / `need oauth login`），**不算失败**。
- README 展示规则：按状态排序（通过 → 待登录 → 失败），同状态按响应时间升序；列包含
  `传输 / 状态 / 响应 / 认证 / 说明`，让读者一眼判断「哪条能现在就用、多快、要不要登录」。
- 探活范围：
  - 本地 `stdio`：`initialize` + `tools/list`，拿到工具名即断开；
  - 远程 `http/sse`：只做 `initialize`，尽量从响应里读 `serverInfo`。
    **不引入会话状态**（不传 `mcp-session-id`、不做二次请求），避免把「需要协商」误判成「挂了」。
- 全量体检失败数 > 0 时，CI job 标记失败但不阻塞 `main`（周检性质）；README 显示红块。
- **CI 周任务只跑 `--remote`**（约 15 秒，不依赖 runner 上有 npx/uv，结果稳定可复现）；
  本地 stdio 条目由贡献者在各自机器上用 `qmcp doctor <id>` 单条验证，不纳入自动体检。
- `health.json` 是**整体覆盖写**，`scope` 字段标明本次覆盖范围（`remote` / `all`），
  避免读者误以为"本地条目也被测过"。

---

## 5. 多端导出映射（`qmcp export`）

同一份目录模型 → 目标端配置文件。差异集中在一张表里：

| 字段 | Qoder | Cursor | Claude Code | Grok Bot（团队插件 mcp.json） |
| --- | --- | --- | --- | --- |
| stdio | `command`/`args`/`env`/`cwd` | 同 Qoder | 同 Qoder | 同 Qoder |
| 远程 | `type:"http"` + `url` + `headers` | `url` + `headers`（不带 type） | `type:"http"` + `url` | `url` + `headers`，密钥用 `${VAR}` 占位 |
| 包名 | `mcpServers` | `mcpServers` | `mcpServers` | `mcpServers` |

**约束**：导出器是**纯函数**（目录条目 + 变量 → JS 对象），不做 IO；写文件由 CLI 负责，一次只写一个 `--out`。
未提供必填变量时：占位符替换为 `""` 并打印警告，除非 `--allow-placeholder` 才静默。

**TRAE / TRAE 宝（`--target trae`）**：同样去掉 `type`，额外去掉 `cwd`；`command` 含空格时返回 warning
（官方限制：command 不允许含空格，仅支持 `${workspaceFolder}` 变量）。这条限制写进告警而不是静默产出坏配置。

**目标端由注册表驱动**（`lib/targets.mjs`）：每端一行数据（id / 名称 / 配置路径 / dropType / dropCwd /
noSpaceCommand / placeholder / 文档 / 提醒），导出逻辑只有一份。**加一个客户端 = 加一行 + 一条测试**，
不需要动 `lib/exporters.mjs`。当前覆盖 8 个：qoder / trae / grok / cursor / claude / gemini / cline / kiro。
未纳入的（如 Windsurf 的远程字段叫 `serverUrl`、VS Code 的键叫 `servers`、Codex CLI 是 TOML）需要额外适配，
验证过文档再加，不许猜。

---

## 6. 质量门（CI 必须全绿才算合并）

1. `node bin/qmcp.mjs validate` —— 0 错误。
2. `node test/smoke.mjs` —— 全通过（允许因环境跳过 doctor 真机用例，但必须打印「跳过」）。
3. `node scripts/render-readme.mjs --check` —— README 与 catalog 同步。
4. 零运行时依赖：`package.json` 的 `dependencies` 必须为空。
5. `qmcp` 任何命令在**未加 `--write`** 时不得修改任何文件（有测试覆盖）。
6. 写配置只经 `mergeInto()`，且必须留 `.bak-*`。
7. Windows 上 `doctor` / `health` 起子进程时，命令与参数必须逐项加引号（`buildSpawnInvocation` 有回归测试），否则 `C:\Program Files\...` 会被截断。

---

## 7. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 官方把「0 门槛配置」做到底，配置层价值被吃掉 | 高 | 价值锚点放在**跨生态迁移 + 可验证**，放下在「帮你手写 JSON」 |
| 目录腐烂 | 高 | 周检 + 自动降级（M2 已做） |
| `doctor`/`health` 在用户机器上跑第三方 `npx -y` 最新版 | 中 | 只握手不调工具、超时断开、文档明写风险；SECURITY.md 有边界表 |
| Qoder 改 `settings.json` 结构 | 中 | 优先包官方 `qoder mcp add`；自己写文件时严格校验 JSON |
| 沙箱/CI 环境无法起子进程 | 低 | 测试允许 skip 且打印原因，不静默通过 |
| 品类天花板低（对标 mcp-gearbox 62 star） | 中 | 不押爆款预期，按「占位 + 攒人」评估 ROI |

---

## 8. 非目标与停止条件

**非目标**：不做 MCP 运行时、不做代理、不收佣金排序、不做 Web 站点、不做账号系统、不保证条目安全（只标注风险与验证等级）。

**何时该停**（诚实止损）：
- M3 结束后 4 周内，`health` 通过率 < 60% 且没有外部 PR → 说明维护成本高于收益，转为「只保留一个精品列表 + 冻结新增」。
- QBot 在 90 天内仍无法让普通订阅用户开 MCP（企业需管理员开启） → 重心切到 Qoder CLI 用户，仓库名与文案同步调整。

---

## 9. 给审查 Agent 的验收清单

逐条执行，输出与本表「期望」不符即判该条不通过。工作目录：仓库根。

| # | 命令 | 期望 |
| --- | --- | --- |
| V1 | `node bin/qmcp.mjs validate` | 退出码 0，输出 `OK：<N> 条配置全部通过校验`，N ≥ 13 |
| V2 | `node test/smoke.mjs` | 退出码 0；每行 `✓` 或 `-`（跳过需带原因）；无 `✗` |
| V3 | `node scripts/render-readme.mjs --check` | 退出码 0，输出含 `README 目录与 catalog 一致` |
| V4 | `node bin/qmcp.mjs list` | 按分类分组列出全部条目，含 `scrapeless`、`context7`；末尾有图例 |
| V5 | `node bin/qmcp.mjs show scrapeless` | 含 `x-api-token`、`https://api.scrapeless.com/mcp`、`SCRAPELESS_API_KEY（必填）`、配置片段 JSON |
| V6 | `node bin/qmcp.mjs add context7` | 仅打印 JSON 与官方命令，**不修改任何文件**；退出码 0 |
| V7 | `node bin/qmcp.mjs add context7 --write --scope project`（在临时空目录中执行） | 生成 `./.qoder/settings.json`，`mcpServers.context7.type === "http"`；再次执行被拒绝并提示 `--force` |
| V8 | `node bin/qmcp.mjs export --target cursor --ids context7` | 输出 `{"mcpServers":{"context7":{"url":...,"headers":...}}}`，**不含** `type` 字段 |
| V9 | `node bin/qmcp.mjs export --target claude --ids playwright` | 输出 stdio 形态（`command`/`args`），不含 `type` |
| V10 | `node bin/qmcp.mjs health --help` 或 `qmcp health`（无网络环境） | 命令存在；无网络时对每条给出 `fail`/`skipped` 并说明原因，**不崩溃、不抛栈** |
| V11 | `node bin/qmcp.mjs health --ids context7 --write --timeout 5000` | 生成/更新 `catalog/health.json`，含 `summary` 与 `entries.context7`；不改动 `servers.json` |
| V12 | `git diff --stat catalog/servers.json` | 执行过 health 后仍无改动（health 不回写 verified） |
| V13 | 检查 `package.json` | `dependencies` 为空或不存在；`bin.qmcp` 指向 `bin/qmcp.mjs` |
| V14 | `grep -r "\"type\": \"sse\"" catalog/` | 无结果或与 url 成对（sse 条目必须显式带 type，不得裸 url） |
| V15 | 人工 | `README.md` 有 30 秒上手、6 个坑、验证等级说明、体检区块；`CONTRIBUTING.md` 有字段表与验证等级给法 |

**判定口径**：V1–V14 有任何一条不符 → 不通过。V15 为主观项，至少需包含列出的四要素。

---

## 10. 预期管理（写给自己）

- 这个项目**技术难度 3 / 传播难度 7**。代码写得好只决定「东西能不能用」，决定不了「有没有人知道」。
- 目标是成为「Qoder 生态里大家第一个打开的 MCP 页面」，不是成为 superpowers-zh。
- 悲观 50–150 star 也接受：那 100 个人是真实用户，且目录模型可复用到 Grok Bot / Cursor。
