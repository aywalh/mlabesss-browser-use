import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

function update() {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [fileURLToPath(new URL('../setup.mjs', import.meta.url)), '--update'], { windowsHide: true, timeout: 110000 },
      (error, stdout, stderr) => (error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout.trim())));
  });
}

// Loopback only, exact extension origin, token authentication before spawning
// the native protocol adapter. No HTTP API, no cookies, no query-string secrets.
export async function startBroker(config) {
  const server = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024, perMessageDeflate: false });
  let active = null;
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/bridge' || req.headers.origin !== `chrome-extension://${config.extensionId}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws, req));
  });
  sockets.on('connection', ws => {
    let authenticated = false;
    let native = null;
    let pending = Buffer.alloc(0);
    const timer = setTimeout(() => ws.close(1008, 'Authentication timeout'), 3000);
    const send = data => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
    ws.on('error', () => ws.terminate());
    ws.on('message', (bytes, binary) => {
      let msg;
      try {
        if (binary) throw Error();
        msg = JSON.parse(bytes.toString());
        if (!msg || typeof msg !== 'object' || Array.isArray(msg)) throw Error();
      } catch { ws.close(1008, 'Invalid message'); return; }
      if (!authenticated) {
        const actual = Buffer.from(typeof msg.token === 'string' ? msg.token : '');
        const expected = Buffer.from(config.token);
        if (msg.type !== 'bridge_auth' || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
          ws.close(1008, 'Authentication failed'); return;
        }
        if (active) { ws.close(1013, 'Another extension connection is active'); return; }
        authenticated = true;
        clearTimeout(timer);
        active = ws;
        native = spawn(process.execPath, [fileURLToPath(new URL('./native-host.js', import.meta.url))], {
          env: { ...process.env, OCIC_PIPE: config.pipe }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true
        });
        native.on('error', () => ws.close(1011, 'Local adapter could not start'));
        native.stdin.on('error', () => ws.close(1011, 'Local adapter disconnected'));
        native.on('exit', () => ws.close(1011, 'Local adapter stopped'));
        let ready = false;
        native.stderr.on('data', chunk => {
          process.stderr.write(chunk);
          if (!ready && chunk.toString().includes('Native host owns the bridge')) {
            ready = true; send({ type: 'bridge_ready' });
          }
        });
        native.stdout.on('data', chunk => {
          pending = Buffer.concat([pending, chunk]);
          while (pending.length >= 4) {
            const size = pending.readUInt32LE(0);
            if (size > 16 * 1024 * 1024) { ws.close(1009, 'Adapter message too large'); return; }
            if (pending.length < size + 4) break;
            const frame = pending.subarray(4, size + 4).toString();
            pending = pending.subarray(size + 4);
            if (ws.readyState === WebSocket.OPEN) ws.send(frame);
          }
        });
        return;
      }
      if (msg.type === 'update') {
        (config.update ?? update)().then(result => send({ id: msg.id, ok: true, result }), error => send({ id: msg.id, ok: false, error: error.message }));
        return;
      }
      if (!native || native.stdin.destroyed) return;
      const body = Buffer.from(JSON.stringify(msg));
      const header = Buffer.alloc(4); header.writeUInt32LE(body.length);
      native.stdin.write(Buffer.concat([header, body]));
    });
    ws.on('close', () => {
      clearTimeout(timer);
      if (active === ws) active = null;
      if (native) {
        native.stdin.end();
        const kill = setTimeout(() => native.kill(), 2000); kill.unref();
        native.once('exit', () => clearTimeout(kill));
      }
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(config.port, '127.0.0.1', resolve); });
  return {
    port: server.address().port,
    async close() {
      for (const ws of sockets.clients) ws.terminate();
      await new Promise(resolve => sockets.close(resolve));
      await new Promise(resolve => server.close(resolve));
    }
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const config = JSON.parse(readFileSync(new URL('./bridge-local.json', import.meta.url), 'utf8'));
  try {
    const broker = await startBroker(config);
    process.stderr.write(`mlabesss Browser Use listening on 127.0.0.1:${broker.port}\n`);
    let closing = false;
    const close = async () => { if (closing) return; closing = true; await broker.close(); process.exit(0); };
    process.stdin.on('end', close); process.stdin.resume();
    process.on('SIGTERM', close); process.on('SIGINT', close);
  } catch (error) {
    if (error.code === 'EADDRINUSE') process.exit(0); // another MCP client owns it
    console.error(error.message); process.exit(1);
  }
}
