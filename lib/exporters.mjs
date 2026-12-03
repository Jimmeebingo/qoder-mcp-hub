/**
 * 多端导出：把统一目录条目翻译成目标端的 mcpServers 片段。
 * 纯函数，不做 IO。
 */
import { buildConfig } from './core.mjs';

export const TARGETS = ['qoder', 'cursor', 'claude', 'grok'];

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

  // Cursor / Grok Bot 的远程配置不认 type 字段，靠 url 推断
  if (target === 'cursor' || target === 'grok') delete out.type;

  // Grok Bot 团队插件用 ${VAR} 占位，由管理员在后台填
  if (target === 'grok') {
    if (out.headers) out.headers = toDollarPlaceholders(out.headers);
    if (out.env) out.env = toDollarPlaceholders(out.env);
  }

  return { cfg: out, missingRequired };
}

/**
 * @param {object} cat
 * @param {{target?:string, ids?:string[], vars?:Record<string,string>}} opts
 */
export function exportAll(cat, { target = 'qoder', ids = null, vars = {} } = {}) {
  const list = ids && ids.length ? cat.servers.filter((s) => ids.includes(s.id)) : cat.servers;
  const mcpServers = {};
  const missing = [];
  for (const e of list) {
    const { cfg, missingRequired } = exportEntry(e, vars, target);
    mcpServers[e.id] = cfg;
    if (missingRequired.length) missing.push({ id: e.id, vars: missingRequired });
  }
  return { mcpServers, missing, count: list.length };
}
