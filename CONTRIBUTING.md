# 贡献指南

最短路径：**改一个 JSON 文件，跑两条命令，提 PR。**

```bash
# 1. 在 catalog/servers.json 的 servers 数组里加一个对象
# 2. 自查
node bin/qmcp.mjs validate
node scripts/render-readme.mjs
node test/smoke.mjs
```

`validate` 过了、README 重新生成了、测试绿了，就可以提 PR。

## 条目模板

```json
{
  "id": "my-server",
  "name": "My Server",
  "vendor": "谁做的",
  "category": "dev",
  "summary": "一句话说清它能干什么，别写营销词。",
  "transport": "stdio",
  "command": "npx",
  "args": ["-y", "my-mcp-server", "--dir={{WORKDIR}}"],
  "env": [
    { "name": "WORKDIR", "required": true, "hint": "说明这个值填什么" }
  ],
  "tools": ["tool_a", "tool_b"],
  "risk": "medium",
  "docs": "https://github.com/xxx/my-mcp-server",
  "license": "MIT",
  "verified": "smoke",
  "checkedAt": "2026-12-03",
  "notes": "接入时最容易踩的坑写在这里。"
}
```

远程服务器把 `command`/`args` 换成：

```json
"transport": "http",
"url": "https://example.com/mcp",
"headers": { "Authorization": "Bearer {{MY_TOKEN}}" },
"env": [{ "name": "MY_TOKEN", "required": true, "hint": "..." }]
```

## 字段说明

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | ✅ | 小写 kebab-case，全局唯一，CLI 用它当命令参数 |
| `name` / `vendor` | ✅ / 建议 | 显示名 / 维护方 |
| `category` | ✅ | 必须是 `categories` 里声明过的 id，想加新类别就一起加 |
| `summary` | ✅ | 一句话。说「能干什么」，不写「革命性」 |
| `transport` | ✅ | `stdio` / `http` / `sse` |
| `auth` | 建议 | `none` / `apikey` / `oauth`。不写就按有无 `env`/`headers` 猜，猜错会误导用户 |
| `command` `args` | stdio 必填 | 缺省值不要写死绝对路径 |
| `url` `headers` | http/sse 必填 | `headers` 里放认证，**不要**把密钥写死在目录里 |
| `env` | 有占位符就必填 | 声明所有 `{{VAR}}`；`required: false` 的变量缺失时会自动丢掉整个参数 |
| `tools` | 建议 | 至少列几个真实工具名，方便用户判断要不要开 |
| `risk` | ✅ | `low` / `medium` / `high`。写文件、花钱、碰生产数据的，别标 low |
| `verified` | ✅ | `listed` / `smoke` / `qoder`，见下 |
| `checkedAt` | ✅ | 你最后一次确认的日期（`YYYY-MM-DD`） |
| `notes` | 建议 | 踩坑提示，比 `summary` 更值钱 |

## 验证等级怎么给

- `listed` ⚪：官方文档确认存在，你没条件实测。**这是默认值**，没人会怪你。
- `smoke` 🟡：跑通了 `node bin/qmcp.mjs doctor <id>`。PR 里贴输出。
- `qoder` 🟢：在 Qoder / QBot 里真实调用过工具。PR 里贴一段脱敏后的会话记录。

⚠️ 不要为了好看把 `listed` 直接改成 `qoder`。这个仓库唯一的资产就是「标记可信」。

## 收录标准（最重要的一条）

**唯一标准：装上它，agent 在下面六件事上能不能变得更准、更快。**

1. 写代码 / 改代码
2. 查文档、查真实用法
3. 操作仓库（Git、PR、Issue、CI）
4. 跑数据（数据库、缓存、文件）
5. 开浏览器（抓页面、跑流程、验证结果）
6. 部署与运维（服务器、云资源、日志）

不收：

- **业务 API 类**：地图、天气、股票、汇率、语音合成——这些是给你的**应用**调用的，不是给 agent 干活的工具。
- 纯营销性质的“AI 集合站”。
- 与已有条目重复（同服务同传输）。

边界情况：如果某个条目确实服务于上面六类之一（比如地图用于生成带地理编码的业务代码），
在 `notes` 里写清楚它服务哪一条，否则视为凑数。

## 我们收什么、不收什么

收：

- 官方或社区维护、文档齐全、许可证清楚的 MCP 服务器。
- 在云电脑 / 无 GUI 环境里也能跑的（或写清了怎么跑）。
- 有真实使用价值的，哪怕小众。

不收：

- 来路不明的二进制、要 root 才能装、安装脚本会自动改系统配置的。
- 纯 API 中转、明显割韭菜、或需要把账号密码交给第三方的。
- 只在某个私有内网能用的。

## 代码贡献

- 保持**零运行时依赖**（Node 内置模块 + `fetch`），不要把仓库变成 node_modules 垃圾场。
- `qmcp` 的任何命令都**不许**在没被用户明确要求时执行第三方服务器代码；
  `doctor` 是唯一会启动进程的地方，且只做一次握手就断开。
- 改逻辑就补测试：`test/smoke.mjs` 里加一例，别只改实现。
- 写配置只允许两个出口：`scopePath()` 定下的三个位置，且必须走 `mergeInto()`（带备份 + 拒绝坏 JSON）。
- `health` 只许写 `catalog/health.json`，**永远不许回写 `verified`**——那是人给的判断，机器只能给存活证据。

## 提交信息

`add: linear` / `fix: cli 对缺失变量报错` / `docs: 补 Qoder lazyLoad 说明`。不用讲究格式，说清干了什么就行。
