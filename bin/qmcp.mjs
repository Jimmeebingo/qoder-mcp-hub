#!/usr/bin/env node
/**
 * qmcp — Qoder MCP Hub 的命令行入口。
 *   qmcp list | show <id> | add <id> | doctor <id> | validate
 *
 * 原则：默认 dry-run；写入前备份；解析失败就退出，绝不"尽力修补"。
 */
import {
  C,
  UsageError,
  buildConfig,
  findEntry,
  loadCatalog,
  mergeInto,
  qoderAddCommand,
  sampleVars,
  scopePath,
  validateCatalog,
  VERIFIED_ICON,
} from '../lib/core.mjs';
import { rpcHandshake } from '../lib/mcp.mjs';
import { TARGETS, exportAll } from '../lib/exporters.mjs';
import { TARGETS_REGISTRY } from '../lib/targets.mjs';
import { probeAll, summarize, writeHealth } from '../lib/health.mjs';
import { CATALOG_PATH } from '../lib/core.mjs';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

if (!process.stdout.isTTY || process.env.NO_COLOR) {
  for (const k of Object.keys(C)) C[k] = (s) => s;
}

const HELP = `qmcp — Qoder / QBot 的 MCP 目录工具

  qmcp list   [--category <c>] [--json]          列出目录
  qmcp show   <id> [--json]                      单条详情 + 配置片段
  qmcp add    <id> [--write] [--scope user|project|local]
                     [--name <别名>] [--set KEY=value]...
                     [--allow-placeholder] [--force]
                                                接入（默认只打印）
  qmcp doctor <id> [--timeout <ms>]              本地跑一次 MCP 握手
  qmcp health [--ids a,b] [--remote] [--timeout <ms>] [--write]
                                                全量体检，写 catalog/health.json（--remote 只测远程）
  qmcp export --target <qoder|cursor|claude|grok|trae|...> [--ids a,b] [--out <path>]
                                                导出目标端配置（默认打印）
  qmcp targets                                  列出支持的目标端与配置文件位置
  qmcp validate                                  校验 catalog/servers.json

示例：
  node bin/qmcp.mjs list
  node bin/qmcp.mjs add scrapeless --set SCRAPELESS_API_KEY=sk-xxx
  node bin/qmcp.mjs add scrapeless --set SCRAPELESS_API_KEY=sk-xxx --write --scope user
  node bin/qmcp.mjs doctor context7
  node bin/qmcp.mjs health --write
  node bin/qmcp.mjs export --target cursor --out .cursor/mcp.json
`;

function printList(cat, entries, json) {
  if (json) return console.log(JSON.stringify(entries, null, 2));
  const byCat = new Map();
  for (const e of entries) {
    if (!byCat.has(e.category)) byCat.set(e.category, []);
    byCat.get(e.category).push(e);
  }
  for (const [catId, list] of byCat) {
    const meta = (cat.categories || []).find((c) => c.id === catId);
    console.log(`\n${C.bold(meta ? meta.name : catId)}`);
    for (const e of list) {
      console.log(
        `  ${VERIFIED_ICON[e.verified] || '·'} ${C.cyan(e.id.padEnd(20))}${C.dim(`[${e.transport}]`)} ${e.summary}`,
      );
    }
  }
  console.log(C.dim(`\n共 ${entries.length} 条 · 🟢 实机验证 🟡 握手通过 ⚪ 文档在列`));
  console.log(C.dim('详情 qmcp show <id> · 接入 qmcp add <id> --write · 自测 qmcp doctor <id>'));
}

