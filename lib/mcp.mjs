/**
 * 一次性的 MCP 握手探测：只做 initialize + tools/list，然后断开。
 * 只用于「接入前先确认这服务器活得下来」，不读数据、不留状态。
 */
import { spawn } from 'node:child_process';

const INIT = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'qmcp', version: '0.1.0' },
  },
};

/** cmd.exe 下给参数加引号：路径含空格（如 C:\Program Files\...）不加就会被截断。 */
function winQuote(s) {
  if (s === '') return '""';
  if (!/[\s"&|<>^()]/.test(s)) return s;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * Windows 上 npx/uvx 是 .cmd 垫片，必须走 shell；但 shell 会把 args 拼成命令行，
 * 所以这里自己拼好并逐项加引号，避免 "C:\Program Files\..." 被空格截断。
 * 非 Windows 直接原样 spawn，不经过 shell。
 */
export function buildSpawnInvocation(command, args = [], platform = process.platform) {
  if (platform !== 'win32') return { command, args, shell: false };
  const line = [command, ...args].map(winQuote).join(' ');
  return { command: line, args: [], shell: true };
}

/**
 * @param {number} timeoutMs
 * @param {{url?:string, headers?:object, command?:string, args?:string[], env?:object}} opts
 */
export function rpcHandshake(timeoutMs, opts) {
  return new Promise((done) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      done(res);
    };
    const timer = setTimeout(
      () => finish({ ok: false, error: `握手超时（${timeoutMs}ms）` }),
      timeoutMs,
    );

    if (opts.url) {
      fetch(opts.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          ...(opts.headers || {}),
        },
        body: JSON.stringify(INIT),
        signal: AbortSignal.timeout(timeoutMs),
      })
        .then(async (r) => {
          const text = await r.text();
          if (!r.ok) return finish({ ok: false, error: `HTTP ${r.status}：${text.slice(0, 300)}` });
          let info = null;
          try {
            const j = JSON.parse(text);
            info = (j.result && j.result.serverInfo) || null;
          } catch {
            /* SSE / 非 JSON 响应，忽略 */
          }
          finish({
            ok: true,
            note: info
              ? `${info.name || 'server'} v${info.version || '?'}`
              : `HTTP ${r.status} · ${text.length} bytes`,
          });
        })
        .catch((e) => finish({ ok: false, error: e.message }));
      return;
    }

    const spawnFn = opts.spawnFn || spawn;
    const inv = buildSpawnInvocation(opts.command, opts.args || [], process.platform);
    let child;
    try {
      child = spawnFn(inv.command, inv.args, {
        env: { ...process.env, ...(opts.env || {}) },
        shell: inv.shell,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (e) {
      return finish({ ok: false, error: `无法启动：${e.message}` });
    }
    let buf = '';
    let stderr = '';
    let serverInfo = {};

    child.stdin.on('error', () => {});
    child.stdin.write(JSON.stringify(INIT) + '\n');

    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', (e) => finish({ ok: false, error: `无法启动：${e.message}` }));
    child.on('exit', () => {
      finish({ ok: false, error: `进程提前退出。stderr：\n${stderr.slice(0, 600)}` });
    });

    child.stdout.on('data', (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1 && msg.error) {
          return finish({ ok: false, error: JSON.stringify(msg.error).slice(0, 400) });
        }
        if (msg.id === 1 && msg.result) {
          serverInfo = msg.result.serverInfo || {};
          child.stdin.write(
            JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n',
          );
          child.stdin.write(
            JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n',
          );
          continue;
        }
        if (msg.id === 2) {
          const list = (msg.result && msg.result.tools) || [];
          try {
            child.kill();
          } catch {
            /* ignore */
          }
          finish({
            ok: true,
            tools: list.map((t) => t.name),
            note: `${serverInfo.name || 'server'} v${serverInfo.version || '?'}`,
          });
        }
      }
    });
  });
}
