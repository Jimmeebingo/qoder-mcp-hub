#!/usr/bin/env node
// qmcp 的冒烟测试：不需要网络，除 doctor 外全部在进程内跑。
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import {
  buildConfig,
  loadCatalog,
  mergeInto,
  substitute,
  validateCatalog,
} from '../lib/core.mjs';
import { buildSpawnInvocation, rpcHandshake } from '../lib/mcp.mjs';
import { exportAll, exportEntry } from '../lib/exporters.mjs';
import { TARGETS_REGISTRY } from '../lib/targets.mjs';
import {
  needsCredentials,
  probeAll,
  summarize,
  toHealthDoc,
  writeHealth,
} from '../lib/health.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = join(ROOT, 'test', 'fixture-server.mjs');
const cat = loadCatalog(join(ROOT, 'catalog', 'servers.json'));
const get = (id) => cat.servers.find((s) => s.id === id);

// 假子进程：在内存里扮演一个最小 MCP 服务器，用来测分帧/超时/字段解析。
// split=true 时故意把一条消息拆成两个 chunk 发出。
function makeFakeSpawn(split) {
  return () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    createInterface({ input: stdin }).on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      let resp;
      if (msg.method === 'initialize') {
        resp = {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'fake', version: '9.9.9' },
          },
        };
      } else if (msg.method === 'tools/list') {
        resp = { jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 't1' }, { name: 't2' }] } };
      } else {
        return;
      }
      const payload = JSON.stringify(resp) + '\n';
      if (split) {
        stdout.write(payload.slice(0, 12));
        setTimeout(() => stdout.write(payload.slice(12)), 5);
      } else {
        stdout.write(payload);
      }
    });
    return { stdin, stdout, stderr, on() {}, kill() {} };
  };
}

const tmp = mkdtempSync(join(tmpdir(), 'qmcp-test-'));
const settingsPath = join(tmp, '.qoder', 'settings.json');
mkdirSync(dirname(settingsPath), { recursive: true });

let passed = 0;
let skipped = 0;
async function ok(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    if (e && e.skip) {
      skipped++;
      console.log(`  - ${name}（跳过：${e.message}）`);
      return;
    }
    console.error(`  ✗ ${name}\n    ${e.message}`);
    process.exitCode = 1;
  }
}

console.log('qmcp smoke test');

await ok('目录通过校验', () => {
  const errors = validateCatalog(cat);
  assert.deepEqual(errors, []);
});

await ok('坏目录会被校验拦住', () => {
  const bad = structuredClone(cat);
  bad.servers.push({ ...bad.servers[0], id: 'Bad_ID' });
  bad.servers.push({ ...bad.servers[0], category: 'nope' });
  const errors = validateCatalog(bad);
  assert.ok(errors.some((e) => e.includes('kebab-case')), errors.join('\n'));
  assert.ok(errors.some((e) => e.includes('id 重复')), errors.join('\n'));
  assert.ok(errors.some((e) => e.includes('category')), errors.join('\n'));
});

await ok('占位符替换 + 可选变量整条丢弃', () => {
  assert.equal(substitute('Bearer {{T}}', { T: 'x' }).value, 'Bearer x');
  const git = buildConfig(get('git'), {});
  assert.deepEqual(git.cfg.args, ['mcp-server-git'], '可选变量缺失时应丢掉整个参数');
  const withRepo = buildConfig(get('git'), { REPO: '/repo' });
  assert.deepEqual(withRepo.cfg.args, ['mcp-server-git', '--repository=/repo']);
});

await ok('远程条目的 header 正确落在 headers 里', () => {
  const { cfg, missingRequired } = buildConfig(get('scrapeless'), { SCRAPELESS_API_KEY: 'abc123' });
  assert.deepEqual(missingRequired, []);
  assert.equal(cfg.type, 'http');
  assert.equal(cfg.url, 'https://api.scrapeless.com/mcp');
  assert.equal(cfg.headers['x-api-token'], 'abc123');
  assert.ok(!('env' in cfg), '远程条目不该有 env');
});

