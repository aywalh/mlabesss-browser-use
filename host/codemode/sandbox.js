// Runs execute_code. Every run gets its own short-lived Node process and ends
// with it: nothing to boot up front, nothing idle in memory, no leftovers
// between runs, and even an endless loop can simply be killed.
//
// The process cannot touch the machine: Node's permission model denies it files,
// child processes, workers and addons, its environment is empty, and turning
// strings into code is switched off. The code itself runs in a separate vm
// context that only knows the browser tools. Its one way out is `call`, which
// carries JSON strings.

import { spawn } from "node:child_process";

const TIMEOUT_MS = 300_000;

// Runs inside the child, before any AI code. Plain source because the child may
// not read files.
function childMain() {
  "use strict";
  const vm = require("node:vm");
  const post = process.send.bind(process);
  process.on("disconnect", () => process.exit());
  // Rejections nobody awaited belong to the AI's code; the run reports its own.
  process.on("unhandledRejection", () => {});
  let deliver;
  process.on("message", (m) => {
    if (m.type !== "start") return deliver(m.id, m.ok, m.value);
    const sandbox = { __proto__: null, URL, URLSearchParams, TextEncoder, TextDecoder, atob, btoa, structuredClone };
    const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
    const boot = vm.runInContext(m.boot, context, { filename: "sandbox" });
    const timer = (id, ms) => { setTimeout(() => deliver(id, true), ms); };
    deliver = boot(
      (id, tool, args) => { post({ type: "call", id, tool, args }); },
      timer,
      (json) => { post({ type: "done", json }); },
      m.namespace,
      m.tools
    );
    // Normally one expression, the documented arrow function. Otherwise statements,
    // and if they end in a bare expression, that is the result.
    const code = m.code.trim().replace(/^```\w*\s*\n([\s\S]*?)\n?```$/, "$1").trim().replace(/;+$/, "");
    const statements = (body) => `__run(async () => async () => {${body}\n})`;
    const sources = [`__run(async () => (${code}\n))`];
    const cut = Math.max(code.lastIndexOf(";"), code.lastIndexOf("\n")) + 1;
    if (cut && /^\s*[\w$"'!]/.test(code.slice(cut))) sources.push(statements(`${code.slice(0, cut)}return (${code.slice(cut)}\n)`));
    sources.push(statements(code));
    let error;
    for (const source of sources) {
      let script;
      try { script = new vm.Script(source, { filename: "code" }); } catch (e) { error = String(e); continue; }
      return void script.runInContext(context);
    }
    post({ type: "done", json: JSON.stringify({ error }) });
  });
}

// Runs inside the vm context, so everything the AI's code can reach is built there.
function contextBoot(call, timer, done, namespace, tools) {
  "use strict";
  const waiting = new Map();
  let seq = 0;
  const ask = (start) => new Promise((resolve, reject) => { waiting.set(++seq, { resolve, reject }); start(seq); });
  const api = {};
  for (const tool of tools) api[tool] = (args) => ask((id) => call(id, tool, JSON.stringify(args ?? {})));
  const logs = [];
  const show = (v) => { try { return typeof v === "string" ? v : JSON.stringify(v) ?? String(v); } catch { return String(v); } };
  const log = (mark) => (...a) => { logs.push(mark + a.map(show).join(" ")); };
  let timers = 0;
  const cleared = new Set();
  Object.assign(globalThis, {
    [namespace]: api,
    console: { log: log(""), info: log(""), debug: log(""), warn: log("[warn] "), error: log("[error] ") },
    setTimeout: (fn, ms = 0, ...a) => { const t = ++timers; void ask((id) => timer(id, ms)).then(() => { if (!cleared.has(t)) fn(...a); }); return t; },
    clearTimeout: (t) => { cleared.add(t); },
    __run: async (load) => {
      delete globalThis.__run;
      try {
        let result = await load();
        if (typeof result === "function") result = await result();
        done(JSON.stringify({ result, logs }));
      } catch (e) {
        done(JSON.stringify({ error: e?.message ?? String(e), logs }));
      }
    }
  });
  return (id, ok, value) => {
    const w = waiting.get(id);
    waiting.delete(id);
    if (ok) w?.resolve(value === undefined ? undefined : JSON.parse(value));
    else w?.reject(new Error(value));
  };
}

const permission = ["--permission", "--experimental-permission"].find((f) => process.allowedNodeEnvironmentFlags.has(f));
const running = new Set();
process.on("exit", () => { for (const child of running) child.kill(); });

// callTool(name, args) runs a browser tool and resolves to its plain value.
export function runCode({ code, tools, namespace, callTool, timeoutMs = TIMEOUT_MS }) {
  if (!permission) return Promise.resolve({ error: "execute_code needs Node.js 20 or newer." });
  const started = Date.now();
  const calls = [];
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [permission, "--disallow-code-generation-from-strings", "--no-warnings", "-e", `(${childMain})()`],
      { env: {}, stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true }
    );
    running.add(child);
    const finish = (out) => {
      clearTimeout(timer);
      running.delete(child);
      child.kill();
      resolve({ ...out, calls, latencyMs: Date.now() - started });
    };
    const timer = setTimeout(() => finish({ error: `Execution timed out after ${timeoutMs / 1000}s` }), timeoutMs);
    child.on("error", (e) => finish({ error: `Sandbox could not start: ${e.message}` }));
    child.on("exit", (exit) => finish({ error: `Sandbox ended early (${exit})` }));
    child.on("message", async (m) => {
      if (m.type === "done") return finish(JSON.parse(m.json));
      const t0 = Date.now();
      let reply;
      try {
        if (!tools.includes(m.tool)) throw new Error(`Unknown tool: ${m.tool}`);
        reply = { ok: true, value: JSON.stringify(await callTool(m.tool, JSON.parse(m.args))) };
      } catch (e) {
        reply = { ok: false, value: e?.message ?? String(e) };
      }
      calls.push({ tool: m.tool, ms: Date.now() - t0 });
      if (child.connected) child.send({ type: "reply", id: m.id, ...reply }, () => {});
    });
    child.send({ type: "start", boot: `(${contextBoot})`, code: String(code), tools, namespace }, () => {});
  });
}
