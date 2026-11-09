# Revision Village Progress Gamifier

Chrome extension (Manifest V3) that layers XP, ranks, streaks, subtopic mastery and study-time
tracking on top of [Revision Village](https://www.revisionvillage.com) — RV itself has no points,
levels, streaks or goals. Everything the extension stores stays on your machine.

Scope: Revision Village's IB courses (IB Math, Physics, Chemistry, Biology, Economics, …). RV does
not host IGCSE/GCSE/A-Level content, and neither does this extension.

## What it does

**XP from RV's own data.** Every question RV publishes carries a difficulty (`value` 0–100 plus an
`easy|medium|hard` tier) and a `maximumMark`. Completion XP is
`round(difficultyPoints × markFactor)` (min 1), where `markFactor = clamp(0.75 + maximumMark/16,
0.75, 1.5)` — a 4-mark question is neutral, a 1-mark question is worth less, a 12-mark question
caps at 1.5×. When RV exposes no difficulty, your own 0–5 rating (×20) is used, and failing that a
flat 20 points.

**Rating popup.** Ticking RV's *Complete* button awards the base XP immediately and opens a small
in-page card ("How did it go?") asking **Got it first try?** and **Understood it?**, with a live XP
preview and a 0–5 difficulty slider for questions RV did not label. Multipliers: first try ×1.5,
not understood ×0.5, question streak ×(1 + 0.1 · streak), daily streak ×(1 + 0.1 · streak), product
capped at 3×. Skipping the card keeps the base XP. Popups queue, so fast completions are never
dropped.

**Levels and ranks.** Levels 1–50 (100 XP for level 1→2, rising to 1060 for 49→50). Ranks are
derived from the level: Bronze 1–9, Silver 10–19, Gold 20–29, Platinum 30–39, Diamond 40–49,
Grandmaster 50. Each level gained plays a level-up effect in the page (full-screen overlay every
5 levels) and mints **1 braincell**.

