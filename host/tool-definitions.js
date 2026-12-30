// Every browser tool: { name, description, paramShape }, where paramShape is the
// zod object literal that becomes the input schema. Shared by all servers.
//
// These texts are sent to the model with every session, so each word costs.
// Say what the model cannot guess; what holds for all tools is in the server
// instructions (codemode/common.js), not repeated here.

import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

const tabId = z.number().describe("Tab id from tabs_context_mcp.");
const ref = z.string().describe('Element from read_page or find, e.g. "ref_1".');
const point = z.array(z.number()).min(2).max(2);
const topic = z
  .string()
  .max(30)
  .optional()
  .describe('Only for a completely different task: a short name, e.g. "Flights". Opens a separate group for it. Leave out to stay in your group; "" goes back to the main one.');

export const TOOLS = [
  {
    name: "tabs_context_mcp",
    description:
      "List the tabs of your group with their ids. Call it once before the other browser tools. You keep one group for the whole conversation; go on using its tabs.",
    paramShape: {
      createIfEmpty: z.boolean().optional().describe("Open a group with an empty tab if you have none."),
      all: z.boolean().optional().describe("Also list the user's own open tabs. All tools work on them too, e.g. when the user says 'in my open tab'."),
      topic
    }
  },
  {
    name: "tabs_create_mcp",
    description: "Open a new empty tab in your group.",
    paramShape: { topic }
  },
  {
    name: "tabs_close_mcp",
    description: "Close tabs. (Navigating to about:blank would leave them open.)",
    paramShape: {
      tabId: z.number().optional().describe("One tab."),
      tabIds: z.array(z.number()).optional().describe("Several tabs, instead of tabId.")
    }
  },
  {
    name: "release_tab",
    description: "Call when your work on a tab is finished: removes your cursor and glow there. The tab stays open.",
    paramShape: { tabId }
  },
  {
    name: "navigate",
    description: "Open a URL, or go back or forward. Waits for the page to load, at most 10 s.",
    paramShape: {
      url: z.string().describe('URL, or "back" / "forward". https:// is added if missing; file: and chrome: work too.'),
      tabId
    }
  },
  {
    name: "computer",
    description:
      "Mouse, keyboard and screenshots. Coordinates are viewport pixels, the same as in a full-size screenshot. Click the centre of an element, or pass its ref instead: it is then scrolled into view first. `scroll` already returns a screenshot of the result.",
    paramShape: {
      action: z
        .enum(["left_click", "right_click", "double_click", "triple_click", "type", "screenshot", "wait", "scroll", "key", "left_click_drag", "zoom", "scroll_to", "hover"])
        .describe("`zoom` shows one region enlarged, for small text and icons. `scroll_to` brings a ref into view. `hover` opens tooltips and menus. The rest is what it says."),
      tabId,
      coordinate: point.optional().describe("[x, y] for clicks, hover and scroll; the end point for left_click_drag."),
      start_coordinate: point.optional().describe("[x, y] where left_click_drag starts."),
      ref: ref.optional().describe("Element from read_page or find, instead of coordinate."),
      text: z
        .string()
        .optional()
        .describe('For type: the text. For key: keys separated by spaces, combined with +, e.g. "ctrl+a Backspace" (cmd on Mac).'),
      modifiers: z.string().optional().describe('Keys held while clicking, e.g. "ctrl+shift".'),
      repeat: z.number().min(1).max(1000).optional().describe("How often to press the keys. Default 1."),
      scroll_direction: z.enum(["up", "down", "left", "right"]).optional(),
      scroll_amount: z.number().min(1).max(100).optional().describe("Wheel ticks of 100 px. Default 3."),
      duration: z.number().min(0).max(30).optional().describe("Seconds to wait."),
      region: z.array(z.number()).min(4).max(4).optional().describe("[x0, y0, x1, y1] for zoom."),
      scale: z
        .number()
        .min(0.2)
        .max(1)
        .optional()
        .describe("Size of the image from screenshot or scroll. 0.5 costs a quarter and is enough to check a result. Coordinates still count in full size."),
      save_to_disk: z.boolean().optional().describe("Also save the screenshot or zoom as a file and return its path.")
    }
  },
  {
    name: "find",
    description:
      'Search the page for elements by role, label or visible text, e.g. "search", "Add to cart". A plain, case-insensitive text match. Returns up to 20 with ref and coordinates.',
    paramShape: { query: z.string().describe("Text to look for."), tabId }
  },
  {
    name: "read_page",
    description:
      "The page as a tree of elements with roles, names and refs; for running text use get_page_text. Cut off at max_chars; then narrow it with filter, depth or ref_id.",
    paramShape: {
      tabId,
      filter: z.enum(["interactive", "all"]).optional().describe('"interactive": only links, buttons and fields, much shorter. Default "all".'),
      depth: z.number().optional().describe("How deep to go. Default 15."),
      ref_id: z.string().optional().describe("Only this element and what is inside it."),
      max_chars: z.number().optional().describe("Default 50000.")
    }
  },
  {
    name: "get_page_text",
    description: "The page's text without markup, the article or main part if there is one. For reading.",
    paramShape: { tabId, max_chars: z.number().optional().describe("Default 50000.") }
  },
  {
    name: "form_input",
    description: "Set a form field directly.",
    paramShape: {
      ref,
      value: z.union([z.string(), z.boolean(), z.number()]).describe("true/false for a checkbox, value or label for a select, otherwise the text."),
      tabId
    }
  },
  {
    name: "javascript_tool",
    description: "Run JavaScript in the page, with access to its DOM and variables. Returns the value of the last expression; promises are awaited.",
    paramShape: {
      action: z.literal("javascript_exec"),
      text: z.string().describe("The code. End with the expression you want, without `return`."),
      tabId
    }
  },
  {
    name: "file_upload",
    description:
      "Put local files into a file input, directly and without the system dialog a click would open.",
    paramShape: {
      paths: z.array(z.string()).describe("Absolute paths on this computer."),
      ref: z.string().describe('The <input type="file"> from read_page or find.'),
      tabId
    }
  },
  {
    name: "upload_image",
    description: "Put a screenshot you took into a file input.",
    paramShape: {
      imageId: z.string().describe("The ID that came with the screenshot."),
      tabId,
      ref: z.string().describe('The <input type="file"> from read_page or find.'),
      filename: z.string().optional().describe('Default "image.png".')
    }
  },
  {
    name: "read_console_messages",
    description: "Console output and errors of a tab.",
    paramShape: {
      tabId,
      pattern: z.string().optional().describe('Regex, e.g. "error|warning". Use one, consoles can be long.'),
      limit: z.number().optional().describe("Default 100."),
      onlyErrors: z.boolean().optional(),
      clear: z.boolean().optional().describe("Empty the log after reading.")
    }
  },
  {
    name: "read_network_requests",
    description: "Requests a tab made, with method, URL and status. Logging starts with the first call, so reload to see everything.",
    paramShape: {
      tabId,
      urlPattern: z.string().optional().describe('Only URLs containing this, e.g. "/api/".'),
      limit: z.number().optional().describe("Default 100."),
      clear: z.boolean().optional().describe("Empty the log after reading.")
    }
  },
  {
    name: "resize_window",
    description: "Resize the browser window of a tab, e.g. to test a responsive layout.",
    paramShape: { width: z.number(), height: z.number(), tabId }
  },
  {
    name: "set_tab_focus",
    description:
      "Bring a tab into view for the user: when they want to see it, or the page only runs while visible (e.g. video). All other tools work in the background.",
    paramShape: {
      tabId,
      focus_window: z.boolean().optional().describe("Also bring the browser window to the front of the screen.")
    }
  },
  {
    name: "team_message",
    description:
      "Send a short note to another AI in this browser that the user connected to you, e.g. to say what you take on. Replies arrive with your next tool result.",
    paramShape: {
      to: z.string().describe('Its group name from tabs_context_mcp, e.g. "Codex 2".'),
      text: z.string().max(2000)
    }
  },
  {
    name: "team_inbox",
    description: "Read new notes from other AIs or the user. They also arrive with any tool result.",
    paramShape: {}
  },
  {
    name: "update_plan",
    description: "Show the user a plan: which sites and what you will do. Optional.",
    paramShape: {
      domains: z.array(z.string()).describe('e.g. ["github.com"]'),
      approach: z.array(z.string()).describe("3-7 short points: outcomes, not technique.")
    }
  },
  {
    name: "switch_browser",
    description:
      "Hand over to another browser that has this extension enabled (ask the user to enable it first). Releases this one for about 15 s; check with tabs_context_mcp which is active.",
    paramShape: {}
  },
  {
    name: "get_config",
    description: "Read the extension's settings and what each one does, e.g. human-like input.",
    paramShape: { tabId: z.number().optional().describe("Also show what applies to this tab.") }
  },
  {
    name: "set_config",
    description: "Change a setting listed by get_config. It stays until changed again.",
    paramShape: {
      key: z.string(),
      value: z.union([z.boolean(), z.number(), z.string(), z.null()]).describe("null resets it."),
      tabId: z.number().optional().describe("Only for this tab, instead of all.")
    }
  },
  {
    name: "debug",
    description:
      "What the extension really did, for when a result looks wrong: arguments, what each click landed on, browser commands with durations, failed inputs.",
    paramShape: {
      limit: z.number().optional().describe("Default 100, at most 1000."),
      kind: z.enum(["tool", "cdp", "input", "hit", "port"]).optional().describe("hit: what a click landed on. port: connection."),
      filter: z.string().optional().describe('Regex, e.g. "WARNING".'),
      tabId: z.number().optional(),
      since_ms: z.number().optional().describe("Only the last N milliseconds."),
      clear: z.boolean().optional().describe("Empty it after reading.")
    }
  },
  {
    name: "debug_timings",
    description: "How long each recent tool call took, and the state of your tabs. For finding slowness.",
    paramShape: {
      limit: z.number().optional().describe("Default 200, at most 600."),
      clear: z.boolean().optional().describe("Empty it after reading.")
    }
  },
  {
    name: "retranscribe_recording",
    description: "Redo the transcript of the most recent recording, e.g. after it failed. Replaces the old one.",
    paramShape: { recording_id: z.string() }
  }
];

