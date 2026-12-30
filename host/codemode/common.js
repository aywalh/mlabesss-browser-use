// The part of server-hybrid.js that is not about the connection: the tools, their texts, and running code in the sandbox.

import { watchParent } from "../parent-watch.js";
import {
  init as runtimeInit,
  callTool as runtimeCallTool,
  shutdown as runtimeShutdown
} from "../tool-runtime.js";
import { toolsAsJsonSchemaList } from "../tool-definitions.js";
import { runCode } from "./sandbox.js";

export async function connectUpstream() {
  await runtimeInit();
  return {
    client: {
      callTool: ({ name, arguments: args }) => runtimeCallTool(name, args),
      close: () => runtimeShutdown()
    },
    tools: toolsAsJsonSchemaList()
  };
}

function extractText(result) {
  const blocks = result?.content;
  if (!Array.isArray(blocks)) return null;
  return blocks
    .filter((b) => b?.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n") || null;
}

// Try to parse `text` as JSON, including the common case where the upstream
// tool emits a JSON object/array followed by a human-readable trailing
// section. Returns { value, trailing } or null when no JSON was found.
function parseLeadingJson(text) {
  if (typeof text !== "string" || text.length === 0) return null;
  // Skip leading whitespace.
  let i = 0;
  while (i < text.length && /\s/.test(text[i])) i++;
  const first = text[i];
  if (first !== "{" && first !== "[") return null;
  const close = first === "{" ? "}" : "]";
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (escape) { escape = false; continue; }
    if (c === "\\" && inString) { escape = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (c === first) depth++;
    else if (c === close) {
      depth--;
      if (depth === 0) {
        const candidate = text.slice(i, j + 1);
        try {
          const value = JSON.parse(candidate);
          const trailing = text.slice(j + 1).trim();
          return { value, trailing };
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// Collapse an MCP CallToolResult envelope into the most useful shape for
// sandbox code. Single text block → the parsed JSON if the text is or
// starts with JSON (trailing human-readable text is preserved as `_text`
// only when the JSON value is an object), otherwise the raw string.
// Multiple blocks → an array. Image and resource blocks become opaque
// markers since their content isn't visible from inside execute_code.
function unwrapMcpResult(result) {
  const blocks = result?.content;
  if (!Array.isArray(blocks)) return result;
  if (blocks.length === 1 && blocks[0]?.type === "text") {
    const t = blocks[0].text;
    const parsed = parseLeadingJson(t);
    if (parsed) {
      if (parsed.trailing && typeof parsed.value === "object" && parsed.value !== null && !Array.isArray(parsed.value)) {
        return { ...parsed.value, _text: parsed.trailing };
      }
      return parsed.value;
    }
    return t;
  }
  return blocks.map((b) => {
    if (b?.type === "text") {
      const parsed = parseLeadingJson(b.text);
      return { type: "text", value: parsed ? parsed.value : b.text };
    }
    if (b?.type === "image") {
      return {
        type: "image",
        mimeType: b.mimeType,
        note: "image data not visible from inside execute_code"
      };
    }
    if (b?.type === "resource") {
      return { type: "resource", uri: b.resource?.uri };
    }
    return b;
  });
}

// The execute_code handler: code in, MCP result out.
export function makeExecuteCode({ upstream, tools, namespace }) {
  const names = tools.map((t) => t.name);
  const callTool = async (name, args) => {
    const result = await upstream.callTool({ name, arguments: args });
    if (result?.isError) throw new Error(extractText(result) ?? `tool ${name} errored`);
    // Its text is the value as JSON, so 5 and "abc" arrive as themselves too.
    if (name === "javascript_tool") try { return JSON.parse(extractText(result)); } catch {}
    return unwrapMcpResult(result);
  };
  return async (code) => packExecuteResult(await runCode({ code, tools: names, namespace, callTool }));
}

// Sent to the model with every session, so every word costs. What it has to
// achieve: the model knows whose browser this is, and thinks of execute_code
// at the moment it is about to repeat itself.
export const SERVER_INSTRUCTIONS = `mlabesss Browser Use works in the user's own browser, where they are already signed in.

Start with tabs_context_mcp to get tab ids. You work in your own tab group, in the background, while the user goes on browsing. When the task is about a tab the user has open, list those with all: true and use it directly.

Normally act one step at a time and look at the page when the next step depends on it. To save turns: read_page, find and get_page_text are cheaper than screenshots when you need text or a target, and a \`ref\` from them is safer to click than coordinates.

execute_code runs JavaScript in which every tool is a function (\`chrome.navigate(...)\`, \`chrome.computer(...)\`). As soon as you are about to repeat steps you already did by hand once, or know several steps in advance, do them in one execute_code call instead, then verify the result. If a batch goes wrong, step by hand to find where.`;

export function buildExecuteCodeDescription({ apiBlock, namespace, extraNotes = "" }) {
  return `Run several browser steps in one call: JavaScript in which every tool is a function on \`${namespace}\`. Best for repeating a flow you already did once by hand, and for loops and scraping.
- Write one async arrow function and return what you need to see: \`async () => { const hits = await ${namespace}.find({ query: "Next", tabId: 1 }); return hits; }\`. No TypeScript.
- Each call resolves to that tool's plain result: parsed JSON where the tool returns JSON (javascript_tool gives the value itself), otherwise its text. A failed call throws or returns a text saying so.
- Prefer waiting for a condition (poll with javascript_tool) over a fixed \`computer\` wait. Stop at the first step that depends on how the page looks: images are not visible in here.
- Use the tools for everything outside the code: navigate and javascript_tool for the web, file_upload for files.${extraNotes}

${apiBlock}`;
}

export function packExecuteResult({ result, error, logs, latencyMs, calls }) {
  const lines = [];
  if (calls?.length) {
    const byTool = new Map();
    for (const c of calls) {
      const t = byTool.get(c.tool) ?? { n: 0, ms: 0 };
      t.n++;
      t.ms += c.ms;
      byTool.set(c.tool, t);
    }
    lines.push(`${latencyMs}ms, calls: ${[...byTool].map(([tool, t]) => `${tool}${t.n > 1 ? ` x${t.n}` : ""} (${t.ms}ms)`).join(", ")}`);
  }
  if (error) lines.push(`Error: ${error.replace(/^Error: /, "")}`);
  if (logs?.length) lines.push("Logs:", ...logs);
  if (!error) lines.push("Result:", typeof result === "string" ? result : String(JSON.stringify(result)));
  return { content: [{ type: "text", text: lines.join("\n") }], isError: !!error };
}

export function installCleanup(upstream) {
  const stop = () => {
    try { upstream.close(); } catch {}
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  // The client closing the pipe is the normal end. When EOF never comes because
  // someone else holds a copy of the write end, watch the parent directly.
  process.stdin.on("end", stop);
  watchParent(stop);
}
