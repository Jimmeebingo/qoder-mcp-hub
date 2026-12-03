/**
 * 体检：对目录里的条目逐个做一次 MCP 握手，产出可机器复核的存活证据。
 *
 * 铁律：
 *  - 只做 initialize + tools/list，绝不调用任何业务工具；
 *  - 不回写 servers.json 的 verified（人工判定归人工）；
 *  - 需要密钥的条目一律 skipped，不算失败。
 */
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildConfig, sampleVars } from './core.mjs';
import { rpcHandshake } from './mcp.mjs';

export function healthPathFor(catalogPath) {
  return join(dirname(catalogPath), 'health.json');
}

export function needsCredentials(entry) {
  if (entry.auth === 'oauth') return true;
  return (entry.env || []).some((e) => e.required);
}

/**
 * @param {object} cat
 * @param {{ids?:string[]|null, timeout?:number, probe?:Function, now?:Function}} opts
 */
export async function probeAll(
  cat,
  { ids = null, timeout = 8000, probe = rpcHandshake, now = () => new Date(), onlyRemote = false } = {},
) {
  let list = ids && ids.length ? cat.servers.filter((s) => ids.includes(s.id)) : cat.servers;
  if (onlyRemote) list = list.filter((s) => s.transport !== 'stdio');
  const results = [];

  for (const entry of list) {
    const at = now().toISOString();
    if (needsCredentials(entry)) {
      results.push({
        id: entry.id,
        status: 'skipped',
        reason: entry.auth === 'oauth' ? 'need oauth login' : 'need credentials',
        at,
      });
      continue;
    }
    const { cfg } = buildConfig(entry, sampleVars(entry));
    const t0 = Date.now();
    let r;
    try {
      r =
        entry.transport === 'stdio'
          ? await probe(timeout, { command: cfg.command, args: cfg.args, env: cfg.env })
          : await probe(timeout, { url: cfg.url, headers: cfg.headers });
    } catch (e) {
      r = { ok: false, error: e.message };
    }
    const ms = Date.now() - t0;
    results.push(
      r && r.ok
        ? { id: entry.id, status: 'ok', at, ms, tools: r.tools || [], note: r.note || '' }
        : {
            id: entry.id,
            status: 'fail',
            at,
            ms,
            reason: String((r && r.error) || 'unknown').slice(0, 300),
          },
    );
  }
  return results;
}

export function summarize(results) {
  const s = { ok: 0, fail: 0, skipped: 0, total: results.length };
  for (const r of results) s[r.status] = (s[r.status] || 0) + 1;
  return s;
}

export function toHealthDoc(results, now = () => new Date(), scope = 'all') {
  const entries = {};
  for (const r of results) entries[r.id] = r;
  return { schemaVersion: 1, updatedAt: now().toISOString(), scope, summary: summarize(results), entries };
}

export function writeHealth(results, catalogPath, { now = () => new Date(), scope = 'all' } = {}) {
  const p = healthPathFor(catalogPath);
  writeFileSync(p, JSON.stringify(toHealthDoc(results, now, scope), null, 2) + '\n', 'utf8');
  return p;
}

export function readHealth(catalogPath) {
  const p = healthPathFor(catalogPath);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}
