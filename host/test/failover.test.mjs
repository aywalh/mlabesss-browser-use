// The AI that holds the browser connection closes; another one must take over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('..', import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('another AI takes over the bridge when its owner closes', { timeout: 40000 }, async () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'browser-use-failover-')), host = path.join(work, 'host');
  cpSync(source, host, { recursive: true, filter: f => !/node_modules|\.wrangler|bridge-local/.test(path.relative(source, f)) });
  const link = path.join(host, 'node_modules');
  symlinkSync(path.join(source, 'node_modules'), link, 'junction');
  const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\browser-use-failover-${process.pid}` : path.join(work, 's.sock');
  writeFileSync(path.join(host, 'bridge-local.json'), JSON.stringify({ extensionId: 'a'.repeat(32), port, token: 'f'.repeat(64), pipe }));
  const open = () => new Promise(r => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
  const until = async (want, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await open() === want) return true; return false; };
  const start = () => spawn(process.execPath, [path.join(host, 'launcher.js')], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  const a = start(); let b;
  try {
    assert.ok(await until(true, 10000), 'first AI opens the bridge');
    b = start(); await sleep(2500);
    a.kill(); // how Claude Code ends MCP servers on Windows
    assert.ok(await until(false, 5000), 'the bridge goes down with its owner');
    assert.ok(await until(true, 8000), 'the second AI brings it back');
  } finally {
    a.kill(); b?.kill(); await sleep(500);
    unlinkSync(link); // the link only, never the real node_modules
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