await ok('缺必填变量会被报出来', () => {
  const { cfg, missingRequired } = buildConfig(get('filesystem'), {});
  assert.deepEqual(missingRequired, ['ROOT']);
  assert.equal(cfg.args[2], '');
});

await ok('mergeInto 保留原有配置并写对字段', () => {
  writeFileSync(
    settingsPath,
    JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, mcpServers: { mine: { url: 'https://x' } } }, null, 2),
  );
  const { cfg } = buildConfig(get('context7'), {});
  const res = mergeInto(settingsPath, 'context7', cfg, {});
  assert.ok(res.backup && res.backup.includes('.bak-'));
  const j = JSON.parse(readFileSync(settingsPath, 'utf8'));
  assert.deepEqual(j.permissions, { allow: ['Bash(ls)'] });
  assert.ok(j.mcpServers.mine);
  assert.equal(j.mcpServers.context7.type, 'http');
});

await ok('同名且没 --force 会被拒绝', () => {
  const { cfg } = buildConfig(get('context7'), {});
  assert.throws(() => mergeInto(settingsPath, 'context7', cfg, {}), /--force/);
});

await ok('非法 JSON 不写入、不破坏原文件', () => {
  const p = join(tmp, 'broken.json');
  writeFileSync(p, '{ "mcpServers": { oops }');
  const { cfg } = buildConfig(get('context7'), {});
  assert.throws(() => mergeInto(p, 'x', cfg, {}), /不是合法 JSON/);
  assert.equal(readFileSync(p, 'utf8'), '{ "mcpServers": { oops }');
});

await ok('doctor 能握手并列工具', async () => {
  const r = await rpcHandshake(15000, { command: process.execPath, args: [FIXTURE] });
  if (!r.ok && /EPERM|EACCES|无法启动/.test(r.error || '')) {
    const e = new Error(`当前环境禁止子进程管道 ${r.error.slice(0, 80)}`);
    e.skip = true;
    throw e;
  }
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.tools, ['fake_echo', 'fake_time']);
});

await ok('doctor 的分帧解析能跨 chunk 拼接', async () => {
  const spawnFn = makeFakeSpawn(true);
  const r = await rpcHandshake(3000, { command: 'fake', spawnFn });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.tools, ['t1', 't2']);
  assert.match(r.note, /fake v9\.9\.9/);
});

await ok('doctor 对坏命令给出明确失败', async () => {
  const r = await rpcHandshake(5000, { command: 'definitely-not-a-real-binary-xyz', args: [] });
  if (/EPERM|EACCES/.test(r.error || '')) {
    const e = new Error('当前环境禁止子进程管道');
    e.skip = true;
    throw e;
  }
  assert.equal(r.ok, false);
  assert.match(r.error, /无法启动|提前退出/);
});

await ok('export：cursor 去掉 type，qoder 保留', () => {
  const c = exportEntry(get('context7'), {}, 'cursor');
  assert.equal(c.cfg.url, 'https://mcp.context7.com/mcp');
  assert.ok(!('type' in c.cfg), 'cursor 的远程配置不该带 type');
  assert.equal(exportEntry(get('context7'), {}, 'qoder').cfg.type, 'http');
  const p = exportEntry(get('playwright'), {}, 'claude');
  assert.equal(p.cfg.command, 'npx');
  assert.ok(!('type' in p.cfg), 'stdio 不该有 type');
});

await ok('export：拒绝覆盖已有文件，保留全部原配置', () => {
  const out = join(tmp, 'existing-mcp.json');
  const original = JSON.stringify({ mcpServers: { existing: { command: 'keep-me' } }, theme: 'dark' });
  writeFileSync(out, original);
  const r = spawnSync(process.execPath, [
    join(ROOT, 'bin', 'qmcp.mjs'), 'export', '--target', 'cursor', '--ids', 'context7', '--out', out,
  ], { encoding: 'utf8' });
  assert.equal(readFileSync(out, 'utf8'), original, '导出不应覆盖已有服务器或其他设置');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /已存在.*拒绝覆盖/);
});

