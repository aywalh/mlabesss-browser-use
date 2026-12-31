import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { startBroker } from '../broker.js';

const id = 'a'.repeat(32);
const token = 'b'.repeat(64);
function connect(port, origin = `chrome-extension://${id}`, endpoint = '/bridge') {
  return new WebSocket(`ws://127.0.0.1:${port}${endpoint}`, { origin });
}
function nextLine(socket) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const data = chunk => { buffer += chunk; if (buffer.includes('\n')) { socket.off('data', data); socket.off('error', reject); resolve(JSON.parse(buffer.split('\n')[0])); } };
    socket.on('data', data); socket.once('error', reject);
  });
}

test('authenticated local bridge rejects other origins, invalid tokens and duplicate clients; forwards MCP and disconnects', { timeout: 15000 }, async () => {
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\mlabesss-test-${process.pid}` : path.join(os.tmpdir(), `mlabesss-test-${process.pid}.sock`);
  let updates = 0;
  const broker = await startBroker({ port: 0, extensionId: id, token, pipe, update: async () => { if (++updates === 2) throw new Error('no network'); return 'done'; } });
  let ws;
  let client;
  try {
    for (const [origin, endpoint] of [['https://evil.example', '/bridge'], [`chrome-extension://${'c'.repeat(32)}`, '/bridge'], [`chrome-extension://${id}`, '/wrong']]) {
      const response = await new Promise((resolve, reject) => {
        const bad = connect(broker.port, origin, endpoint);
        bad.on('unexpected-response', (_request, reply) => { reply.resume(); resolve(reply.statusCode); bad.terminate(); });
        bad.on('error', () => {});
        bad.on('open', () => { bad.close(); reject(new Error('Unauthorized origin/path was accepted')); });
      });
      assert.equal(response, 403);
    }
    const bad = connect(broker.port);
    await once(bad, 'open');
    const rejected = once(bad, 'close');
    bad.send(JSON.stringify({ type: 'bridge_auth', token: 'wrong' }));
    assert.equal((await rejected)[0], 1008);
    for (const value of ['null', '[]', 'invalid-json']) {
      const malformed = connect(broker.port);
      await once(malformed, 'open');
      const closed = once(malformed, 'close');
      malformed.send(value);
      assert.equal((await closed)[0], 1008);
    }

    ws = connect(broker.port);
    await once(ws, 'open');
    const ready = once(ws, 'message');
    ws.send(JSON.stringify({ type: 'bridge_auth', token }));
    assert.equal(JSON.parse((await ready)[0]).type, 'bridge_ready');

    for (const expected of [{ id: 'u1', ok: true, result: 'done' }, { id: 'u2', ok: false, error: 'no network' }]) {
      const answer = once(ws, 'message');
      ws.send(JSON.stringify({ type: 'update', id: expected.id }));
      assert.deepEqual(JSON.parse((await answer)[0]), expected);
    }

    const duplicate = connect(broker.port);
    await once(duplicate, 'open');
    const duplicateClosed = once(duplicate, 'close');
    duplicate.send(JSON.stringify({ type: 'bridge_auth', token }));
    assert.equal((await duplicateClosed)[0], 1013);

    client = net.createConnection(pipe);
    await once(client, 'connect');
    const ack = nextLine(client);
    client.write(JSON.stringify({ type: 'client_hello' }) + '\n');
    assert.equal((await ack).type, 'client_ack');
    const forwarded = once(ws, 'message');
    client.write(JSON.stringify({ type: 'tool_request', id: 'one', tool: 'tabs_context_mcp', args: { createIfEmpty: false } }) + '\n');
    const request = JSON.parse((await forwarded)[0]);
    assert.equal(request.tool, 'tabs_context_mcp');
    assert.deepEqual(request.args, { createIfEmpty: false });
    const reply = nextLine(client);
    ws.send(JSON.stringify({ type: 'tool_response', id: request.id, result: { browser: 'Brave', tabs: [] } }));
    const result = await reply;
    assert.equal(result.id, 'one');
    assert.equal(result.result.browser, 'Brave');
    const disconnected = once(client, 'close');
    ws.close();
    await disconnected;
  } finally {
    client?.destroy(); ws?.terminate();
    await broker.close();
  }
});

test('unauthenticated sockets expire', { timeout: 7000 }, async () => {
  const broker = await startBroker({ port: 0, extensionId: id, token, pipe: 'unused' });
  const ws = connect(broker.port);
  try { await once(ws, 'open'); assert.equal((await once(ws, 'close'))[0], 1008); }
  finally { ws.terminate(); await broker.close(); }
});