function toolInputJsonSchema(tool) {
  const schema = zodToJsonSchema(z.object(tool.paramShape), {
    target: "openApi3",
    $refStrategy: "none"
  });
  delete schema.$schema;
  return schema;
}

export function toolsAsJsonSchemaList() {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: toolInputJsonSchema(t)
  }));
}

function tsType(schema) {
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join("|");
  if (schema.anyOf) return schema.anyOf.map(tsType).join("|");
  if (schema.type === "array") return `${tsType(schema.items)}[]`;
  if (schema.type === "object") return tsFields(schema);
  return schema.type ?? "any";
}

function tsFields({ properties = {}, required = [] }) {
  const fields = Object.entries(properties).map(([k, v]) => `${k}${required.includes(k) ? "" : "?"}: ${tsType(v)}`);
  return fields.length ? `{ ${fields.join(", ")} }` : "";
}

/**
 * The functions available inside execute_code, one line each. With `describe`,
 * for a client that does not see the tools themselves, their texts as well.
 */
export function generateTsApi(tools, namespace, { describe = false } = {}) {
  return tools
    .map((t) => {
      const line = `${namespace}.${t.name}(${tsFields(t.inputSchema)})`;
      if (!describe) return line;
      const params = Object.entries(t.inputSchema.properties ?? {}).filter(([k, v]) => v.description && k !== "tabId");
      return [`// ${t.description}`, ...params.map(([k, v]) => `//   ${k}: ${v.description}`), line].join("\n");
    })
    .join("\n");
}