await ok('export：新路径仍可生成完整 JSON', () => {
  const out = join(tmp, 'new-mcp.json');
  const r = spawnSync(process.execPath, [
    join(ROOT, 'bin', 'qmcp.mjs'), 'export', '--target', 'cursor', '--ids', 'context7', '--out', out,
  ], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).mcpServers.context7.url, get('context7').url);
});

await ok('export：grok 把 {{VAR}} 换成 ${VAR}', () => {
  const g = exportEntry(get('scrapeless'), { SCRAPELESS_API_KEY: 'k' }, 'grok');
  assert.equal(g.cfg.headers['x-api-token'], '${SCRAPELESS_API_KEY}');
  const q = exportEntry(get('scrapeless'), { SCRAPELESS_API_KEY: 'k' }, 'qoder');
  assert.equal(q.cfg.headers['x-api-token'], 'k');
});

await ok('export：未知目标端报错', () => {
  assert.throws(() => exportEntry(get('context7'), {}, 'windsurf'), /未知目标端/);
});

await ok('export：trae 去掉 type 与 cwd，并对含空格的 command 告警', () => {
  const remote = exportEntry(get('context7'), {}, 'trae');
  assert.equal(remote.cfg.url, 'https://mcp.context7.com/mcp');
  assert.ok(!('type' in remote.cfg), 'trae 不该有 type');

  const stdio = exportEntry(get('playwright'), {}, 'trae');
  assert.equal(stdio.cfg.command, 'npx');
  assert.ok(!('cwd' in stdio.cfg));

  const spaced = exportEntry(
    {
      id: 'x',
      name: 'X',
      category: 'dev',
      summary: '',
      transport: 'stdio',
      command: 'C:\\Program Files\\nodejs\\node.exe',
      args: ['a.js'],
      risk: 'low',
      verified: 'listed',
      checkedAt: '2026-12-03',
    },
    {},
    'trae',
  );
  assert.equal(spaced.warnings.length, 1);
  assert.match(spaced.warnings[0], /不能包含空格/);
});

await ok('目标端注册表完整且字段齐全', () => {
  const ids = TARGETS_REGISTRY.map((t) => t.id);
  for (const need of ['qoder', 'trae', 'grok', 'cursor', 'claude', 'gemini', 'cline', 'kiro']) {
    assert.ok(ids.includes(need), `缺目标端 ${need}`);
  }
  for (const t of TARGETS_REGISTRY) {
    for (const f of ['id', 'name', 'configPath', 'docs', 'note']) {
      assert.ok(t[f], `${t.id} 缺字段 ${f}`);
    }
    assert.equal(typeof t.dropType, 'boolean', `${t.id} dropType 必须是布尔`);
  }
});

await ok('export：gemini / kiro 同样去掉 type，qoder 保留', () => {
  for (const target of ['gemini', 'kiro', 'cline']) {
    const r = exportEntry(get('context7'), {}, target);
    assert.ok(!('type' in r.cfg), `${target} 不该有 type`);
    assert.equal(r.cfg.url, 'https://mcp.context7.com/mcp');
  }
  assert.equal(exportEntry(get('context7'), {}, 'qoder').cfg.type, 'http');
});

await ok('exportAll 只导指定 id', () => {
  const r = exportAll(cat, { target: 'qoder', ids: ['context7', 'git'] });
  assert.deepEqual(Object.keys(r.mcpServers).sort(), ['context7', 'git']);
  assert.equal(r.count, 2);
});

await ok('health：需要密钥的条目直接 skipped', async () => {
  assert.equal(needsCredentials(get('scrapeless')), true);
  const probe = async () => {
    throw new Error('不该被调用');
  };
  const res = await probeAll({ servers: [get('scrapeless')] }, { probe });
  assert.equal(res.length, 1);
  assert.equal(res[0].status, 'skipped');
  assert.match(res[0].reason, /credentials/);
});

