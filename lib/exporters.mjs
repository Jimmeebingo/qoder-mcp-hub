/**
 * 多端导出：把统一目录条目翻译成目标端的 mcpServers 片段。
 * 纯函数，不做 IO。
 */
import { buildConfig } from './core.mjs';

export const TARGETS = ['qoder', 'cursor', 'claude', 'grok', 'trae'];

const DOLLAR = /\{\{\s*([A-Z0-9_]+)\s*\}\}/g;

function toDollarPlaceholders(map) {
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    out[k] = typeof v === 'string' ? v.replace(DOLLAR, (_, name) => `\${${name}}`) : v;
  }
  return out;
}

function placeholderVars(entry) {
  const v = {};
  for (const e of entry.env || []) v[e.name] = `{{${e.name}}}`;
  return v;
}

/**
 * @param {object} entry  目录条目
 * @param {Record<string,string>} vars
 * @param {'qoder'|'cursor'|'claude'|'grok'} target
 */
export function exportEntry(entry, vars = {}, target = 'qoder') {
  if (!TARGETS.includes(target)) {
    throw new Error(`未知目标端 "${target}"，可选：${TARGETS.join(' / ')}`);
  }
  // Grok Bot 的团队插件由管理员在后台填变量，配置里必须留占位符而不是明文
  const effective = target === 'grok' ? { ...vars, ...placeholderVars(entry) } : vars;
  const { cfg, missingRequired } = buildConfig(entry, effective);
  const out = { ...cfg };
  const warnings = [];

  // Cursor / Grok Bot / TRAE 的远程配置不认 type 字段，靠 url 推断
  if (['cursor', 'grok', 'trae'].includes(target)) delete out.type;

  // TRAE 只认 command / args / env / url / headers，没有 cwd
  if (target === 'trae') {
    delete out.cwd;
    if (typeof out.command === 'string' && /\s/.test(out.command)) {
      warnings.push(
        `TRAE 的 command 不能包含空格，当前是 "${out.command}"，请换成不含空格的命令或做软链`,
      );
    }
  }

  // Grok Bot 团队插件用 ${VAR} 占位，由管理员在后台填
  if (target === 'grok') {
    if (out.headers) out.headers = toDollarPlaceholders(out.headers);
    if (out.env) out.env = toDollarPlaceholders(out.env);
  }

  return { cfg: out, missingRequired, warnings };
}

/**
 * @param {object} cat
 * @param {{target?:string, ids?:string[], vars?:Record<string,string>}} opts
 */
export function exportAll(cat, { target = 'qoder', ids = null, vars = {} } = {}) {
  const list = ids && ids.length ? cat.servers.filter((s) => ids.includes(s.id)) : cat.servers;
  const mcpServers = {};
  const missing = [];
  const warnings = [];
  for (const e of list) {
    const { cfg, missingRequired, warnings: w } = exportEntry(e, vars, target);
    mcpServers[e.id] = cfg;
    if (missingRequired.length) missing.push({ id: e.id, vars: missingRequired });
    for (const msg of w) warnings.push({ id: e.id, msg });
  }
  return { mcpServers, missing, warnings, count: list.length };
}
