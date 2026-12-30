<!-- Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later -->
# Workspace tools

The browser entry points for the studios and reviews, asset library and pixel
painter share `scripts/workspace/platform.js` and `shell.js`. The workspace
server bundles the platform in memory with Rolldown on first request. It serves
the result from the same origin. Restart the server after changing the platform
entry or its dependencies.

## Mount a tool

Register a tool in its own browser script. Add the script to the workspace
server's static file list and load it after the platform and before the page
entry point. For example, a tool can respond to selection changes without
importing the artist workspace.

```js
ContentForge.register('selection-summary', api => {
    api.root.textContent = 'No selection';
    api.on('selection:changed', ({count}) => {
        api.root.textContent = count ? count + ' selected' : 'No selection';
    });
});
```

Use `await ContentForge.mount('shell', root, {name})` at a page boundary or
`await api.mount('shell', root, {name})` within another tool. The shell reads
a direct `[data-bar]` child with a `.dock-buttons` container, a `[data-stage]`
and optional labelled `[data-dock]` panels named `left`, `right` and `bottom`.
Use `await shell.attach('selection-summary', 'right')` to fill a panel.
Use `shell.mount(id, element, props)` for a smaller attachment inside it.
The shell stores collapse state by name and slot. Hiding a panel preserves
its current selection and mounted tools.

Mounting resolves to the tool's return value when setup finishes. One
[Effection scope](https://frontside.com/effection/guides/v4/scope/) owns each
tool's task, child mounts and cleanup. Mounting on an occupied host halts
the previous task. Before replacing a page root, call
`await ContentForge.unmount(root)`. Mount children with `api.mount` so they
stop with their parent. Use `api.cleanup(fn)` to disconnect observers and
stop timers. Check `api.signal` after awaiting work that cannot be cancelled.

## Shared services

| API | Purpose |
| --- | --- |
| `api.root`, `api.find(selector)` | Query within this tool's mount point |
| `api.listen(node, type, fn)` | Bind a DOM listener for the tool's lifetime |
| `api.on(type, fn)`, `api.emit(type, detail)` | Receive or send a synchronous CustomEvent on the document's shared EventTarget |
| `api.request(path, body?)` | Fetch JSON with cancellation. A body selects POST |
| `api.texture(asset)`, `api.assetURL(asset)`, `api.paintURL(asset)` | Read a PNG or link to its source or editable copy using pack and target |
| `api.navigate(url, replace)` | Navigate, or update the current URL for filters when replace is true |
| `api.read(key)`, `api.write(key, string)` | Store small preferences under the tool ID in local storage |
| `api.loadDraft(key)`, `api.saveDraft(key, value)` | Persist structured data and typed arrays under the tool ID in IndexedDB |
| `api.yield()` | Give the browser a turn between batches of work |

Events stay in the current document. Links carry the pack and target across
page loads. The server checks identity and permissions for protected data.

| Event | Detail | Producer and consumer |
| --- | --- | --- |
| `pack:changed` | `{pack, open}` | Asset library updates world generation |
| `selection:changed` | `{count}` | Asset artist updates the shell |
| `paint:open` | `{pack, target}` | Asset artist asks the shell to open a copy |
| `layout:changed` | `{name, slot, hidden}` | Shell updates the painter's available space |

Run `npm test` and `npm run structure` for lifecycle and dependency checks.
Run `npm run workspace:browser-check`, `npm run workspace:journey-check`
and `npm run workspace:paint-check` for the browser journeys.
