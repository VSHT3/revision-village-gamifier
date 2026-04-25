# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Chrome extension (Manifest V3). Gamifies [Revision Village](https://revisionvillage.com) — tracks study time, question completions, XP, levels, achievements, and streaks.

## Build

```bash
npm run build   # bundle src/content/index.js → dist/content-script.js
npm run watch   # same, rebuild on file change
```

Bundler: esbuild. Output: IIFE, chrome112 target. After build, reload the unpacked extension at `chrome://extensions`.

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
  profile: { name, titleOverride },
  ranks: [], skills: []   // scaffolded, not implemented
}
```

Content script writes state (flush every 15s + on page unload/hide). `popup-state.js` reads state. Popup is read-only except clearing `levelUpPending`.

### Key Behaviors

**Time tracking:** Pauses when tab hidden (`visibilitychange`). Flushes on `pagehide`/`beforeunload`. `updateTimeSpent` checks milestone thresholds and queues achievement toasts.

**Question tracking:** `MutationObserver` + 2s poll + click capture on `[data-analytics-name="toggleQuestionCompletion"]`. Detects toggle from incomplete→complete, shows difficulty popup after 220ms debounce.

**XP/leveling:** `calcXP(difficulty, understood, firstTry, streak)` → `awardXP` → `onLevelUp` if level increased. Level-up: always sets `levelUpPending` (popup pulses badge next open); every 5 levels shows fullscreen overlay with tier-scaled particles.

**Achievement toasts:** Queued via `achievementToastQueue`. `pumpAchievementToastQueue` gates on `isDifficultyPopupActive()` — toasts wait until difficulty popup closes.

**Welcome screen:** Shows once per `initialize()` call (not per session). "Disable for this session" sets `sessionStorage["rv_gamifier_disabled"]` → `initialize()` exits immediately on subsequent page loads in same tab.

**CSS injection:** `attachGlassToastStyles()` is idempotent (guards on `#rv-gamifier-panel-style`). Call it before any UI mount. All in-page styles live here — do not inject styles elsewhere.

### Popup Architecture

`popup.js` — minimal router. Loads state once via `RVPopupState.loadState()`, swaps `#app` innerHTML on route change. `patchMainView` does surgical DOM updates to avoid full re-renders on live storage changes. `needsFullRerender` triggers full re-render on level/achievement changes. `triggerLevelUpBadgePulse` fires on load and every `applyStateChange` if `levelUpPending` is set.

### Dependency Rules

- `ui/*` modules must not import from `tracking/*` or `gamification/*`
- `gamification/achievements.js` may import `isDifficultyPopupActive()` from `ui/difficulty-popup.js` (read-only getter — not circular)
- `ui/difficulty-popup.js` takes `saveDifficultyRating` and `onAfterDismiss` as call-time parameters (injected from `index.js`) — avoids circular imports
- `index.js` is the only file that wires everything together

## Coding Style

- 2-space indentation, semicolons, `camelCase`
- Popup view modules (`views/*.js`): pure functions, `(state, opts?) → HTML string`
- No formatter or linter — match surrounding code exactly

## Git Workflow

- Feature branches → PR on GitHub → merge on GitHub
- `main` branch stays stable
- `dist/content-script.js` IS committed (extension loads it directly)
- `node_modules/` is not committed

## Security

Extension matches only `*://*.revisionvillage.com/*`. Storage key is `rv_gamifier_state`. Popup stays read-only. Don't broaden host permissions without strong reason.

## Planned / Scaffolded but Not Implemented

- Ranks and skills systems (`ranks`, `skills` keys exist in state)
- Achievement types beyond `focus-milestone`