await ok('health：探活结果与统计正确', async () => {
  const probe = async (_t, opts) =>
    opts.url
      ? { ok: true, note: 'HTTP 200', tools: [] }
      : { ok: true, tools: ['a', 'b'], note: 'x v1' };
  const res = await probeAll(cat, { ids: ['context7', 'git', 'scrapeless'], probe });
  const s = summarize(res);
  assert.equal(s.total, 3);
  assert.equal(s.ok, 2);
  assert.equal(s.skipped, 1);
  const doc = toHealthDoc(res);
  assert.equal(doc.entries.git.status, 'ok');
  assert.deepEqual(doc.entries.git.tools, ['a', 'b']);
});

await ok('health：探活抛异常时记 fail 而不是崩', async () => {
  const probe = async () => {
    throw new Error('boom');
  };
  const res = await probeAll({ servers: [get('context7')] }, { probe });
  assert.equal(res[0].status, 'fail');
  assert.match(res[0].reason, /boom/);
});

await ok('health：OAuth 条目也算 skipped', async () => {
  const probe = async () => {
    throw new Error('不该被调用');
  };
  const res = await probeAll(cat, { ids: ['notion'], probe });
  assert.equal(res[0].status, 'skipped');
  assert.match(res[0].reason, /oauth/);
});

await ok('health --write 只写 health.json，不动 servers.json', () => {
  const orig = join(ROOT, 'catalog', 'servers.json');
  const before = readFileSync(orig, 'utf8');
  const tmpCat = join(tmp, 'catalog-copy.json');
  copyFileSync(orig, tmpCat);
  const p = writeHealth(
    [{ id: 'x', status: 'ok', at: '2026-12-03T00:00:00.000Z', ms: 1, tools: [], note: '' }],
    tmpCat,
    { scope: 'remote' },
  );
  assert.ok(p.endsWith('health.json'));
  const doc = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(doc.summary.ok, 1);
  assert.equal(doc.scope, 'remote');
  assert.equal(readFileSync(orig, 'utf8'), before, 'servers.json 被改动了');
});

await ok('Windows 下命令路径含空格必须加引号', () => {
  // 回归用例：'C:\Program Files\nodejs\node.exe' 不加引号会被 shell 从空格处截断
  const inv = buildSpawnInvocation(
    'C:\\Program Files\\nodejs\\node.exe',
    ['C:\\a b\\x.mjs'],
    'win32',
  );
  assert.equal(inv.shell, true);
  assert.deepEqual(inv.args, []);
  assert.equal(inv.command, '"C:\\Program Files\\nodejs\\node.exe" "C:\\a b\\x.mjs"');

  const npx = buildSpawnInvocation('npx', ['-y', 'pkg'], 'win32');
  assert.equal(npx.command, 'npx -y pkg');

  const posix = buildSpawnInvocation('/usr/bin/node', ['a.js'], 'linux');
  assert.deepEqual(posix, { command: '/usr/bin/node', args: ['a.js'], shell: false });
});

await ok('doctor：经过 buildSpawnInvocation 后能正常握手', async () => {
  const seen = [];
  const spawnFn = (command, args, options) => {
    seen.push({ command, args, shell: options.shell });
    return makeFakeSpawn(false)();
  };
  const r = await rpcHandshake(3000, { command: process.execPath, args: ['a b.mjs'], spawnFn });
  assert.ok(r.ok, r.error);
  assert.equal(seen.length, 1);
  if (process.platform === 'win32') {
    assert.ok(seen[0].command.includes('"'), `命令没被引用：${seen[0].command}`);
  }
});

console.log(
  `\n${passed} 项通过${skipped ? `，${skipped} 项跳过` : ''}${process.exitCode ? '，有用例失败' : ''}`,
);