function printShow(entry, cat, json) {
  if (json) return console.log(JSON.stringify(entry, null, 2));
  const meta = (cat.categories || []).find((c) => c.id === entry.category);
  console.log(`${C.bold(entry.name)} ${C.dim(`(${entry.id})`)} ${VERIFIED_ICON[entry.verified] || ''}`);
  console.log(entry.summary);
  console.log(`  类别  ${meta ? meta.name : entry.category}`);
  console.log(`  厂商  ${entry.vendor || '-'}`);
  console.log(`  传输  ${entry.transport}`);
  console.log(`  风险  ${entry.risk}`);
  console.log(`  验证  ${entry.verified}（${entry.checkedAt}）`);
  if (entry.docs) console.log(`  文档  ${entry.docs}`);
  if (entry.env && entry.env.length) {
    console.log('  变量');
    for (const e of entry.env) {
      console.log(`    - ${e.name}${e.required ? '（必填）' : '（可选）'} ${e.hint || ''}`);
      if (e.url) console.log(`      ${C.dim(e.url)}`);
    }
  }
  if (entry.tools && entry.tools.length) console.log(`  工具  ${entry.tools.join(', ')}`);
  if (entry.notes) console.log(`  备注  ${entry.notes}`);
  const { cfg } = buildConfig(entry, sampleVars(entry));
  console.log(`\n${C.bold('配置片段')} ${C.dim('（贴进 settings.json 的 mcpServers 下）')}`);
  console.log(JSON.stringify({ [entry.id]: cfg }, null, 2));
}

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const out = { cmd, positional: [], flags: {}, sets: {} };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (['--write', '--json', '--force', '--allow-placeholder', '--help', '--remote'].includes(a)) {
      out.flags[a.slice(2)] = true;
    } else if (['--scope', '--name', '--category', '--timeout', '--ids', '--target', '--out'].includes(a)) {
      out.flags[a.slice(2)] = rest[++i];
    } else if (a === '--set' || a.startsWith('--set=')) {
      const kv = a === '--set' ? rest[++i] || '' : a.slice(6);
      const eq = kv.indexOf('=');
      if (eq < 0) throw new UsageError(`--set 需要 KEY=value，收到 "${kv}"`);
      out.sets[kv.slice(0, eq)] = kv.slice(eq + 1);
    } else if (a.startsWith('-')) {
      throw new UsageError(`未知参数 ${a}`);
    } else {
      out.positional.push(a);
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.cmd || ['help', '--help', '-h'].includes(args.cmd)) return console.log(HELP);

  const cat = loadCatalog();
  if (args.flags.help) return console.log(HELP);

  if (args.cmd === 'list') {
    let list = cat.servers;
    if (args.flags.category) list = list.filter((s) => s.category === args.flags.category);
    return printList(cat, list, args.flags.json);
  }

  if (args.cmd === 'targets') {
    console.log(C.dim(`共支持 ${TARGETS_REGISTRY.length} 个目标端：\n`));
    for (const t of TARGETS_REGISTRY) {
      console.log(`${C.cyan(t.id.padEnd(8))} ${C.bold(t.name)}`);
      console.log(`  ${C.dim('配置')} ${t.configPath}`);
      console.log(`  ${C.dim('注意')} ${t.note}`);
      console.log(`  ${C.dim('文档')} ${t.docs}`);
    }
    return;
  }

  if (args.cmd === 'validate') {
    const errors = validateCatalog(cat);
    if (!errors.length) return console.log(C.green(`OK：${cat.servers.length} 条配置全部通过校验`));
    console.error(C.red(`校验失败，${errors.length} 个问题：`));
    for (const e of errors) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  if (args.cmd === 'health') {
    const ids = args.flags.ids
      ? String(args.flags.ids).split(',').map((s) => s.trim()).filter(Boolean)
      : null;
    const timeout = Number(args.flags.timeout || 8000);
    const scope = ids
      ? `${ids.length} 条`
      : args.flags.remote
        ? '远程条目'
        : `全部 ${cat.servers.length} 条`;
    console.log(C.dim(`# 体检 ${scope}，单条超时 ${timeout}ms`));
    const results = await probeAll(cat, { ids, timeout, onlyRemote: !!args.flags.remote });
    for (const r of results) {
      const icon = r.status === 'ok' ? C.green('✓') : r.status === 'skipped' ? C.yellow('-') : C.red('✗');
      const extra =
        r.status === 'ok'
          ? r.tools && r.tools.length
            ? `${r.tools.length} 个工具 · ${r.ms}ms`
            : `${r.note || '握手通过'} · ${r.ms}ms`
          : r.reason || '';
      console.log(`  ${icon} ${r.id.padEnd(20)} ${extra}`);
    }
    const s = summarize(results);
    console.log(`\n体检：ok ${s.ok} · fail ${s.fail} · skipped ${s.skipped}（共 ${s.total}）`);
    if (args.flags.write) {
      const p = writeHealth(results, CATALOG_PATH, {
        scope: args.flags.remote ? 'remote' : 'all',
      });
      console.log(C.green(`✓ 已写 ${p}`));
    }
    if (s.fail > 0) process.exitCode = 1;
    return;
  }

  if (args.cmd === 'export') {
    const target = args.flags.target || 'qoder';
    if (!TARGETS.includes(target)) {
      throw new UsageError(`未知 --target "${target}"，可选：${TARGETS.join(' / ')}`);
    }
    const ids = args.flags.ids
      ? String(args.flags.ids).split(',').map((s) => s.trim()).filter(Boolean)
      : null;
    const { mcpServers, missing, warnings, count } = exportAll(cat, {
      target,
      ids,
      vars: { ...args.sets },
    });
    for (const w of warnings) console.error(C.yellow(`# ⚠ ${w.id}: ${w.msg}`));
    for (const m of missing) {
      console.error(C.yellow(`# ⚠ ${m.id} 缺 ${m.vars.join(', ')}，字段留空，请自行补`));
    }
    const json = JSON.stringify({ mcpServers }, null, 2) + '\n';
    if (args.flags.out) {
      const p = resolve(String(args.flags.out));
      try {
        // 排他创建，避免覆盖已有客户端配置（也拒绝已存在的符号链接）。
        writeFileSync(p, json, { encoding: 'utf8', flag: 'wx' });
      } catch (err) {
        if (err.code === 'EEXIST') {
          throw new UsageError(`导出路径已存在，拒绝覆盖：${p}。请导出到新文件后手动合并。`);
        }
        throw err;
      }
      console.log(C.green(`✓ 导出 ${count} 条 → ${p}（target=${target}）`));
    } else {
      process.stdout.write(json);
    }
    return;
  }

  const id = args.positional[0];
  if (!id) throw new UsageError(`需要 <id>，例如：qmcp ${args.cmd} context7`);
  const entry = findEntry(cat, id);
  if (!entry) throw new UsageError(`目录里没有 "${id}"。用 qmcp list 看看有哪些。`);

  if (args.cmd === 'show') return printShow(entry, cat, args.flags.json);

  if (args.cmd === 'add') {
    const vars = { ...args.sets };
    for (const e of entry.env || []) {
      if (vars[e.name] === undefined && process.env[e.name]) vars[e.name] = process.env[e.name];
    }
    const { cfg, missingRequired } = buildConfig(entry, vars);
    const name = args.flags.name || entry.id;

    if (missingRequired.length && args.flags.write && !args.flags['allow-placeholder']) {
      console.error(C.red(`缺少必填变量：${missingRequired.join(', ')}`));
      console.error(C.dim(`补上：qmcp add ${id} --set ${missingRequired[0]}=<值> --write`));
      process.exitCode = 2;
      return;
    }

    console.log(C.bold(`# ${entry.name} → mcpServers["${name}"]`));
    if (missingRequired.length) {
      console.log(C.yellow(`# ⚠ 空值占位：${missingRequired.join(', ')}（替换后再用）`));
    }
    console.log(JSON.stringify({ mcpServers: { [name]: cfg } }, null, 2));
    console.log(C.dim(`\n# 等价官方命令：\n${qoderAddCommand(name, entry, cfg)}`));

    if (!args.flags.write) {
      console.log(
        C.dim(
          `\n# 以上只打印。确认后加 --write 写入：\n#   qmcp add ${id} --write --scope ${args.flags.scope || 'user'}`,
        ),
      );
      return;
    }

    const scope = args.flags.scope || 'user';
    const target = scopePath(scope);
    const { backup } = mergeInto(target, name, cfg, { force: !!args.flags.force });
    console.log(C.green(`\n✓ 已写入 ${target}（scope=${scope}）`));
    if (backup) console.log(C.dim(`  备份 ${backup}`));
    console.log(C.dim('  在 Qoder 会话里执行 /mcp reload 生效'));
    return;
  }

  if (args.cmd === 'doctor') {
    const timeout = Number(args.flags.timeout || 30000);
    const { cfg } = buildConfig(entry, sampleVars(entry));
    console.log(C.dim(`# 对 ${entry.id} 做一次 MCP 握手（最多 ${timeout}ms）…`));
    const r =
      entry.transport === 'stdio'
        ? await rpcHandshake(timeout, { command: cfg.command, args: cfg.args, env: cfg.env })
        : await rpcHandshake(timeout, { url: cfg.url, headers: cfg.headers });

    if (!r.ok) {
      console.log(C.red(`✗ 失败：${r.error}`));
      process.exitCode = 1;
      return;
    }
    console.log(C.green(`✓ 握手成功  ${r.note || ''}`));
    if (r.tools) console.log(`  工具 ${r.tools.length} 个：${r.tools.slice(0, 40).join(', ')}`);
    console.log(C.dim('  → 本地通了说明服务器没问题；再加进 Qoder 跑一次真实调用才算 🟢'));
    return;
  }

  throw new UsageError(`未知命令 ${args.cmd}\n\n${HELP}`);
}

main().catch((err) => {
  console.error(C.red(err instanceof UsageError ? err.message : `错误：${err.message}`));
  process.exitCode = err instanceof UsageError ? 2 : 1;
});
