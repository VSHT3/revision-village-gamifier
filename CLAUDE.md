# CLAUDE.md

Guidance for Claude Code working in this repo.

## Project Overview

Chrome extension (Manifest V3). Gamifies [Revision Village](https://revisionvillage.com) — tracks study time, question completions, XP, levels, achievements, streaks.

## Build

```bash
npm run build   # bundle src/content/index.js → dist/content-script.js
npm run watch   # same, rebuild on file change
```

Bundler: esbuild. Output: IIFE, chrome112 target. After build, reload unpacked extension at `chrome://extensions`.

No linter, no test suite. Validate manually: no console errors, `chrome.storage.local` updates, popup routes render, welcome screen and popups appear.

## Architecture

### Extension Components

| File/Dir | Role |
|----------|------|
| `manifest.json` | Permissions, content script (`dist/content-script.js`), popup |
| `background.js` | Service worker — minimal init only |
| `src/content/` | Content script source modules (see below) |
| `dist/content-script.js` | Built output injected into revisionvillage.com pages |
| `popup.html` / `popup.js` | Popup shell and client-side router |
| `popup-state.js` | `chrome.storage.local` reads + helper formatters for popup |
| `popup.css` | Glassmorphism dark-theme styles for popup |
| `views/` | Pure functions `(state, opts?) → HTML string` for each popup screen |
| `pages/` | Standalone extension pages (`options.html`, `shop.html`) that reuse `popup-state.js` + shared visual primitives |

### Content Script Module Tree

```
src/content/
├── index.js                    # initialize() + stopTracking — entry point only
├── constants.js                # RV_STORAGE_KEY, intervals, MAX_LEVEL, selectors
├── utils/
│   ├── errors.js               # isInvalidatedError(), stopTrackingOnContextLoss()
│   └── url.js                  # isRevisionVillagePage(), getLeafPath(), parseAnalyticsAttrs()
├── state/
│   ├── schema.js               # defaultState(), normalizeState(), syncStateInPlace()
│   └── storage.js              # loadState(), saveState() — chrome.storage.local
├── tracking/
│   ├── streak.js               # updateStreak()
│   ├── time.js                 # updateTimeSpent() — 15s flush + milestone checks
│   └── questions.js            # syncQuestionProgress(), attachToggleClickListeners(), snapshots
├── gamification/
│   ├── xp.js                   # xpForLevel(), calcXP(), isMaxXP(), awardXP(), saveDifficultyRating()
│   ├── achievements.js         # renderAchievementPanel(), pumpAchievementToastQueue(), getMilestoneCount()
│   └── levelup.js              # onLevelUp(), pulseLevelBadge(), getLevelUpTier(), showLevelUpOverlay()
└── ui/
    ├── styles.js               # attachGlassToastStyles() — single CSS injection, all in-page styles
    ├── toast.js                # buildGlassToast(), mountGlassToast()
    ├── badge.js                # renderBadge() — "RV Gamifier active" fixed badge
    ├── difficulty-popup.js     # buildDifficultyPopup(), mountDifficultyPopup(), showDifficultyPopup(), isDifficultyPopupActive()
    └── welcome/
        ├── index.js            # buildWelcomeScreen(), mountWelcomeScreen() — returns dismiss fn
        └── helpers.js          # timeSince(), formatTimeWc(), getTopSubject(), WC_DEER
```

### Data Flow

Single source of truth: `chrome.storage.local["rv_gamifier_state"]`.

```js
{
  version, visitedPages, timeSpentMs, timeSpentSeconds, lastSeenAt,
  achievements: [{ id, type, title, unlockedAt }],
  progression: { level, xp, progressPercent },
  streak: { currentStreak, lastStreakDate, longestStreak },
  pageTime: { [leafPath]: ms },
  pageQuestionProgress: { [leafPath]: { completed, total, updatedAt } },
  questionDifficulty: { [questionKey]: { rating, understood, firstTry, xp, ratedAt } },
  levelUpPending: bool,   // set by awardXP, cleared by popup after badge pulse
  economy: { braincells }, // +1 BC per level gained
  inventory: { questionStreakShields },
  profile: { name, titleOverride },
  ranks: [], skills: []   // scaffolded, not implemented
}
```

Content script writes state (flush every 15s + on page unload/hide). `popup-state.js` reads state. Popup and standalone extension pages stay read-only except options/testing controls and clearing `levelUpPending`.

### Key Behaviors

**Time tracking:** Pauses on tab hidden (`visibilitychange`). Flushes on `pagehide`/`beforeunload`. `updateTimeSpent` checks milestone thresholds, queues achievement toasts.

**Question tracking:** `MutationObserver` + 2s poll + click capture on `[data-analytics-name="toggleQuestionCompletion"]`. Detects toggle incomplete→complete, shows difficulty popup after 220ms debounce.

**XP/leveling:** `calcXP(difficulty, understood, firstTry, streak)` → `awardXP` → `onLevelUp` if level increased. Level-up: always sets `levelUpPending` (popup pulses badge next open); every 5 levels shows fullscreen overlay with tier-scaled particles.

**Achievement toasts:** Queued via `achievementToastQueue`. `pumpAchievementToastQueue` gates on `isDifficultyPopupActive()` — toasts wait until difficulty popup closes.

**Welcome screen:** Shows once per `initialize()` call (not per session). "Disable for this session" sets `sessionStorage["rv_gamifier_disabled"]` → `initialize()` exits immediately on subsequent page loads in same tab.

**CSS injection:** `attachGlassToastStyles()` idempotent (guards on `#rv-gamifier-panel-style`). Call before any UI mount. All in-page styles live here — don't inject styles elsewhere.

### Popup Architecture

`popup.js` — minimal router. Loads state once via `RVPopupState.loadState()`, swaps `#app` innerHTML on route change. `patchMainView` does surgical DOM updates to avoid full re-renders on live storage changes. `needsFullRerender` triggers full re-render on level/achievement changes. `triggerLevelUpBadgePulse` fires on load and every `applyStateChange` if `levelUpPending` set. Main-menu actions may also open standalone extension pages under `pages/` for wider layouts.

### Dependency Rules

- `ui/*` must not import from `tracking/*` or `gamification/*`
- `gamification/achievements.js` may import `isDifficultyPopupActive()` from `ui/difficulty-popup.js` (read-only getter — not circular)
- `ui/difficulty-popup.js` takes `saveDifficultyRating` and `onAfterDismiss` as call-time params (injected from `index.js`) — avoids circular imports
- `index.js` only file that wires everything together

## Coding Style

- 2-space indent, semicolons, `camelCase`
- Popup view modules (`views/*.js`): pure functions, `(state, opts?) → HTML string`
- No formatter/linter — match surrounding code exactly

## Git Workflow

- Feature branches → PR on GitHub → merge on GitHub
- `main` stays stable
- `dist/content-script.js` IS committed (extension loads it directly)
- `node_modules/` not committed

## Security

Extension matches only `*://*.revisionvillage.com/*`. Storage key: `rv_gamifier_state`. Popup stays read-only. Don't broaden host permissions without strong reason.

## Planned / Scaffolded but Not Implemented

- Ranks and skills systems (`ranks`, `skills` keys exist in state)
- Achievement types beyond `focus-milestone`
