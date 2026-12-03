/**
 * 多端导出：把统一目录条目翻译成目标端的 mcpServers 片段。
 * 纯函数，不做 IO。各端差异全部来自 lib/targets.mjs 的注册表。
 */
import { buildConfig } from './core.mjs';
import { TARGETS, getTarget } from './targets.mjs';

export { TARGETS };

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
 * @param {string} target  lib/targets.mjs 里的 id
 */
export function exportEntry(entry, vars = {}, target = 'qoder') {
  const t = getTarget(target);
  if (!t) {
    throw new Error(`未知目标端 "${target}"，可选：${TARGETS.join(' / ')}`);
  }

  // 需要管理员/后台填密钥的端，配置里必须留占位符而不是明文
  const effective = t.placeholder === 'dollar' ? { ...vars, ...placeholderVars(entry) } : vars;
  const { cfg, missingRequired } = buildConfig(entry, effective);
  const out = { ...cfg };
  const warnings = [];

  if (t.dropType) delete out.type;
  if (t.dropCwd) delete out.cwd;

  if (t.noSpaceCommand && typeof out.command === 'string' && /\s/.test(out.command)) {
    warnings.push(`${t.name} 的 command 不能包含空格，当前是 "${out.command}"，请换成不含空格的命令或做软链`);
  }

  if (t.placeholder === 'dollar') {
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
