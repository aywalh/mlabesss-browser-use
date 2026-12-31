<picture>
  <source media="(max-width: 600px)" srcset="docs/hero-small.svg">
  <img src="docs/hero.svg" width="838" alt="mlabesss Browser Use: a stack of folders, one for you and one for each agent working in your browser">
</picture>

**Your agents work in your browser, each in its own tabs, while you go on browsing.** They are signed in wherever you are. For Claude Code, Codex and any other MCP client.

<picture>
  <source media="(max-width: 600px) and (prefers-reduced-motion: reduce)" srcset="docs/demo-small-still.webp">
  <source media="(max-width: 600px)" srcset="docs/demo-small.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/demo-still.webp">
  <img src="docs/demo.webp" width="838" alt="Recording: Claude searches a flight in one tab while Codex fills a shopping cart in another, each with its own pointer and colour">
</picture>

<sub>A real recording on two sample pages. Both agents work at the same moment.</sub>

<h3><picture><source media="(max-width: 600px)" srcset="docs/h-install-small.png"><img src="docs/h-install.png" width="838" alt="Install"></picture></h3>

You need [Node.js](https://nodejs.org) 20 or newer and Chrome, Brave, Edge or another Chromium browser.

```
git clone https://github.com/aywalh/mlabesss-browser-use
cd mlabesss-browser-use
node setup.mjs
```

Then once in your browser: open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and pick the `extension` folder.

Start a new chat and say what you want:

> Find the cheapest direct flight to Lisbon on Friday and leave the tab open.

<details>
<summary>Other MCP clients, updating, removing</summary>

**Other MCP clients:** add a server with the command `node` and the full path to `host/launcher.js`.

```json
{ "mcpServers": { "mlabesss-browser-use": { "command": "node", "args": ["/full/path/to/mlabesss-browser-use/host/launcher.js"] } } }
```

**Update:** when a new version is out, the icon shows an arrow and the side panel has a button for it. One click is enough. By hand: `node setup.mjs --update`, then press reload on the extension.

**Remove:** `node setup.mjs --uninstall`, then remove the extension.

**The bar at the top:** while an agent works, the browser says that the extension is debugging it. That is how it clicks and types.

**System:** built on Windows. macOS and Linux run the same code. If something is off there, [tell me](https://github.com/aywalh/mlabesss-browser-use/issues).

</details>

<h3><picture><source media="(max-width: 600px)" srcset="docs/h-can-small.png"><img src="docs/h-can.png" width="838" alt="What it can do"></picture></h3>

- **It does what you tell it.** No list of blocked sites and no extra questions in between. Your agent's own settings still apply.
- **It uses the tabs you have open.** "Fill in the form I'm looking at" works.
- **Several agents at once.** Each gets a tab group, a pointer and a glow in its own colour. They don't get in each other's way, and you can let them help each other in the side panel.
- **It stays in the background.** Your mouse, your keyboard and your current tab remain yours.
- **Many steps in one go.** Agents can write a short script instead of clicking one by one, which saves time and tokens.
- **It runs on your PC.** The extension talks to a local service with a key made for you. What your agent reads goes to your agent. The one exception is yours to switch on: with your own OpenAI key, the voice in a recorded task is turned into text there. Once a day the extension asks GitHub for the newest version number.

<h3><picture><source media="(max-width: 600px)" srcset="docs/h-tools-small.png"><img src="docs/h-tools.png" width="838" alt="All tools"></picture></h3>

| | |
|---|---|
| **Tabs** | `tabs_context_mcp` `tabs_create_mcp` `tabs_close_mcp` `release_tab` `set_tab_focus` `resize_window` `switch_browser` |
| **See** | `find` `read_page` `get_page_text` and screenshots with `computer` |
| **Act** | `computer` (click, type, keys, scroll, drag, hover, zoom) `navigate` `form_input` `file_upload` `upload_image` |
| **Code** | `execute_code` `javascript_tool` |
| **Debug** | `read_console_messages` `read_network_requests` `debug` `debug_timings` |
| **Team** | `team_message` `team_inbox` `update_plan` |
| **Settings and recordings** | `get_config` `set_config` `recording_ack` `retranscribe_recording` |

How an agent uses them is in [skill/SKILL.md](skill/SKILL.md). `setup.mjs` adds it for Claude Code and Codex.

<h3><picture><source media="(max-width: 600px)" srcset="docs/h-how-small.png"><img src="docs/h-how.png" width="838" alt="How it works"></picture></h3>

```
Claude Code ─ launcher ─┐
                        ├─ broker on 127.0.0.1 ─ extension ─ your tabs
Codex ─────── launcher ─┘
```

Each agent starts a launcher. The first one opens the broker, the others join it, and if it closes another takes over. The extension works the pages through Chrome's own debugger interface, the same one the developer tools use. Clicks and keys arrive like real ones, even in tabs you can't see.

Tests: `npm test --prefix host`

<h3><picture><source media="(max-width: 600px)" srcset="docs/h-credits-small.png"><img src="docs/h-credits.png" width="838" alt="Credits and license"></picture></h3>

Built on [open-claude-in-chrome](https://github.com/noemica-io/open-claude-in-chrome) by noemica-io. Its [license](LICENSE), PolyForm Noncommercial 1.0.0, applies here too: use it, change it and share it for anything that isn't commercial. Parts by others are listed in [THIRD-PARTY.md](THIRD-PARTY.md).

Made by [aywalh](https://github.com/aywalh) · [Report a bug](https://github.com/aywalh/mlabesss-browser-use/issues) · [What's new](CHANGELOG.md) · See also [mlabesss Computer Use](https://github.com/aywalh/mlabesss-computer-use) for Windows apps
