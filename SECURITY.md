# 安全说明

## 这个仓库的定位

`qoder-mcp-hub` 是一个**配置分发层**，不是运行时。它做三件事：读一份 JSON 目录、拼出 Qoder 的 `mcpServers` 片段、必要时合并进 `settings.json`。

**收录 ≠ 背书。** 目录里的第三方 MCP 服务器由各自的作者维护，我们只在 `verified` 字段里标一句「验到什么程度」。

## 脚本的安全边界

| 行为 | 我们的做法 |
| --- | --- |
| 装依赖 | 零运行时依赖，不跑 `npm install` |
| 联网 | `qmcp` 本身不联网；只有 `doctor` 会连你指定的那个 URL |
| 执行第三方代码 | 只有 `doctor` 会启动服务器，且只做 `initialize` + `tools/list` 就断开 |
| 写配置 | 默认 dry-run；`--write` 才落盘；写入前解析校验，解析失败直接退出 |
| 覆盖已有配置 | 同名服务器默认拒绝，要 `--force` |
| 备份 | 每次写入前生成 `settings.json.bak-<时间戳>` |
| 改系统 | 不写注册表、不装服务、不动 PATH |

`mergeInto()` 只写 `scopePath()` 定义的三处：`~/.qoder/settings.json`、`<cwd>/.qoder/settings.json`、`<cwd>/.qoder/settings.local.json`。

## 已知风险（请自己评估）

1. **密钥落在明文文件里。** Qoder 目前把 `headers` / `env` 存在 `settings.json` 里，不加密。
   别把带密钥的 `settings.json` 提交到公开仓库；共享配置前先脱敏。
2. **MCP 服务器的权限等于你的权限。** 尤其 `filesystem`（能删你文件）、`github`（PAT 能改你仓库）、
   任何标 `high` 的条目。接入前看一遍 `tools` 列表，别一把梭 `trust: true`。
3. **供应链。** `npx -y xxx@latest` 每次拉最新版，等于永远自动跟进别人的发布。
   在意的话把版本钉死（`@1.2.3`），或自己 fork 一份。
4. **一个不响应握手的服务器能把整轮 Agent 拖住。** 所以有 `doctor`：先握手，再加进配置。
5. **数据外泄。** 远程 MCP 会看到你让它处理的内容。处理私有代码/用户数据前，确认对方的数据条款。

## 报告漏洞

本仓库的脚本（`bin/`、`lib/`、`scripts/`）有问题：直接开 issue，或（如果涉及可被利用的写入/执行路径）私下联系维护者。

第三方 MCP 服务器有问题：报给它的作者，别报到这个仓库来——我们只负责把它的文档链接放对位置。

如果你发现某个条目**名不副实**（比如标了 `smoke` 但其实跑不起来、URL 指向钓鱼站、文档被换成了别的东西），
请直接开 issue 要求降级或删除。这类问题我们会优先处理。