**Subtopic skills / mastery.** Page context comes from RV's `__NEXT_DATA__` syllabus tree
(subject, topic, subtopic names and the subtopic's question count), so the side panel's *Skills*
screen shows real per-subtopic bars ("23 / 59"), weakest first, keyed per subject — AA SL and AA HL
never collide.

**Daily goal and daily streak.** A configurable goal (default 5 questions/day, 1–100 in Options)
drives the ring on the main screen. Completing at least one question on consecutive calendar days
builds the daily streak (current + longest); per-day question/XP/time counters are kept for the
last 60 days.

**Question streak, shields and braincells.** Consecutive questions answered *first try* build the
question streak (current + best). A wrong-first-try rating, or leaving the page mid-run, breaks it
— unless you hold a **Question Streak Shield**, which is consumed automatically instead. Shields
are bought with braincells (2 BC each) on the shop page; the other catalog entries are explicitly
marked *Coming soon* and cannot be bought.

**Achievements.** A fixed catalog unlocked at most once each: questions completed (1/10/50/100/
250/500/1000), daily streak (3/7/14/30/100), question streak (5/10/25), hard-difficulty questions
(10/50), no-calculator questions (25/100), levels (5/10/20/30/40/50), clearing every question in a
subtopic, and daily-goal achievements (first goal met, 7 days in a row). Unlocks are announced as
in-page toasts, which politely wait until the rating card is closed.

**Study time, idle-aware.** Time accrues only while the tab is visible *and* within 5 minutes of
real input (keydown / pointerdown / scroll / wheel); sleep and suspended-timer gaps are clamped, so
an overnight tab adds nothing. Every 5 accumulated minutes is a "focus milestone". Time is flushed
to the background every 15 s and on page hide. Options can add a manual session (1–600 minutes) for
offline study.

**Side panel.** Clicking the toolbar icon opens the side panel (`sidepanel.html`): level hero, rank
strip, braincells, daily-goal ring, stats tiles, and the Skills / Achievements / Time screens (Time
unlocks at level 5), plus buttons to the Shop and Options pages. A pill on the panel pauses or
resumes tracking; the in-page welcome card also offers "disable for this session".

## Install / development

Requires Node 20+ and **pnpm** (npm is not used in this repo).

```bash
pnpm install        # esbuild + puppeteer (dev only)
pnpm build          # bundles src/ -> dist/
```

Then load it in Chrome:

1. open `chrome://extensions`
2. enable **Developer mode**
3. **Load unpacked** → select the **repository root** (not `dist/`) — the manifest references
   `dist/content-script.js`, `dist/background.js` and `dist/rv-core.js` from there
4. after each `pnpm build`, press **Reload** on the extension card

`pnpm watch` keeps esbuild rebuilding the three bundles on change (you still reload the extension
to pick up a new service worker).

`dist/` is committed, because Chrome loads it directly — rebuild and commit it whenever `src/`
changes.

## Testing

```bash
pnpm test     # node --test test/unit/ — pure core: xp, dates, schema, reducers, achievements
pnpm smoke    # end-to-end happy path in a real browser
pnpm hammer   # concurrency stress: 3 tabs flushing + shop purchases + out-of-band writes
```

`smoke` and `hammer` drive **Chrome for Testing** (the browser puppeteer downloads during
`pnpm install`) with the unpacked extension loaded. `test/harness.mjs` serves
`test/fixtures/rv-question-page.html` over HTTPS with a throwaway self-signed certificate (created
via `openssl`, so that binary must be on `PATH`) and maps `revisionvillage.com` to it with
`--host-resolver-rules`, so the manifest's content-script match fires unmodified. The harness only
observes — it never edits extension source.

## Architecture

```
manifest.json          MV3: side panel, storage + sidePanel permissions, revisionvillage.com hosts
src/core/              pure, no chrome.* and no DOM: constants, schema, dates, xp, achievements, reducers
src/background/        service worker: the single writer
src/content/           content script: page parsing, question + time tracking, in-page UI
src/pages/             state-global.js -> window.RVCore for plain-script extension pages
scripts/build.mjs      esbuild: three bundles into dist/
popup-state.js         shared read-only state helpers (window.RVPopupState)
views/                 (state) -> HTML string renderers for the panel screens
popup.js, popup.css    panel router + styles
sidepanel.html         the panel shell
pages/                 options.html and shop.html standalone pages
test/                  unit tests + headless harness and fixture
```

**Single writer.** Only the background service worker writes
`chrome.storage.local["rv_gamifier_state"]`. Every other context reads storage freely (and listens
to `chrome.storage.onChanged`) but mutates only by sending a message:

```js
const res = await chrome.runtime.sendMessage({ type: "rv:dispatch", event });
// { ok: true, state, effects } | { ok: false, error }
```

The worker applies events strictly one at a time through a promise queue — read latest → pure
`reduce(state, event, now)` → write → reply — so concurrent tabs can never clobber each other.
`effects` is what the page turns into toasts, sounds and level-up overlays.

**Events** (all reduced in `src/core/reducers.js`): `visit`, `time`, `pageProgress`,
`questionCompleted`, `rateQuestion`, `endSession`, `purchase`, `setProfile`, `setSettings`,
`addManualTime`, `clearLevelUpPending`, `reset`.

**State** lives under one key, `rv_gamifier_state` (version 2, normalized and migrated from v1 on
install/update); the separate boolean `rv_gamifier_disabled` pauses tracking. The state holds
profile, settings, progression, economy, inventory, daily + question streaks, per-day rollups,
per-page time and progress, a record per completed question, and per-subtopic skills.

## Privacy

- All data is stored locally in `chrome.storage.local`. Nothing is uploaded; the extension makes
  **no network requests** of its own and has no analytics.
- Permissions are `storage` and `sidePanel`; host permissions are limited to
  `*://*.revisionvillage.com/*` (plus the bare domain). The two bundled sound files are the only
  web-accessible resources, exposed to that same scope.
- Your RV account is never touched: the extension reads the page you already loaded and never
  writes to RV or calls its API.

## A note on RV's markup

The content script observes Revision Village through its durable hooks:
`data-analytics-name="toggleQuestionCompletion"` with `data-analytics-attrs`
(`questionId:…,questionRef:…`), the completion icon `data-testid="CheckCircleIcon"`, and the
server-rendered `script#__NEXT_DATA__` blob for subject/topic/subtopic metadata, difficulty and
marks. Emotion class hashes and the Next.js `buildId` change on every deploy and are never selected
on, and `__NEXT_DATA__` is trusted only while its own route still matches the current path (it is
not refreshed on soft SPA navigation). Even so, this is third-party markup: RV can change it at any
time, in which case tracking degrades (no questions detected) rather than corrupting stored data.
