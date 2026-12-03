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
const TRANSPORT_LABEL = { http: '远程 HTTP', sse: '远程 SSE', stdio: '本地 stdio' };
const STATUS_LABEL = { ok: '✅ 通过', fail: '❌ 失败', skipped: '➖ 待登录' };
const STATUS_RANK = { ok: 0, skipped: 1, fail: 2 };
const REASON_LABEL = {
  'need credentials': '需填 API Key / Token',
  'need oauth login': '需 OAuth 登录',
};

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

function authLabel(entry) {
  if (entry.auth === 'oauth') return 'OAuth';
  if (entry.auth === 'apikey') return 'API Key';
  const required = (entry.env || []).some((e) => e.required);
  return required ? 'API Key' : '免认证';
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

const EMPTY_HEALTH = '尚未运行体检。CI 每周自动跑一次；本地可执行 `node bin/qmcp.mjs health --write`。\n';

function buildHealth(cat) {
  if (!existsSync(HEALTH)) return EMPTY_HEALTH;
  let h;
  try {
    h = JSON.parse(readFileSync(HEALTH, 'utf8'));
  } catch {
    return '`catalog/health.json` 解析失败，已跳过体检区块。\n';
  }
  const s = h.summary || {};
  if (!h.updatedAt || !s.total) return EMPTY_HEALTH;

  const at = (h.updatedAt || '').slice(0, 16).replace('T', ' ');
  const scopeLabel = h.scope === 'remote' ? '（远程条目）' : '（全部）';
  const entries = h.entries || {};
  const rows = [];
  for (const e of cat.servers) {
    const r = entries[e.id];
    if (r) rows.push({ e, r });
  }
  // 先按状态（通过 → 待登录 → 失败），同状态按响应时间从快到慢
  rows.sort(
    (a, b) =>
      (STATUS_RANK[a.r.status] ?? 9) - (STATUS_RANK[b.r.status] ?? 9) ||
      (a.r.ms ?? Number.MAX_SAFE_INTEGER) - (b.r.ms ?? Number.MAX_SAFE_INTEGER),
  );

  const lines = [
    `最近一次体检${scopeLabel}：**${at}** — ✅ 通过 ${s.ok ?? 0} · ❌ 失败 ${s.fail ?? 0} · ➖ 需登录/密钥跳过 ${
      s.skipped ?? 0
    }（探了 ${s.total ?? 0} 条）`,
    '',
    '| MCP 服务器 | 传输 | 状态 | 响应 | 认证 | 说明 |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const { e, r } of rows) {
    const ms = r.ms != null ? `${r.ms}ms` : '—';
    const detail =
      r.status === 'ok'
        ? r.tools && r.tools.length
          ? `${r.tools.length} 个工具`
          : r.note || '握手通过'
        : REASON_LABEL[r.reason] || r.reason || '';
    lines.push(
      `| **${esc(e.name)}**<br>\`${e.id}\` | ${
        e.transport === 'stdio' ? '本地' : '远程'
      } | ${STATUS_LABEL[r.status] || r.status} | ${ms} | ${authLabel(e)} | ${esc(String(detail).slice(0, 90))} |`,
    );
  }
  const notProbed = cat.servers.length - rows.length;
  if (notProbed) {
    lines.push(
      '',
      h.scope === 'remote'
        ? `其余 ${notProbed} 条是本地 stdio 服务器，不在本表的体检范围——它们在各自的机器上用 \`qmcp doctor <id>\` 单条验证。`
        : `其余 ${notProbed} 条本次未体检（本地服务器要本机有 npx / uv 才能测，或等 CI 周跑）。`,
    );
  }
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
