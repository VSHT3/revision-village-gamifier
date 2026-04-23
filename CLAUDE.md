# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repo. And other AIs.

## Project Overview

**Chrome extension** (Manifest V3). Gamifies [Revision Village](https://revisionvillage.com) — tracks study time, page visits, unlocks achievements.

## Development Workflow

No build step. Plain vanilla JavaScript. User is aware on how to develop (save, refresh unpacked plugin, refresh page). No nede to remind, unless specifically asked. 

No npm, no bundler, no linter, no test suite.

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

`popup.js` — minimal client-side router. Loads state once, swaps `#app` container's innerHTML by active view. Views (`views/*.js`) — pure functions, accept state, return HTML string.

## Planned but Not Yet Implemented

- Ranks and skills systems (storage keys exist, no logic)
- Calendar / streak tracking
- Achievement types beyond `focus-milestone`
