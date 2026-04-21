# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **Chrome browser extension** (Manifest V3) that gamifies the [Revision Village](https://revisionvillage.com) learning platform by tracking study time, page visits, and unlocking achievements.

## Development Workflow

No build step — the extension runs as plain vanilla JavaScript. To develop:

1. Open `chrome://extensions` in Chrome
2. Enable "Developer mode"
3. Click "Load unpacked" and select this directory
4. After editing files, click the reload icon on the extension card

There are no npm packages, no bundler, no linter, and no test suite.

## Architecture

### Extension Components

| File | Role |
|------|------|
| `manifest.json` | Extension config — permissions, content script injection, popup |
| `background.js` | Service worker (minimal init only) |
| `content-script.js` | Injected on `revisionvillage.com` — all tracking and in-page UI |
| `popup.html` / `popup.js` | Popup shell and single-page router |
| `popup-state.js` | Chrome storage reads and helper formatters |
| `popup.css` | Glassmorphism dark-theme styles for the popup |
| `views/` | Pure functions returning HTML strings for each popup screen |

### Data Flow

All state lives in `chrome.storage.local` under the key `rv_gamifier_state`:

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

`content-script.js` writes state (flushed every 15 s and on page unload). `popup-state.js` reads state. The popup is read-only — it never writes.

### Content Script Behavior

- Tracks time only when the tab is visible (`visibilitychange` events)
- Unlocks "focus-milestone" achievements at every 5-minute interval of cumulative study time
- Queues achievement toast notifications and displays them sequentially
- Detects extension context invalidation (handles extension reloads gracefully)

### Popup Routing

`popup.js` implements a minimal client-side router: it loads state once, then swaps the `#app` container's innerHTML based on which view is active. Views (`views/*.js`) are pure functions that accept state and return an HTML string.

## Planned but Not Yet Implemented

- Ranks and skills systems (storage keys exist, no logic)
- Calendar / streak tracking
- Achievement types beyond `focus-milestone`
