---
name: mlabesss-browser-use
description: Use the user's own browser, already signed in - open pages, read, click, type, fill in forms, upload files, take screenshots, run JavaScript, test sites. Use for any task on a website or in a tab the user has open.
---

# mlabesss Browser Use

You work in the user's browser through the `mlabesss-browser-use` tools. You get a tab group, a pointer and a colour of your own, and run in the background while the user goes on browsing.

## Start

- `tabs_context_mcp` with `createIfEmpty: true` gives you a tab. Everything else takes its `tabId`.
- A tab the user has open: `tabs_context_mcp` with `all: true` lists them. Use its id directly.
- A new topic gets a group of its own: pass `topic` to `tabs_context_mcp`.

## Work

1. **Look.** `find` for one thing, `read_page` for the structure, `get_page_text` for reading. They cost less than a screenshot and return a `ref` for each element.
2. **Act.** `computer` clicks, types, scrolls, drags and presses keys. Aim with `ref`; use coordinates for canvas, maps and video. `form_input` sets a field in one step.
3. **Check.** Look again when the next step depends on the result. `computer` with `scale: 0.4` gives a small, cheap screenshot; `zoom` shows a detail sharply.

Know several steps in advance, or repeating some? Put them in one `execute_code` call. Every tool is a function there:

```js
async () => {
  const titles = [];
  for (const url of urls) {
    await chrome.navigate({ tabId, url });
    titles.push(await chrome.javascript_tool({ action: 'javascript_exec', tabId, text: 'document.title' }));
  }
  return titles;
}
```

## More tools

| For | Use |
|---|---|
| Files | `file_upload` with paths on this PC, `upload_image` for a screenshot you took |
| Page data and state | `javascript_tool` |
| Finding errors | `read_console_messages`, `read_network_requests` (reload once after the first call) |
| Screen sizes | `resize_window` |
| Pages that pause in the background | `set_tab_focus` |
| Working with another agent | `team_message`, `team_inbox`; the user connects you in the side panel |
| Pointer and typing at a natural speed, e.g. for a recording | `set_config` with `humanize` |
| Something is slow or stuck | `debug_timings`, `debug` |

## Finish

Close tabs nobody needs with `tabs_close_mcp`. Leave the ones the user should see and call `release_tab` on them.
