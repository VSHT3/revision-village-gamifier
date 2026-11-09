// Concurrency stress scenario for the v0.2 single-writer architecture:
// 3 study tabs flushing time while the shop spends braincells and the options
// page adds manual time. Under the single writer every one of these races must
// now be lossless.   `pnpm hammer`

import {
  PAGES,
  Report,
  STORAGE_KEY,
  createErrorCollector,
  dismissWelcome,
  getExtensionId,
  launchBrowser,
  localDayKey,
  openExtensionPage,
  openFixtureTab,
  readState,
  setFocusEmulation,
  sleep,
  startFixtureServer,
  storageClear,
  storageSet,
  summarizeErrors,
  waitForBadge,
  HOST
} from "./harness.mjs";

const FLUSH_INTERVAL_MS = 15000;  // src/content/constants.js SESSION_FLUSH_INTERVAL_MS
const TABS = 3;
const START_BRAINCELLS = 20;
const START_SHIELDS = 2;
const START_QSTREAK = 3;
const QSS_COST = 2;               // src/core/constants.js QSS_COST
const PURCHASES = 6;
const MANUAL_MINUTES = 10;
const MANUAL_MS = MANUAL_MINUTES * 60 * 1000;
const SEED_ACHIEVEMENT = { id: "questions-1", type: "questions", title: "First blood", description: "Completed your first question.", unlockedAt: new Date().toISOString() };

const report = new Report("HAMMER — concurrent tabs + shop + options (single writer)");
const collector = createErrorCollector();
let server;
let browser;

const samples = [];
function record(label, state, t) {
  samples.push({
    t,
    label,
    braincells: state?.economy?.braincells ?? null,
    shields: state?.inventory?.questionStreakShields ?? null,
    timeSpentMs: state?.timeSpentMs ?? null,
    achievements: (state?.achievements ?? []).length,
    visitedPages: state?.visitedPages ?? null
  });
}

