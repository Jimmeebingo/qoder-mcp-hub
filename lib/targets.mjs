/**
 * 目标端注册表：加一个客户端 = 加一行数据 + 一条测试，不用改导出逻辑。
 *
 * 字段说明：
 *   id             CLI 的 --target 取值
 *   name           显示名
 *   configPath     配置文件位置（以官方文档为准，会变）
 *   dropType       远程配置里不要 type 字段（靠 url 推断）
 *   dropCwd        不认 cwd 字段
 *   noSpaceCommand command 不能含空格（限制了含绝对路径的启动命令）
 *   placeholder    'keep' = 原样写值；'dollar' = 转成 ${VAR} 交给后台填
 *   docs           官方文档
 *   note           一句话提醒
 */
export const TARGETS_REGISTRY = [
  {
    id: 'qoder',
    name: 'Qoder / QBot',
    configPath: '~/.qoder/settings.json（或项目 .qoder/settings.json）',
    dropType: false,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://docs.qoder.com/cli/mcp-reference.md',
    note: '基准形态：远程必须写 type，支持 trust / includeTools',
  },
  {
    id: 'trae',
    name: 'TRAE / TRAE 宝',
    configPath: '项目 .trae/mcp.json（需开「项目级 MCP」）或 设置 → MCP',
    dropType: true,
    dropCwd: true,
    noSpaceCommand: true,
    placeholder: 'keep',
    docs: 'https://docs.trae.cn/ide_add-mcp-servers',
    note: 'command 不能含空格；变量只支持 ${workspaceFolder}',
  },
  {
    id: 'grok',
    name: 'Grok Bot',
    configPath: '团队插件 mcp.json / 自定义连接器',
    dropType: true,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'dollar',
    docs: 'https://docs.x.ai/grok-bot/teams-and-enterprises',
    note: '密钥写成 ${VAR}，由管理员在后台填',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    configPath: '~/.cursor/mcp.json（或项目 .cursor/mcp.json）',
    dropType: true,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://cursor.com/docs/context/mcp',
    note: '远程不写 type；这就是 Grok Bot 连接器目录的本体',
  },
  {
    id: 'claude',
    name: 'Claude Code',
    configPath: '项目 .mcp.json（或 ~/.claude.json 的 mcpServers）',
    dropType: false,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://docs.claude.com/en/docs/claude-code/mcp',
    note: '保留 type；支持 ${VAR} 展开',
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    configPath: '~/.gemini/settings.json 的 mcpServers',
    dropType: true,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md',
    note: '远程用 url，不写 type',
  },
  {
    id: 'cline',
    name: 'Cline / Roo Code',
    configPath: 'MCP Servers 面板（cline_mcp_settings.json）',
    dropType: true,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://docs.cline.bot/mcp/configuring-mcp-servers',
    note: '同样是 mcpServers 结构，面板里可粘贴 JSON',
  },
  {
    id: 'kiro',
    name: 'Kiro',
    configPath: '~/.kiro/settings/mcp.json',
    dropType: true,
    dropCwd: false,
    noSpaceCommand: false,
    placeholder: 'keep',
    docs: 'https://kiro.dev/docs/mcp/',
    note: 'AWS 出的 agentic IDE，配置形态接近 Cursor',
  },
];

export const TARGETS = TARGETS_REGISTRY.map((t) => t.id);

export function getTarget(id) {
  return TARGETS_REGISTRY.find((t) => t.id === id);
}
