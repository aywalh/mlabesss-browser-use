import test from 'node:test';
import assert from 'node:assert/strict';
import { runCode } from '../codemode/sandbox.js';

const run = (code, o = {}) => runCode({
  code, namespace: 'chrome', tools: ['echo', 'fail'],
  callTool: async (name, args) => { if (name === 'fail') throw new Error('kaputt'); return args; }, ...o
});

test('runs the documented form, with tools, loops, logs and timers', async () => {
  const r = await run(`async () => { let n = 0; for (let i = 0; i < 20; i++) n += (await chrome.echo({ v: 1 })).v; console.log('n', { n }); await new Promise(r => setTimeout(r, 20)); return { n, host: new URL('https://a.b/c').host }; }`);
  assert.deepEqual(r.result, { n: 20, host: 'a.b' });
  assert.deepEqual(r.logs, ['n {"n":20}']);
  assert.equal(r.calls.length, 20);
  assert.equal((await run('async () => (await Promise.all([1, 2, 3].map(v => chrome.echo({ v })))).map(x => x.v)')).result.join(), '1,2,3');
});

test('accepts what models write instead', async () => {
  for (const code of ['```js\nasync () => 7\n```', 'const a = 3;\nreturn a + 4', 'const a = await chrome.echo({ v: 7 });\na.v', '7', 'async () => 7;', 'async function x() { return 7 }'])
    assert.equal((await run(code)).result, 7, code);
});

test('reports errors, and tool errors can be caught', async () => {
  assert.equal((await run('async () => { await chrome.fail({}); }')).error, 'kaputt');
  assert.equal((await run('async () => { try { await chrome.fail({}); } catch (e) { return e.message; } }')).result, 'kaputt');
  assert.match((await run('async () => { let = ; }')).error, /SyntaxError/);
  assert.match((await run('async () => navigate({})')).error, /navigate is not defined/);
});

test('an endless loop is stopped', async () => {
  assert.match((await run('async () => { while (true); }', { timeoutMs: 400 })).error, /timed out/);
});

test('the code cannot reach files, processes, the network or the environment', async () => {
  const get = async (how) => (await run(`async () => { let p; ${how}; return p ? 'OUT' : 'nothing'; }`));
  for (const how of [
    `p = typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fetch !== 'undefined'`,
    `p = globalThis.constructor.constructor('return process')()`,
    `p = URL.constructor('return process')()`,
    `p = chrome.echo.constructor('return process')()`,
    `p = setTimeout.constructor('return process')()`,
    `try { await import('node:fs'); p = 1 } catch (e) { p = e.constructor.constructor('return process')() }`,
    `Error.prepareStackTrace = (e, s) => s; for (const c of new Error().stack) { const t = c.getThis?.() ?? c.getFunction?.(); if (t?.process || t?.constructor?.name === 'process') p = t; }`
  ]) assert.notEqual((await get(how)).result, 'OUT', how);
});