try {
  server = await startFixtureServer();
  browser = await launchBrowser(server.port);
  const extensionId = await getExtensionId(browser);
  await storageClear(browser);

  // Test-only seed (production code never writes storage outside the background).
  await storageSet(browser, {
    [STORAGE_KEY]: {
      version: 2,
      profile: { name: "Hammer", titleOverride: null },
      settings: { dailyGoal: 5 },
      visitedPages: 0,
      timeSpentMs: 0,
      timeSpentSeconds: 0,
      lastSeenAt: null,
      focusMilestones: 0,
      achievements: [SEED_ACHIEVEMENT],
      progression: { level: 1, xp: 0, progressPercent: 0, totalXp: 0 },
      economy: { braincells: START_BRAINCELLS, lifetimeBraincells: START_BRAINCELLS },
      inventory: { questionStreakShields: START_SHIELDS },
      streak: { currentStreak: 0, lastStreakDate: null, longestStreak: 0 },
      questionStreak: { current: START_QSTREAK, best: START_QSTREAK, protectedAt: null },
      daily: {},
      pageTime: {},
      pageQuestionProgress: {},
      questions: {},
      skills: {},
      levelUpPending: false,
      lastLevelUp: null
    }
  });

  // --- open the three study tabs -------------------------------------------
  const t0 = Date.now();
  const since = () => Date.now() - t0;
  const pages = {};
  for (const name of ["main", "nodata", "churn"]) {
    const page = await openFixtureTab(browser, collector, { label: `tab-${name}`, page: name });
    await waitForBadge(page).catch(() => {});
    await dismissWelcome(page).catch(() => {});
    pages[name] = page;
  }
  const shop = await openExtensionPage(browser, collector, extensionId, "pages/shop.html");
  await shop.waitForSelector('[data-buy="QSS"]', { timeout: 10000 });
  record("after-open", await readState(browser), since());

  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      try {
        record("sample", await readState(browser), since());
      } catch {
        /* worker asleep between samples */
      }
      await sleep(1000);
    }
  })();

  // --- purchases straddling the first flush wave ---------------------------
  let purchases = 0;
  let clicksLost = 0;
  const buy = async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const before = Number((await readState(browser))?.economy?.braincells ?? 0);
      await shop.$eval('[data-buy="QSS"]', (el) => el.click()).catch(() => {});
      await sleep(450);
      const after = Number((await readState(browser))?.economy?.braincells ?? 0);
      if (after === before - QSS_COST) return true;
      clicksLost += 1;
      await sleep(300);
    }
    return false;
  };

  for (const at of [11500, 14300, 14700, 15000, 15300, 16500]) {
    const waitFor = at - since();
    if (waitFor > 0) await sleep(waitFor);
    if (await buy()) purchases += 1;
  }

  // --- options manual time, between flush waves ----------------------------
  await sleep(Math.max(0, 20000 - since()));
  const options = await openExtensionPage(browser, collector, extensionId, "pages/options.html");
  await options.waitForSelector("#manual-minutes", { timeout: 10000 });
  const timeBeforeManual = Number((await readState(browser))?.timeSpentMs ?? 0);
  await options.$eval("#manual-minutes", (el, v) => { el.value = String(v); }, MANUAL_MINUTES);
  await options.$eval("#time-adjust-form button[type=submit]", (el) => el.click());
  await sleep(900);
  const afterManual = await readState(browser);
  record("after-manual-time", afterManual, since());
  report.check(
    "options manual time lands in storage",
    Number(afterManual?.timeSpentMs ?? 0) - timeBeforeManual >= MANUAL_MS * 0.99,
    `+${Number(afterManual?.timeSpentMs ?? 0) - timeBeforeManual}ms (expected +${MANUAL_MS}ms)`
  );

  // Let the second flush wave of all three tabs land on top of that write.
  await sleep(Math.max(0, 2 * FLUSH_INTERVAL_MS + 4000 - since()));
  const afterWaves = await readState(browser);
  record("after-waves", afterWaves, since());

  // --- H1: time accrued before a tab is hidden must not be lost ------------
  const hidden = pages.churn;
  const beforeHide = Number((await readState(browser))?.timeSpentMs ?? 0);
  const hideStart = Date.now();
  await sleep(4000); // accrue, well inside the 15s flush interval
  await setFocusEmulation(hidden, false);
  await pages.main.bringToFront();
  await hidden.evaluate(() => document.visibilityState); // force a renderer round-trip
  await sleep(1500);
  const afterHide = Number((await readState(browser))?.timeSpentMs ?? 0);
  const hiddenDelta = afterHide - beforeHide;
  report.check(
    "time accrued before a tab is hidden is flushed, not lost (H1)",
    hiddenDelta >= 3500,
    `+${hiddenDelta}ms after ~${Date.now() - hideStart}ms visible, before the next 15s flush`
  );

  // --- endSession: at most one shield per page exit ------------------------
  // Exit 1: the tab is closed.
  const beforeClose = await readState(browser);
  const shieldsBeforeClose = Number(beforeClose?.inventory?.questionStreakShields ?? 0);
  const streakBeforeClose = Number(beforeClose?.questionStreak?.current ?? 0);
  await pages.churn.close();
  await sleep(2500);
  const afterClose = await readState(browser);
  const shieldsAfterClose = Number(afterClose?.inventory?.questionStreakShields ?? 0);
  report.check(
    "closing a tab consumes exactly one streak shield",
    shieldsAfterClose === shieldsBeforeClose - 1,
    `shields ${shieldsBeforeClose} → ${shieldsAfterClose}, questionStreak ${streakBeforeClose} → ${afterClose?.questionStreak?.current}`
  );
  report.check(
    "shielded page exit keeps the question streak alive",
    Number(afterClose?.questionStreak?.current ?? 0) === streakBeforeClose,
    JSON.stringify(afterClose?.questionStreak ?? null)
  );

  // Exit 2: same-tab navigation to another RV page (also a page exit).
  const shieldsBeforeNav = shieldsAfterClose;
  await pages.nodata.goto(`https://${HOST}${PAGES.main.urlPath}`, { waitUntil: "domcontentloaded" });
  await sleep(2500);
  const afterNav = await readState(browser);
  const shieldsAfterNav = Number(afterNav?.inventory?.questionStreakShields ?? 0);
  report.check(
    "same-tab navigation ends the session too",
    shieldsAfterNav === shieldsBeforeNav - 1,
    `shields ${shieldsBeforeNav} → ${shieldsAfterNav}, lastEndedSessionId=${afterNav?.lastEndedSessionId ?? "null"}`
  );
  const exitsObserved = (shieldsBeforeClose - shieldsAfterNav);
  report.check(
    "no exit consumes more than one shield",
    exitsObserved <= 2 && shieldsAfterNav >= 0,
    `${exitsObserved} shield(s) spent across 2 page exits`
  );

  sampling = false;
  await sampler;
  const elapsed = since();
  const final = await readState(browser);
  record("final", final, elapsed);

  // --- invariants -----------------------------------------------------------
  const braincellSeries = samples.map((s) => s.braincells).filter((v) => typeof v === "number");
  const timeSeries = samples.map((s) => s.timeSpentMs).filter((v) => typeof v === "number");
  const achSeries = samples.map((s) => s.achievements).filter((v) => typeof v === "number");

  report.note("purchases", `${purchases}/${PURCHASES} purchases went through (${clicksLost} buy click(s) retried)`);
  report.note(
    "timeline",
    samples.filter((s, i) => i % 4 === 0 || s.label !== "sample")
      .map((s) => `${Math.round(s.t / 1000)}s bc=${s.braincells} sh=${s.shields} t=${s.timeSpentMs}`)
      .join(" | ")
  );

  const expectedBraincells = START_BRAINCELLS - purchases * QSS_COST;
  report.check(
    "final braincells == seeded − 2 × purchases",
    Number(final?.economy?.braincells) === expectedBraincells,
    `expected ${expectedBraincells}, got ${final?.economy?.braincells}`
  );
  report.check(
    "shields == seeded + purchases − shields spent on the two page exits",
    Number(final?.inventory?.questionStreakShields) === START_SHIELDS + purchases - exitsObserved,
    `expected ${START_SHIELDS + purchases - exitsObserved} (${START_SHIELDS} seeded + ${purchases} bought − ${exitsObserved} spent), got ${final?.inventory?.questionStreakShields}`
  );
  report.check("braincells never negative", braincellSeries.every((v) => v >= 0), `min=${Math.min(...braincellSeries)}`);
  const rises = [];
  for (let i = 1; i < braincellSeries.length; i += 1) {
    if (braincellSeries[i] > braincellSeries[i - 1]) rises.push(`${braincellSeries[i - 1]}→${braincellSeries[i]}`);
  }
  report.check("braincells never refunded (no XP earned in this run)", rises.length === 0, rises.join(", ") || "monotonically non-increasing");

  const drops = [];
  for (let i = 1; i < timeSeries.length; i += 1) {
    if (timeSeries[i] < timeSeries[i - 1]) drops.push(`${timeSeries[i - 1]}→${timeSeries[i]}`);
  }
  report.check("timeSpentMs never goes backwards", drops.length === 0, drops.join(", ") || `final=${final?.timeSpentMs}ms`);

  const trackedFloor = TABS * FLUSH_INTERVAL_MS; // at least one full flush wave from each tab
  report.check(
    "manual time preserved on top of tracked time",
    Number(final?.timeSpentMs ?? 0) >= MANUAL_MS + trackedFloor,
    `timeSpentMs=${final?.timeSpentMs}ms (manual ${MANUAL_MS}ms + >=${trackedFloor}ms tracked)`
  );
  report.check(
    "timeSpentSeconds matches timeSpentMs",
    Number(final?.timeSpentSeconds) === Math.floor(Number(final?.timeSpentMs) / 1000),
    `${final?.timeSpentSeconds}s vs ${final?.timeSpentMs}ms`
  );
  report.check(
    "daily bucket tracks the same time",
    Number(final?.daily?.[localDayKey()]?.timeMs ?? 0) > 0,
    JSON.stringify(final?.daily?.[localDayKey()] ?? null)
  );

  const ids = (final?.achievements ?? []).map((a) => a.id);
  report.check("achievements unique by id", new Set(ids).size === ids.length, ids.join(",") || "none");
  report.check("seeded achievement survives", ids.includes(SEED_ACHIEVEMENT.id), ids.join(",") || "none");
  const achDrops = [];
  for (let i = 1; i < achSeries.length; i += 1) {
    if (achSeries[i] < achSeries[i - 1]) achDrops.push(`${achSeries[i - 1]}→${achSeries[i]}`);
  }
  report.check("achievement count never decreases", achDrops.length === 0, achDrops.join(", ") || `final=${achSeries.at(-1)}`);

  report.check("visitedPages counts every tab", Number(final?.visitedPages ?? 0) >= TABS, `expected >=${TABS}, got ${final?.visitedPages}`);
  report.check("state stays v2", final?.version === 2, `version=${final?.version}`);
  report.check("no console errors during hammer", collector.errors.length === 0, summarizeErrors(collector.errors));
} catch (error) {
  report.check("harness completed without crashing", false, String(error?.stack ?? error).slice(0, 600));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await server.close().catch(() => {});
}

process.exit(report.print() > 0 ? 1 : 0);
