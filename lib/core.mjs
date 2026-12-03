/**
 * qmcp 的核心逻辑：读目录、拼配置、写配置、校验。
 * 这里没有任何进程启动或网络访问，方便单测。
 */
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_PATH = process.env.QMCP_CATALOG || join(ROOT, 'catalog', 'servers.json');

export const PLACEHOLDER = /\{\{\s*([A-Z0-9_]+)\s*\}\}/g;
export const VERIFIED_ICON = { qoder: '🟢', smoke: '🟡', listed: '⚪' };

export const C = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};

export class UsageError extends Error {}

export function loadCatalog(path = CATALOG_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function findEntry(cat, id) {
  return cat.servers.find((s) => s.id === id);
}

function optionalNames(entry) {
  return new Set((entry.env || []).filter((e) => !e.required).map((e) => e.name));
}

/** 替换 {{NAME}}；返回 { value } 或 { missing: [...] }。 */
export function substitute(value, vars) {
  if (typeof value !== 'string') return { value };
  const missing = [];
  const out = value.replace(PLACEHOLDER, (_, name) => {
    if (vars[name] === undefined || vars[name] === '') {
      missing.push(name);
      return '';
    }
    return vars[name];
  });
  return missing.length ? { missing } : { value: out };
}

/** 用变量把目录条目拼成 settings.json 里那一段。可选变量取不到时整条丢弃。 */
export function buildConfig(entry, vars) {
  const opt = optionalNames(entry);
  const missingRequired = [];
  const cfg = {};
  const put = (k, v) => {
    if (v !== undefined) cfg[k] = v;
  };
  const track = (missing) => {
    for (const m of missing) if (!opt.has(m)) missingRequired.push(m);
  };

  if (entry.transport === 'stdio') {
    const cmd = substitute(entry.command, vars);
    if (cmd.missing) track(cmd.missing);
    put('command', cmd.missing ? '' : cmd.value);

    if (entry.args) {
      const args = [];
      for (const a of entry.args) {
        const r = substitute(a, vars);
        if (r.missing) {
          const allOptional = r.missing.every((m) => opt.has(m));
          track(r.missing);
          if (!allOptional) args.push(r.value ?? '');
          continue;
        }
        args.push(r.value);
      }
      put('args', args);
    }
  } else {
    put('type', entry.transport);
    put('url', entry.url);
  }

  for (const [field, map] of [
    ['headers', entry.headers],
    ['env', entry.envVars],
  ]) {
    if (!map) continue;
    const built = {};
    for (const [k, v] of Object.entries(map)) {
      const r = substitute(v, vars);
      if (r.missing) {
        track(r.missing);
        if (r.missing.every((m) => opt.has(m))) continue;
        built[k] = '';
        continue;
      }
      built[k] = r.value;
    }
    if (Object.keys(built).length) put(field, built);
  }

  if (entry.cwd) {
    const r = substitute(entry.cwd, vars);
    if (r.missing) track(r.missing);
    else put('cwd', r.value);
  }

  for (const [k, v] of Object.entries(entry.extra || {})) put(k, v);

  return { cfg, missingRequired: [...new Set(missingRequired)] };
}

export function sampleVars(entry) {
  const vars = {};
  for (const e of entry.env || []) vars[e.name] = `<${e.name}>`;
  return vars;
}

export function scopePath(scope) {
  switch (scope) {
    case 'user':
      return join(homedir(), '.qoder', 'settings.json');
    case 'project':
      return join(process.cwd(), '.qoder', 'settings.json');
    case 'local':
      return join(process.cwd(), '.qoder', 'settings.local.json');
    default:
      throw new UsageError(`未知 scope: ${scope}（可选 user / project / local）`);
  }
}

export function qoderAddCommand(name, entry, cfg) {
  if (entry.transport !== 'stdio') {
    return `# ${entry.transport} 类型没有官方 CLI 子命令，请把上面的 JSON 合并进 mcpServers`;
  }
  const quote = (p) => (/[\s"]/.test(p) ? JSON.stringify(p) : p);
  const argv = [cfg.command, ...(cfg.args || [])].map(quote).join(' ');
  return `qoder mcp add ${name} -- ${argv}`;
}

/**
 * 把一段 mcpServers 合并进 settings.json。
 * 只在能完整解析时写入；写入前备份；已存在同名服务器则默认拒绝。
 */
export function mergeInto(settingsPath, name, cfg, { force = false } = {}) {
  let json = {};
  let existed = false;
  if (existsSync(settingsPath)) {
    existed = true;
    const raw = readFileSync(settingsPath, 'utf8');
    if (raw.trim()) {
      try {
        json = JSON.parse(raw);
      } catch (err) {
        throw new Error(
          `${settingsPath} 不是合法 JSON（${err.message}）。\n` +
            '为了不写坏你的配置，qmcp 到此为止。请手动合并打印出来的 JSON 片段。',
        );
      }
    }
  }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error(`${settingsPath} 顶层不是 JSON 对象，拒绝写入。`);
  }
  json.mcpServers = json.mcpServers || {};
  if (json.mcpServers[name] && !force) {
    throw new UsageError(`settings.json 里已经有名为 "${name}" 的服务器，加 --force 覆盖。`);
  }
  json.mcpServers[name] = cfg;

  let backup = null;
  if (existed) {
    backup = `${settingsPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    copyFileSync(settingsPath, backup);
  } else {
    mkdirSync(dirname(settingsPath), { recursive: true });
  }
  writeFileSync(settingsPath, JSON.stringify(json, null, 2) + '\n', 'utf8');
  return { backup, existed };
}

export function validateCatalog(cat) {
  const errors = [];
  const ids = new Set();
  const cats = new Set((cat.categories || []).map((c) => c.id));
  if (!Array.isArray(cat.servers)) errors.push('servers 必须是数组');

  for (const [i, s] of (cat.servers || []).entries()) {
    const at = `servers[${i}] ${s.id || '<无 id>'}`;
    if (!s.id || !/^[a-z0-9][a-z0-9-]*$/.test(s.id)) errors.push(`${at}: id 必须是小写 kebab-case`);
    if (ids.has(s.id)) errors.push(`${at}: id 重复`);
    ids.add(s.id);

    for (const f of ['name', 'category', 'summary', 'transport', 'risk', 'verified', 'checkedAt']) {
      if (!s[f]) errors.push(`${at}: 缺少字段 ${f}`);
    }
    if (!['stdio', 'http', 'sse'].includes(s.transport)) errors.push(`${at}: transport 非法`);
    if (!['low', 'medium', 'high'].includes(s.risk)) errors.push(`${at}: risk 非法`);
    if (s.auth !== undefined && !['none', 'apikey', 'oauth'].includes(s.auth)) {
      errors.push(`${at}: auth 只能是 none / apikey / oauth`);
    }
    if (!['qoder', 'smoke', 'listed'].includes(s.verified)) errors.push(`${at}: verified 非法`);
    if (!cats.has(s.category)) errors.push(`${at}: category "${s.category}" 未在 categories 声明`);
    if (s.transport === 'stdio' && !s.command) errors.push(`${at}: stdio 需要 command`);
    if ((s.transport === 'http' || s.transport === 'sse') && !/^https?:\/\//.test(s.url || '')) {
      errors.push(`${at}: ${s.transport} 需要 http(s) url`);
    }

    const declared = new Set((s.env || []).map((e) => e.name));
    const used = new Set();
    const scan = (v) => {
      if (typeof v === 'string') for (const m of v.matchAll(PLACEHOLDER)) used.add(m[1]);
      else if (Array.isArray(v)) v.forEach(scan);
      else if (v && typeof v === 'object') Object.values(v).forEach(scan);
    };
    scan([s.command, s.url, s.args, s.headers, s.envVars, s.cwd]);
    for (const u of used) if (!declared.has(u)) errors.push(`${at}: 占位符 {{${u}}} 未在 env 声明`);
    for (const d of declared) if (!used.has(d)) errors.push(`${at}: env 声明了 ${d} 但没被引用`);
  }
  return errors;
}
