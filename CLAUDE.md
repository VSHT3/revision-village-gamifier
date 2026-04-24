I'll compress directly without the script since it's reading from stdin. Here's the caveman-compressed version:

---

# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repo. And other AIs.

## Project Overview

**Chrome extension** (Manifest V3). Gamifies [Revision Village](https://revisionvillage.com) — tracks study time, page visits, unlocks achievements.

## Development Workflow

No build step. Plain vanilla JavaScript. User knows how to develop (save, reload unpacked extension, refresh page). No need to remind unless specifically asked.

No npm, no bundler, no linter, no test suite.

Load unpacked extension: open `chrome://extensions`, enable Developer mode, select this directory. Reload: click reload button on extension card after edits.

Validate manually: confirm no console errors, check `chrome.storage.local` updates when tracking runs, verify popup routes render correctly.

## Architecture

### Extension Components

| File | Role |
|------|------|
| `manifest.json` | Extension config — permissions, content script injection, popup |
| `background.js` | Service worker (minimal init only) |
| `content-script.js` | Injected on `revisionvillage.com` — all tracking and in-page UI |
| `popup.html` / `popup.js` | Popup shell and single-page router |
| `popup-state.js` | Chrome storage reads and helper formatters |
| `popup.css` | Glassmorphism dark-theme styles for popup |
| `views/` | Pure functions returning HTML strings for each popup screen |

Keep feature code close to relevant runtime surface: popup UI in `views/`, page instrumentation in `content-script.js`.

### Data Flow

All state in `chrome.storage.local` under key `rv_gamifier_state`:

```js
{
  version: 1,
  visitedPages: number,
  timeSpentMs: number,
  timeSpentSeconds: number,
  lastSeenAt: ISO string,
  achievements: [{ id, type, title, unlockedAt }],
  ranks: [],      // scaffolded, not implemented
  skills: []      // scaffolded, not implemented
}
```

`content-script.js` writes state (flush every 15 s + on page unload). `popup-state.js` reads state. Popup read-only — never writes.

### Content Script Behavior

- Tracks time only when tab visible (`visibilitychange` events)
- Unlocks "focus-milestone" achievements every 5-min interval of cumulative study time
- Queues achievement toast notifications, displays sequentially
- Detects extension context invalidation (handles reloads gracefully)

### Popup Routing

`popup.js` — minimal client-side router. Loads state once, swaps `#app` container innerHTML by active view. Views (`views/*.js`) — pure functions, accept state, return HTML string.

## Coding Style

- 2-space indentation, semicolons
- `camelCase` for variables, functions, state fields
- Descriptive file names matching runtime role (e.g. `time-spent.js`, `popup-state.js`)
- Popup view modules pure: accept state, return HTML string
- No formatter or linter — match surrounding code closely

## Git Workflow

- Branch: `git checkout -b feature-name`, make changes, commit, push, open PR on GitHub, merge on GitHub
- Keep `master` stable — new work on branches, not on `master` directly
- Prefer merging on GitHub unless work tiny and intentionally solo
- Do not commit generated output

## Security

Extension runs only on `revisionvillage.com`, uses `chrome.storage.local` under `rv_gamifier_state`. Don't broaden host permissions unless required. Popup stays read-only unless feature specifically needs writes.

## Planned but Not Yet Implemented

- Ranks and skills systems (storage keys exist, no logic)
- Calendar / streak tracking
- Achievement types beyond `focus-milestone`