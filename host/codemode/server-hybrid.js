#!/usr/bin/env node
// The MCP server every AI starts (through launcher.js): all browser tools
// directly, plus execute_code to run several of them in one round trip.

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";

import {
  connectUpstream,
  makeExecuteCode,
  buildExecuteCodeDescription,
  installCleanup,
  SERVER_INSTRUCTIONS
} from "./common.js";
import { generateTsApi } from "../tool-definitions.js";
import { onRecordingEvent, setClientName } from "../tool-runtime.js";

const NAMESPACE = "chrome";

// Imitation-learning recorder: how to confirm a recording_complete event. How to
// read the bundle is in the SCHEMA_v0.md inside it, not here.
const RECORDER_INSTRUCTIONS = `

Recordings: when the operator finishes recording a browser task, a one-way event arrives as <channel event="recording_complete" recording_id="..." path="...">. Call recording_ack with that id at once, then read SCHEMA_v0.md in that path before trace.json, and use the recording for what the operator asked. If they asked for nothing yet, acknowledge and wait.`;

const EXTRA_TOOLS = [
  {
    name: "recording_ack",
    description: "Confirm a recording_complete event. Call it as soon as one arrives.",
    inputSchema: {
      type: "object",
      properties: { recording_id: { type: "string", description: "The id from the event." } },
      required: ["recording_id"],
      additionalProperties: false
    }
  }
];

async function main() {
  const { client: upstream, tools } = await connectUpstream();
  const executeCode = makeExecuteCode({ upstream, tools, namespace: NAMESPACE });
  const allTools = [
    ...tools,
    {
      name: "execute_code",
      // Only signatures: the tools themselves are described right next to this one.
      description: buildExecuteCodeDescription({ apiBlock: generateTsApi(tools, NAMESPACE), namespace: NAMESPACE }),
      inputSchema: {
        type: "object",
        properties: { code: { type: "string", description: "async () => { ... }" } },
        required: ["code"],
        additionalProperties: false
      }
    },
    ...EXTRA_TOOLS
  ];

  installCleanup(upstream);

  const server = new Server(
    { name: "mlabesss-browser-use", version: "1.0.0" },
    {
      capabilities: {
        tools: {},
        // Makes this server a Claude Code channel, so recording_complete events
        // reach the live session. Without channels the notification is dropped.
        experimental: { "claude/channel": {} }
      },
      instructions: SERVER_INSTRUCTIONS + RECORDER_INSTRUCTIONS
    }
  );

  // The recording is already on disk when this fires; delivery is best effort.
  onRecordingEvent((msg) => {
    const meta = {
      event: "recording_complete",
      recording_id: String(msg.recording_id ?? ""),
      path: String(msg.path ?? ""),
      schema: String(msg.schema ?? "v0"),
      // "ok", or why the narration track is empty or incomplete.
      transcript_status: String(msg.transcript_status ?? "ok")
    };
    const content =
      typeof msg.summary === "string" && msg.summary
        ? msg.summary
        : `A browser recording is ready at ${meta.path}.`;
    server
      .notification({ method: "notifications/claude/channel", params: { content, meta } })
      .catch(() => {});
  });

  // Name the session's tab group after the client (Claude, Codex, ...).
  server.oninitialized = () => setClientName(server.getClientVersion()?.name);

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allTools }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    if (name === "execute_code") return executeCode(args.code ?? "");
    if (name === "recording_ack") {
      // The extension shows "delivered". The recording is saved either way, so a
      // browser that cannot be reached is not an error here.
      const recording_id = String(args.recording_id ?? "");
      await upstream.callTool({ name, arguments: { recording_id } });
      return { content: [{ type: "text", text: `Acknowledged recording ${recording_id}.` }] };
    }
    return upstream.callTool({ name, arguments: args });
  });

  await server.connect(new StdioServerTransport());
}

main().catch((err) => {
  process.stderr.write(`[codemode-hybrid] fatal: ${err?.stack ?? err}\n`);
  process.exit(1);
});
