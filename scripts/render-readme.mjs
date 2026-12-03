#!/usr/bin/env node
/**
 * 从 catalog/servers.json（以及 catalog/health.json）生成 README 的目录表格与体检区块。
 *
 *   node scripts/render-readme.mjs           # 直接写回 README.md
 *   node scripts/render-readme.mjs --check   # 只校验是否最新（CI 用）
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const README = join(ROOT, 'README.md');
const CATALOG = process.env.QMCP_CATALOG || join(ROOT, 'catalog', 'servers.json');
const HEALTH = join(dirname(CATALOG), 'health.json');

const CAT_BEGIN = '<!-- BEGIN:CATALOG -->';
const CAT_END = '<!-- END:CATALOG -->';
const HEALTH_BEGIN = '<!-- BEGIN:HEALTH -->';
const HEALTH_END = '<!-- END:HEALTH -->';

const ICON = { qoder: '🟢', smoke: '🟡', listed: '⚪' };
const H_ICON = { ok: '✅', fail: '❌', skipped: '➖' };
const TRANSPORT_LABEL = { http: '远程 HTTP', sse: '远程 SSE', stdio: '本地 stdio' };

const esc = (s = '') => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function needs(entry) {
  const required = (entry.env || []).filter((e) => e.required).map((e) => `\`${e.name}\``);
  if (required.length) return required.join(' + ');
  if (entry.auth === 'none') return '—';
  if (entry.auth === 'oauth') return 'OAuth 登录';
  if (entry.transport === 'http' || entry.transport === 'sse') {
    return entry.headers && Object.keys(entry.headers).length ? 'API Key' : 'OAuth 登录';
  }
  return '—';
}

function buildCatalog(cat) {
  const lines = [];
  const cats = cat.categories || [];
  const order = new Map(cats.map((c, i) => [c.id, i]));
  const servers = [...cat.servers].sort(
    (a, b) =>
      (order.get(a.category) ?? 99) - (order.get(b.category) ?? 99) || a.id.localeCompare(b.id),
  );

  lines.push(
    `已收录 **${servers.length}** 条（目录更新于 ${cat.updatedAt}）。` +
      ` 🟢 实机验证 · 🟡 本地握手通过 · ⚪ 官方文档在列待实测`,
  );

  for (const c of cats) {
    const list = servers.filter((s) => s.category === c.id);
    if (!list.length) continue;
    lines.push('', `#### ${c.name}`, '');
    lines.push('| | MCP 服务器 | 传输 | 需要 | 一句话 |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const s of list) {
      const name = s.docs ? `[${esc(s.name)}](${s.docs})` : esc(s.name);
      lines.push(
        `| ${ICON[s.verified] || '·'} | **${name}**<br>\`${s.id}\` | ${
          TRANSPORT_LABEL[s.transport] || s.transport
        } | ${needs(s)} | ${esc(s.summary)} |`,
      );
    }
  }
  lines.push('');
  return lines.join('\n');
}

function buildHealth(cat) {
  if (!existsSync(HEALTH)) {
    return '尚未运行体检。CI 每周自动跑一次；本地可执行 `node bin/qmcp.mjs health --write`。\n';
  }
  let h;
  try {
    h = JSON.parse(readFileSync(HEALTH, 'utf8'));
  } catch {
    return '`catalog/health.json` 解析失败，已跳过体检区块。\n';
  }
  const s = h.summary || {};
  if (!h.updatedAt || !s.total) {
    return '尚未运行体检。CI 每周自动跑一次；本地可执行 `node bin/qmcp.mjs health --write`。\n';
  }
  const at = (h.updatedAt || '').slice(0, 16).replace('T', ' ');
  const lines = [
    `最近一次体检：**${at || '未知时间'}** — ✅ 通过 ${s.ok ?? 0} · ❌ 失败 ${s.fail ?? 0} · ➖ 需密钥跳过 ${
      s.skipped ?? 0
    }（共 ${s.total ?? 0}）`,
    '',
    '| 条目 | 结果 | 说明 |',
    '| --- | --- | --- |',
  ];
  const entries = h.entries || {};
  let unchecked = 0;
  for (const e of cat.servers) {
    const r = entries[e.id];
    if (!r) {
      unchecked++;
      continue;
    }
    const detail =
      r.status === 'ok'
        ? r.tools && r.tools.length
          ? `${r.tools.length} 个工具 · ${r.ms}ms`
          : `${r.note || '握手通过'} · ${r.ms}ms`
        : r.reason || '';
    lines.push(`| \`${e.id}\` | ${H_ICON[r.status] || '—'} ${r.status} | ${esc(String(detail).slice(0, 120))} |`);
  }
  if (unchecked) lines.push('', `其余 ${unchecked} 条本次未体检（需要本机装 npx / uv，或等 CI 周跑）。`);
  lines.push('');
  return lines.join('\n');
}

function replaceBlock(raw, begin, end, content, label) {
  const b = raw.indexOf(begin);
  const e = raw.indexOf(end);
  if (b < 0 || e < 0) throw new Error(`README.md 里找不到 ${begin} / ${end} 标记（${label}）`);
  return raw.slice(0, b) + `${begin}\n${content}${end}` + raw.slice(e + end.length);
}

const cat = JSON.parse(readFileSync(CATALOG, 'utf8'));
const raw = readFileSync(README, 'utf8');
let next = replaceBlock(raw, CAT_BEGIN, CAT_END, buildCatalog(cat), 'catalog');
next = replaceBlock(next, HEALTH_BEGIN, HEALTH_END, buildHealth(cat), 'health');

if (process.argv.includes('--check')) {
  if (next !== raw) {
    console.error('README.md 与 catalog 不同步，请运行 node scripts/render-readme.mjs 后提交');
    process.exit(1);
  }
  console.log(`OK：README 目录与 catalog 一致（${cat.servers.length} 条）`);
} else {
  writeFileSync(README, next, 'utf8');
  console.log(`已更新 README 目录（${cat.servers.length} 条）`);
}
