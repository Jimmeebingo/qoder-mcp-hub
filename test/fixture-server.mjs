#!/usr/bin/env node
// 一个最小的 MCP stdio 服务器，仅用于测试 qmcp doctor。
// 支持 initialize / notifications/initialized / tools/list，其余一律 -32601。
import { createInterface } from 'node:readline';

const TOOLS = [
  { name: 'fake_echo', description: 'echo back', inputSchema: { type: 'object' } },
  { name: 'fake_time', description: 'current time', inputSchema: { type: 'object' } },
];

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  if (msg.method === 'initialize' && msg.id !== undefined) {
    send({
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: msg.params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'qmcp-fixture', version: '0.0.1' },
      },
    });
  } else if (msg.method === 'tools/list' && msg.id !== undefined) {
    send({ jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } });
  } else if (msg.method === 'notifications/initialized') {
    // no-op
  } else if (msg.id !== undefined) {
    send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'not supported' } });
  }
});
