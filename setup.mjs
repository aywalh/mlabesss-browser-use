// Sets up mlabesss Browser Use: installs the packages, pairs the extension with this
// PC, and adds the tools and the skill to Claude Code and Codex.
//
//   node setup.mjs               set up, or repair after moving the folder
//   node setup.mjs --update      get the newest version (the side panel's button does this too)
//   node setup.mjs --uninstall   take it out of Claude Code and Codex again
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = 'mlabesss-browser-use';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(ROOT, ...p);
const uninstall = process.argv.includes('--uninstall');
const AGENTS = [
  { title: 'Claude Code', cli: 'claude', home: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), add: ['mcp', 'add', '--scope', 'user', NAME, '--'], remove: ['mcp', 'remove', '--scope', 'user', NAME] },
  { title: 'Codex', cli: 'codex', home: process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), add: ['mcp', 'add', NAME, '--'], remove: ['mcp', 'remove', NAME] }
];

// On Windows the command line tools are .cmd files, which only start through a shell.
function run(cmd, args, options = {}) {
  const shell = process.platform === 'win32';
  return spawnSync(shell ? [cmd, ...args].map(a => (/[\s&()^]/.test(a) ? `"${a}"` : a)).join(' ') : cmd, shell ? [] : args, { shell, encoding: 'utf8', ...options });
}
const has = cmd => run(cmd, ['--version']).status === 0;
const stat = p => { try { return lstatSync(p); } catch { return null; } };

function linkSkill(home) {
  const link = path.join(home, 'skills', NAME), there = stat(link);
  if (there?.isSymbolicLink()) unlinkSync(link); // ours, maybe from an old place
  else if (there) return;                        // a real folder is never touched
  if (uninstall) return;
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(at('skill'), link, 'junction');
}

if (process.argv.includes('--update')) {
  const fail = text => { console.error(text); process.exit(1); };
  if (!existsSync(at('.git'))) fail('This folder was not made with git clone. Download the new version from GitHub instead.');
  const lock = () => readFileSync(at('host', 'package-lock.json'), 'utf8'), before = lock();
  const pull = spawnSync('git', ['-C', ROOT, 'pull', '--ff-only', '--quiet'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (pull.status !== 0) fail(`git pull: ${(pull.stderr || pull.error?.message || 'failed').trim()}`);
  if (lock() !== before && run('npm', ['ci', '--prefix', at('host'), '--omit=dev', '--no-audit', '--no-fund']).status !== 0) fail('npm ci failed. Run: node setup.mjs');
  console.log(`mlabesss Browser Use ${JSON.parse(readFileSync(at('extension', 'manifest.json'), 'utf8')).version}`);
  process.exit(0);
}

if (+process.versions.node.split('.')[0] < 20) { console.error('Node.js 20 or newer is needed: https://nodejs.org'); process.exit(1); }

if (!uninstall) {
  console.log('Installing the packages...');
  if (run('npm', ['ci', '--prefix', at('host'), '--omit=dev', '--no-audit', '--no-fund'], { stdio: 'inherit' }).status !== 0) process.exit(1);

  // Pairing: the extension and the local service share a random key and a free port.
  const file = at('host', 'bridge-local.json');
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const port = old.port || await new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
  });
  const token = old.token || randomBytes(32).toString('hex');
  // The browser derives the extension's id from the public key in the manifest.
  const { key } = JSON.parse(readFileSync(at('extension', 'manifest.json'), 'utf8'));
  const extensionId = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32).replace(/./g, h => String.fromCharCode(97 + parseInt(h, 16)));
  const instance = createHash('sha256').update(token).digest('hex').slice(0, 16);
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\${NAME}-${instance}` : path.join(os.tmpdir(), `${NAME}-${instance}.sock`);
  writeFileSync(file, JSON.stringify({ extensionId, port, token, pipe }, null, 2), { mode: 0o600 });
  writeFileSync(at('extension', 'bridge-config.js'), `// Made by setup.mjs for this PC. Do not share it.\nexport const BRIDGE_URL = 'ws://127.0.0.1:${port}/bridge';\nexport const BRIDGE_TOKEN = '${token}';\n`, { mode: 0o600 });
}

const launcher = at('host', 'launcher.js');
let added = 0;
for (const { title, cli, home, add, remove } of AGENTS) {
  if (!has(cli)) continue;
  run(cli, remove); // also when adding: an entry from an old folder would stay otherwise
  if (!uninstall) {
    const r = run(cli, [...add, process.execPath, launcher]);
    if (r.status !== 0) { console.error(`${title}: ${(r.stderr || r.stdout || '').trim()}`); continue; }
  }
  linkSkill(home);
  added++;
  console.log(`${title}: ${uninstall ? 'removed' : 'added'}`);
}

if (uninstall) {
  rmSync(at('host', 'bridge-local.json'), { force: true });
  rmSync(at('extension', 'bridge-config.js'), { force: true });
  console.log('Done. Remove the extension in your browser, then you can delete this folder.');
} else {
  if (!added) console.log(`Neither Claude Code nor Codex found. For any other MCP client, use this command:\n  "${process.execPath}" "${launcher}"`);
  console.log(`
One step is left, in your browser:
  1. Open  chrome://extensions  and switch on "Developer mode"
  2. "Load unpacked" and pick this folder:
     ${at('extension')}
     (Already loaded? Then press its reload button.)

Then start a new chat and ask your agent to do something on a web page.`);
}
