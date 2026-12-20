# Qoder MCP Hub

> 面向 Qoder CLI 的 MCP 配置目录：查配置、安装前试连，也能把同一个服务导出给其他客户端。

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-blue.svg)](package.json)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

Qoder 已有[官方插件市场](https://docs.qoder.com/extensions/plugins#plugin-marketplace)。只在 Qoder 里用、且市场里已有所需插件时，直接从市场安装更方便。
当你要接入市场外的 MCP，或要在 Qoder CLI 和 Cursor 等客户端之间复用同一个服务时，可以用 `qmcp`：

- 🔎 **查配置**：查看服务的传输方式、认证要求和配置片段。
- ⚡ **预览再写入**：`qmcp add <id>` 默认只打印，显式加 `--write` 才写入 Qoder CLI 配置，并在修改现有文件前备份。
- 🩺 **安装前试连**：`qmcp doctor <id>` 从本机尝试握手，并在服务返回时显示工具列表。这不等于 Qoder 已经成功调用该工具。
- 🧪 **远程体检**：仓库每周自动检查无需登录的远程条目，结果见下方；需密钥或登录的条目会跳过。
- 📦 **多端导出**：`qmcp targets` 列出所支持的配置格式，同一条目无需为不同客户端重新手写。

本工具输出的是客户端配置，不是 QBot 云端安装器。QBot 的「应用连接」以[官方支持的连接器](https://docs.qoder.com/zh/qoder/qbot-cloud-computer)为准。

## 30 秒上手

```bash
npx qoder-mcp-hub list
npx qoder-mcp-hub show scrapeless
npx qoder-mcp-hub doctor scrapeless
npx qoder-mcp-hub add  scrapeless --set SCRAPELESS_API_KEY=sk-xxxx
npx qoder-mcp-hub add  scrapeless --set SCRAPELESS_API_KEY=sk-xxxx --write
```

不想用 npx：git clone 本仓库后把 npx qoder-mcp-hub 换成 node bin/qmcp.mjs，效果相同。

写入后在 Qoder 会话里执行 `/mcp reload`（或重启 CLI）。

### 示例：把同一个文档检索 MCP 配给 Qoder 和 Cursor

以目录中的 Cloudflare Docs（`cloudflare-docs`，无需密钥）为例：

```bash
npx qoder-mcp-hub doctor cloudflare-docs
npx qoder-mcp-hub export --target qoder --ids cloudflare-docs
npx qoder-mcp-hub export --target cursor --ids cloudflare-docs
```

两条导出命令只打印 JSON，不写文件。分别把输出中的 `mcpServers.cloudflare-docs` 条目合并到 Qoder 的
`~/.qoder/settings.json` 和 Cursor 项目的 `.cursor/mcp.json`；保留文件里已有的其他设置，不要整份覆盖。
Qoder 写入后可用 `/mcp reload` 重新加载。要确认接入成功，请分别在客户端里明确让它使用这个 MCP
查询 Cloudflare Workers 文档，并查看实际工具调用记录；仅凭模型答出了问题不能算通过。

## 为什么不是又一个 awesome-mcp

现成的 MCP 列表一大抄，基本按 Claude Desktop 的格式写：`command` / `args` / `url`。
但 Qoder 的配置还多了 `type`（不写就默认 stdio）、`trust`、`includeTools` / `excludeTools`、
用户级 / 项目级 / 本地级三层作用域、项目级审批、默认开启的工具懒加载。
直接把 Claude Desktop 的片段抄进 Qoder，最常见的结局是**服务器注册成功、工具调用全失败**。

所以这个仓库有两条自我约束：

1. **只收 Qoder 形态的条目**，并且每条都标了验证状态（见下表图例）。
2. **目录是机器可读的**（`catalog/servers.json`）：CI 校验字段、README 表格自动生成、CLI 直接消费。
   加一条服务器 = 加一个 JSON 对象 + 开 PR，不需要改文档。

## 目录

<!-- BEGIN:CATALOG -->
已收录 **38** 条（目录更新于 2026-12-04）。 🟢 实机验证 · 🟡 本地握手通过 · ⚪ 官方文档在列待实测

#### 文档与检索

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Brave Search](https://github.com/modelcontextprotocol/servers/tree/main/src/brave-search)**<br>`brave-search` | 本地 stdio | `BRAVE_API_KEY` | 把网页搜索和本地搜索交给模型，不依赖模型自己的知识截止时间。 |
| ⚪ | **[Context7](https://github.com/upstash/context7)**<br>`context7` | 远程 HTTP | — | 把任意库/框架的最新版本文档按需注入上下文，压掉过时 API 幻觉。 |
| 🟡 | **[DeepWiki](https://docs.devin.ai/work-with-devin/deepwiki-mcp)**<br>`deepwiki` | 远程 HTTP | — | 就任意公开 GitHub 仓库的架构、模块、用法直接问答，不用先 clone 再逐个读文件。 |
| ⚪ | **[Exa](https://github.com/exa-labs/exa-mcp-server)**<br>`exa` | 本地 stdio | `EXA_API_KEY` | 语义搜索 + 代码上下文检索，适合找「和这段代码相似的真实实现」。 |
| ⚪ | **[Fetch](https://github.com/modelcontextprotocol/servers/tree/main/src/fetch)**<br>`fetch` | 本地 stdio | — | 把一个 URL 抓成 Markdown 交给模型，读文档/长文最省 token 的一招。 |
| 🟡 | **[grep.app](https://grep.app)**<br>`grep-app` | 远程 HTTP | — | 在百万级开源仓库里搜真实代码用法，比自己猜 API 形状靠谱得多。 |
| ⚪ | **[Tavily](https://github.com/tavily-ai/tavily-mcp)**<br>`tavily` | 本地 stdio | `TAVILY_API_KEY` | 为 Agent 设计的搜索与网页抽取，一次调用直接给结构化结果，省掉二次抓取。 |

#### 浏览器与抓取

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Browserbase](https://github.com/browserbase/mcp-server-browserbase)**<br>`browserbase` | 本地 stdio | `BROWSERBASE_API_KEY` + `BROWSERBASE_PROJECT_ID` | 云端无头浏览器：不开本地 GUI、不装 Chrome 依赖，云电脑上也能跑真实浏览器自动化。 |
| ⚪ | **[Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)**<br>`chrome-devtools` | 本地 stdio | — | 接上本地 Chrome：看控制台报错、抓网络请求、跑 Lighthouse 性能审计。 |
| ⚪ | **[Firecrawl](https://github.com/mendableai/firecrawl-mcp-server)**<br>`firecrawl` | 本地 stdio | `FIRECRAWL_API_KEY` | 整站抓取 + 结构化抽取，把文档站或竞品页面变成干净的 Markdown 喂给模型。 |
| ⚪ | **[Playwright MCP](https://github.com/microsoft/playwright-mcp)**<br>`playwright` | 本地 stdio | — | 用无障碍树驱动真实浏览器：导航、点击、填表、截图，适合让 Agent 跑完整网页流程。 |
| ⚪ | **[Scrapeless](https://docs.scrapeless.com/en/scraping-browser/integrations/browser-mcp/)**<br>`scrapeless` | 远程 HTTP | `SCRAPELESS_API_KEY` | 云端浏览器 + 抓取：页面转 Markdown / HTML / 截图、16 个 browser_* 操作、后台爬虫、Google 搜索与趋势。 |

#### 推理与规划

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Sequential Thinking](https://github.com/modelcontextprotocol/servers/tree/main/src/sequentialthinking)**<br>`sequential-thinking` | 本地 stdio | — | 强制模型把推理拆成有编号的步骤，可中途改方向、分支、回退。复杂重构/多人协作时兜底。 |

#### 文件与记忆

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Filesystem](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)**<br>`filesystem` | 本地 stdio | `ROOT` | 把指定目录读写暴露给模型，带路径越界防护，适合让 QBot 管一个沙箱工作区。 |
| ⚪ | **[Memory](https://github.com/modelcontextprotocol/servers/tree/main/src/memory)**<br>`memory` | 本地 stdio | — | 基于知识图谱的长期记忆：实体、关系、观察可跨会话累积，适合常驻的 QBot。 |

#### 开发与仓库

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Everything（自检用）](https://github.com/modelcontextprotocol/servers/tree/main/src/everything)**<br>`everything` | 本地 stdio | — | 官方测试服务器：接完新客户端不知道是客户端坏了还是服务器坏了，先用它验一遍。 |
| ⚪ | **[Git](https://github.com/modelcontextprotocol/servers/tree/main/src/git)**<br>`git` | 本地 stdio | — | status / diff / log / commit / branch 这些高频 git 动作，省掉模型反复拼命令。 |
| ⚪ | **[GitHub MCP](https://github.com/github/github-mcp-server)**<br>`github` | 远程 HTTP | `GITHUB_PAT` | 仓库、Issue、PR、Actions 一套打通，做 PR 审查或让子 Agent 自己提 PR 时必备。 |
| ⚪ | **[GitLab MCP](https://docs.gitlab.com/user/model_context_protocol/mcp_server/)**<br>`gitlab` | 远程 HTTP | OAuth 登录 | 读取 GitLab 文件、MR 和 CI 状态，将代码审查与仓库工作衔接起来。 |
| ⚪ | **[mcp-remote](https://github.com/cloudflare/mcp-server-cloudflare/tree/main/packages/mcp-remote)**<br>`mcp-remote` | 本地 stdio | `MCP_URL` | 把远程 HTTP/SSE 服务器桥接成本地 stdio —— 给只会说 stdio 的客户端用。 |
| ⚪ | **[Supabase](https://supabase.com/docs/guides/getting-started/mcp)**<br>`supabase` | 远程 HTTP | OAuth 登录 | 读表结构、查数据、跑迁移，后端 schema 问题不用来回切窗口。 |

#### 项目与协作

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Atlassian MCP](https://atlassian.github.io/atlassian-mcp-server/)**<br>`atlassian` | 远程 HTTP | OAuth 登录 | 读取 Jira 需求和 Confluence 技术文档，关联 Bitbucket 仓库工作流。 |
| ⚪ | **[Linear](https://linear.app/docs/mcp)**<br>`linear` | 远程 HTTP | OAuth 登录 | 把 issue、项目、周期读进上下文，让 Agent 按真实任务队列干活而不是你口述。 |
| ⚪ | **[Notion](https://developers.notion.com/docs/mcp)**<br>`notion` | 远程 HTTP | OAuth 登录 | 读写 Notion 页面与数据库，把团队 wiki 变成 Agent 的可查资料库。 |
| ⚪ | **[Slack](https://github.com/modelcontextprotocol/servers/tree/main/src/slack)**<br>`slack` | 本地 stdio | `SLACK_BOT_TOKEN` + `SLACK_TEAM_ID` | 读频道、发消息、回线程，把团队沟通记录变成 Agent 的上下文来源。 |

#### 运维与可观测

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[CircleCI MCP](https://circleci.com/docs/guides/toolkit/circleci-mcp-overview/)**<br>`circleci` | 远程 HTTP | OAuth 登录 | 查看 CircleCI 运行、失败测试和 job 日志，辅助修复 CI 并重跑工作流。 |
| 🟡 | **[Cloudflare Docs](https://developers.cloudflare.com/agents/model-context-protocol/)**<br>`cloudflare-docs` | 远程 HTTP | — | 直接检索引擎最新的 Workers / Pages / R2 / D1 文档，避免拿旧版 API 写代码。 |
| ⚪ | **[Kubernetes MCP](https://github.com/containers/kubernetes-mcp-server)**<br>`kubernetes` | 本地 stdio | `KUBECONFIG` | 列 Pod、读取日志与查看集群资源，辅助排查 Kubernetes 和 OpenShift 工作负载。 |
| ⚪ | **[Sentry](https://docs.sentry.io/product/sentry-mcp/)**<br>`sentry` | 远程 HTTP | OAuth 登录 | 把线上报错的堆栈、影响面、关联 Issue 拉进上下文，修 bug 从「猜」变成「看」。 |
| ⚪ | **[SSH Manager](https://github.com/bvisible/mcp-ssh-manager)**<br>`ssh` | 本地 stdio | `SSH_CONFIG_PATH` | 经 SSH 检查服务器、执行命令与传输文件，辅助部署和故障排查。 |

#### 数据与存储

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[ClickHouse MCP](https://github.com/ClickHouse/mcp-clickhouse)**<br>`clickhouse` | 本地 stdio | `CLICKHOUSE_HOST` + `CLICKHOUSE_USER` + `CLICKHOUSE_PASSWORD` | 列出 ClickHouse 数据库和表、执行分析查询，辅助验证 SQL 与定位数据问题。 |
| ⚪ | **[MongoDB MCP](https://github.com/mongodb-js/mongodb-mcp-server)**<br>`mongodb` | 本地 stdio | `MDB_MCP_CONNECTION_STRING` | 查询 MongoDB 集合、聚合数据与查看索引，辅助排查 schema 和查询性能。 |
| ⚪ | **[PostgreSQL](https://github.com/modelcontextprotocol/servers/tree/main/src/postgres)**<br>`postgres` | 本地 stdio | `DATABASE_URL` | 只读查询 Postgres：表结构、执行 SQL、看执行计划，排查数据问题最直接的一条路。 |
| ⚪ | **[Redis（归档参考实现）](https://github.com/modelcontextprotocol/servers-archived/tree/main/src/redis)**<br>`redis` | 本地 stdio | `REDIS_URL` | 读取和写入 Redis 键值、按模式列键，辅助缓存数据排查。 |
| ⚪ | **[SQLite](https://github.com/modelcontextprotocol/servers/tree/main/src/sqlite)**<br>`sqlite` | 本地 stdio | `DB_PATH` | 在本地 sqlite 文件上读写查询，适合让 Agent 自己维护一个小型数据集。 |

#### 设计与前端

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Figma](https://help.figma.com/hc/en-us/articles/32132100833559)**<br>`figma` | 远程 HTTP | OAuth 登录 | 读设计稿的图层、变量和代码片段，让实现和设计稿对齐而不是靠截图猜。 |
| ⚪ | **[21st.dev Magic](https://github.com/21st-dev/magic-mcp)**<br>`magic` | 本地 stdio | `API_KEY` | 按描述直接生成可用的 React/Tailwind 组件与落地页片段，省掉从零写 UI。 |

#### 商业与支付

| | MCP 服务器 | 传输 | 需要 | 一句话 |
| --- | --- | --- | --- | --- |
| ⚪ | **[Stripe](https://docs.stripe.com/mcp)**<br>`stripe` | 远程 HTTP | OAuth 登录 | 查余额、客户、订单、退款，把账务查询变成对话而不是翻后台。 |
<!-- END:CATALOG -->

### 已验证的远程 MCP（自动体检）

这张表只列**真正被探过**的条目。✅ = 本机对端点发过一次 MCP `initialize` 并成功应答；
➖ = 需要 OAuth / 密钥才能测，**不算失败**（没人拿别人的账号去测）。

生成方式：`node bin/qmcp.mjs health --write`（CI 每周一自动跑并把结果提交回来）。
它只记录**探活结果**，不会改动人工判定的验证等级——机器说"活着"和"值得用"是两回事。

<!-- BEGIN:HEALTH -->
最近一次体检（远程条目）：**2026-12-14 17:10** — ✅ 通过 4 · ❌ 失败 0 · ➖ 需登录/密钥跳过 11（探了 15 条）

| MCP 服务器 | 传输 | 状态 | 响应 | 认证 | 说明 |
| --- | --- | --- | --- | --- | --- |
| **Cloudflare Docs**<br>`cloudflare-docs` | 远程 | ✅ 通过 | 97ms | 免认证 | HTTP 200 · 223 bytes |
| **Context7**<br>`context7` | 远程 | ✅ 通过 | 206ms | 免认证 | HTTP 200 · 2511 bytes |
| **grep.app**<br>`grep-app` | 远程 | ✅ 通过 | 225ms | 免认证 | HTTP 200 · 209 bytes |
| **DeepWiki**<br>`deepwiki` | 远程 | ✅ 通过 | 419ms | 免认证 | HTTP 200 · 4083 bytes |
| **Scrapeless**<br>`scrapeless` | 远程 | ➖ 待登录 | — | API Key | 需填 API Key / Token |
| **GitHub MCP**<br>`github` | 远程 | ➖ 待登录 | — | API Key | 需填 API Key / Token |
| **Linear**<br>`linear` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Notion**<br>`notion` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Sentry**<br>`sentry` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Figma**<br>`figma` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Stripe**<br>`stripe` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Supabase**<br>`supabase` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **Atlassian MCP**<br>`atlassian` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **GitLab MCP**<br>`gitlab` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |
| **CircleCI MCP**<br>`circleci` | 远程 | ➖ 待登录 | — | OAuth | 需 OAuth 登录 |

其余 23 条是本地 stdio 服务器，不在本表的体检范围——它们在各自的机器上用 `qmcp doctor <id>` 单条验证。
<!-- END:HEALTH -->


### 验证状态怎么来的

| 标记 | 含义 | 怎么拿到 |
| --- | --- | --- |
| 🟢 `qoder` | 在 Qoder / QBot 里真实调用工具成功 | 附一段会话记录或 issue 链接 |
| 🟡 `smoke` | 本机 `qmcp doctor <id>` 握手通过，列出了工具名 | 跑一次 doctor，把输出贴进 PR |
| ⚪ `listed` | 官方文档确认存在，README 说得通，但本机没实测 | 目前多数条目在这一档 |

我们宁可标 ⚪，也不假装验过。**任何一条你能跑通 doctor / 真机调用，欢迎 PR 把它提成 🟡 / 🟢。**

## 多端：一份目录，八个客户端

`qmcp export --target <id>` 把同一条目翻译成对应客户端的配置形态，`qmcp targets` 列全部目标端。
目录只有一份，各端按自己的配置格式导出。新增导出目标可从
[`lib/targets.mjs`](lib/targets.mjs) 的目标端定义入手。

| 目标端 | `--target` | 配置文件 | 与 Qoder 的差异 |
| --- | --- | --- | --- |
| Qoder CLI | `qoder` | `~/.qoder/settings.json`（或项目 `.qoder/`） | 基准形态：**远程必须写 `type`** |
| TRAE / TRAE 宝 | `trae` | 项目 `.trae/mcp.json`（需开「项目级 MCP」）/ 设置 → MCP | 无 `type`、无 `cwd`；**`command` 不能含空格**；变量仅 `${workspaceFolder}` |
| Grok Bot | `grok` | 团队插件 `mcp.json` | 密钥写成 `${VAR}` 占位，管理员后台填 |
| Cursor | `cursor` | `~/.cursor/mcp.json`（或项目 `.cursor/`） | 无 `type` |
| Claude Code | `claude` | `.mcp.json`（或 `~/.claude.json`） | 同 Qoder |
| Gemini CLI | `gemini` | `~/.gemini/settings.json` | 无 `type` |
| Cline / Roo Code | `cline` | MCP Servers 面板 | 无 `type` |
| Kiro | `kiro` | `~/.kiro/settings/mcp.json` | 无 `type` |

「command 不能含空格」是 TRAE 官方文档写死的限制，所以 `qmcp export --target trae` 会**主动告警**，
不会静默给你一份跑不起来的配置。配置文件路径以各家官方文档为准（都会变），`qmcp targets` 会带文档链接。

## 在 Qoder 里配 MCP，你需要知道这几件事

摘自 [Qoder CLI 官方文档](https://docs.qoder.com/cli/mcp-reference.md)，加上踩坑后的注解：

| 你可能踩的坑 | 真相 |
| --- | --- |
| 远程服务器加进去报"找不到命令" | **不写 `type` 就是 stdio**。远程要写 `"type": "http"`（或 `"sse"`）+ `url` |
| 认证头放哪 | 远程放 `headers`，本地 stdio 放 `env`。两者不通用 |
| 项目级配置不生效 | `<project>/.qoder/settings.json` 默认要审批；用 `mcp.enabledProjectMcpServers` 按名字放行 |
| 接上了但首轮看不到工具 | `mcp.lazyLoad` 默认 `true`，工具按需加载，正常 |
| 同名服务器谁是老大 | 用户级 → 项目 `settings.json` → `.mcp.json` → 本地级 → CLI 参数，后者覆盖前者 |
| 想让某些工具免确认 | `alwaysAllow: ["tool_a"]` 或 `trust: true`。**这是把刀，别对全量工具开** |
| 想收窄权限 | 用 `includeTools` / `excludeTools` 白名单，而不是相信模型只用该用的工具 |

非交互管理（`qmcp add --write` 之外的另一条路，改配置更安全）：

```bash
qoder mcp add my-server -- node ./server.js
qoder mcp list
qoder mcp remove my-server
```

## 实战踩坑清单

1. **`401 Unauthorized` 但密钥没错** —— 头名错了。Scrapeless 只认 `x-api-token`，发 `Authorization: Bearer` 会直接 401。
2. **注册成功、工具调用失败** —— 先怀疑 URL 少了路径（`/mcp`、`/sse`），再怀疑工具名前缀。
3. **云电脑上没有 GUI** —— `playwright` / `chrome-devtools` 必须带 `--headless`，并且先装好浏览器依赖。
4. **一个 MCP 不回应握手，能把整轮拖死** —— 所以有 `qmcp doctor`。先握手，再加进配置。
5. **别把 `$HOME` 交给 `filesystem`** —— 只给最小工作目录。写权限是真实权限，不是提示词。
6. **密钥会明文进 `settings.json`** —— 这是 Qoder 的现状。共享配置前先脱敏，别把 `settings.json` 提进公开仓库。

## 从 Grok Bot 的插件搬过来，几成能活

| Grok Bot 插件类型 | 迁到 Qoder 的难度 | 判断 |
| --- | --- | --- |
| 纯远程 HTTPS MCP（Scrapeless、Composio 这类） | 几乎为零 | 填 URL + 认证头即可，本仓库做的就是这件事 |
| 本地 stdio MCP（bridge、保活类） | 轻量适配 | 要确认环境变量、工作目录、沙箱权限，可能要写包装脚本 |
| 深度耦合 Grok Bot 运行时的（会话生命周期、额度、审批策略） | 很高 | 重写成本 ≈ 从头做，不建议硬搬 |

一句话：**共享 MCP 底座的部分能搬，绑死运行时的那部分别搬。** 这个仓库只收前者。

## 安全边界

- `show` 和不带 `--write` 的 `add` 只预览配置。`doctor` 会主动连接远程服务；检查 stdio 条目时会启动本地配置中的服务器命令。请先核对来源和命令，只检查你信任的条目。
- `add` 默认 dry-run；`--write` 前会解析现有 `settings.json`，解析失败就退出，绝不做"尽力修补"，并留下 `.bak-时间戳`。
- 目录里的条目来自第三方，**收录 ≠ 背书**。接入前请自己看对方的文档和权限范围。
- 详见 [SECURITY.md](SECURITY.md)。

## 贡献

最短路径：在 `catalog/servers.json` 里加一个对象 → `npm run check` 通过 → 提 PR。
条目格式和自查清单见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 路线图

- [x] v0.1 目录 + `qmcp`（list / show / add / doctor / validate）+ CI
- [x] v0.2 自动体检（`health` + 周更 CI）+ 多端导出（`export`）
- [ ] v0.3 条目扩到 50+，把能跑的都跑成 🟡，发 npm 包（`npx qoder-mcp-hub`）
- [ ] v0.4 `--from-clipboard`：从别人的 README / 论坛帖子一键导入
- [ ] 长期：把「MCP 发现与配置」做成 Qoder 生态里那个大家都先打开的地方

完整的产品定义、技术路径与验收标准见 [PLAN.md](PLAN.md)。

## License

代码 MIT；`catalog/` 下的目录数据 CC0-1.0（随便用，不用署名）。
第三方服务器各自的许可证见条目里的 `license` 字段。
