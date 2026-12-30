import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
const config = JSON.parse(readFileSync(new URL('./bridge-local.json', import.meta.url), 'utf8'));
process.env.OCIC_PIPE = config.pipe;

// One broker serves every AI, but it belongs to whichever AI started it and
// ends with it. So each launcher keeps checking whether the port is free and
// takes over when it is; otherwise the other AIs would lose the browser.
// Checking means trying to listen, which costs no traffic and no extra process.
let broker = null;
const again = () => { setTimeout(claim, 800 + Math.random() * 400).unref(); };
function claim() {
  const probe = net.createServer().unref();
  probe.once('error', again);
  probe.listen(config.port, '127.0.0.1', () => probe.close(start));
}
function start() {
  broker = spawn(process.execPath, [fileURLToPath(new URL('./broker.js', import.meta.url))], {
    stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true
  });
  broker.stdin.on('error', () => {});
  let over = false;
  const ended = () => { if (!over) { over = true; broker = null; again(); } };
  broker.on('error', error => { console.error(`mlabesss Browser Use: ${error.message}`); ended(); });
  broker.on('exit', ended);
}
process.on('exit', () => { try { broker?.kill(); } catch {} });
claim();
await import('./codemode/server-hybrid.js');
