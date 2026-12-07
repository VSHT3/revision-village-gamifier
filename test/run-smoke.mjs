// End-to-end smoke run for the v0.2 single-writer architecture.
// Reports honestly; never bends checks to pass.   `pnpm smoke`

import {
  PAGES,
  QUESTIONS,
  Report,
  SKILL_KEY,
  SUBTOPIC_NAME,
  STORAGE_KEY,
  createErrorCollector,
  dismissWelcome,
  getExtensionId,
  launchBrowser,
  localDayKey,
  openExtensionPage,
  openFixtureTab,
  readPopup,
  readState,
  sleep,
  startFixtureServer,
  storageClear,
  storageSet,
  submitRating,
  summarizeErrors,
  toggleQuestion,
  totalXp,
  waitForBadge,
  waitForPopupClosed,
  waitForRatingPopup
} from "./harness.mjs";

const report = new Report("SMOKE — RV Gamifier v0.2");
const collector = createErrorCollector();
let server;
let browser;

const has = (chips, needle) => chips.some((chip) => chip.toLowerCase().includes(needle.toLowerCase()));

try {
  server = await startFixtureServer();
  browser = await launchBrowser(server.port);
  const extensionId = await getExtensionId(browser);
  report.check("extension loads (service worker target)", Boolean(extensionId), extensionId);
  await storageClear(browser);

  // --- 1. injection + welcome ----------------------------------------------
  const page = await openFixtureTab(browser, collector, { label: "tab-main", page: "main" });
  let badgeOk = true;
  try {
    await waitForBadge(page);
  } catch {
    badgeOk = false;
  }
  report.check("content script injects badge on the mapped RV host", badgeOk, "#rv-gamifier-badge");

  let welcomeOk = true;
  try {
    await dismissWelcome(page);
  } catch (error) {
    welcomeOk = false;
    report.note("welcome error", String(error.message).slice(0, 160));
  }
  report.check("welcome screen renders and dismisses", welcomeOk, "#rv-welcome → removed");

  // --- 2. questions already complete on load must not award XP --------------
  await sleep(1200);
  const afterLoad = await readState(browser);
  report.check("state is v2", afterLoad?.version === 2, `version=${afterLoad?.version}`);
  report.check(
    "pre-completed question awards no XP",
    totalXp(afterLoad) === 0 && Object.keys(afterLoad?.questions ?? {}).length === 0,
    `totalXp=${totalXp(afterLoad)}, questions=${Object.keys(afterLoad?.questions ?? {}).length}`
  );
  const progress = afterLoad?.pageQuestionProgress?.[PAGES.main.pageKey];
  report.check(
    "page progress counts the server-side completion",
    progress?.completed === 1 && progress?.total === 3,
    JSON.stringify(progress ?? null)
  );
  report.check(
    "skill metadata comes from __NEXT_DATA__",
    afterLoad?.skills?.[SKILL_KEY]?.subtopicName === SUBTOPIC_NAME,
    `${SKILL_KEY} → ${afterLoad?.skills?.[SKILL_KEY]?.subtopicName ?? "missing"} (total=${afterLoad?.skills?.[SKILL_KEY]?.total})`
  );

  // --- 3. complete two questions back to back (popup queue) ----------------
  const uuidMedium = QUESTIONS.medium.slice(3);
  const uuidHard = QUESTIONS.hard.slice(3);
  await toggleQuestion(page, uuidMedium);
  await toggleQuestion(page, uuidHard);

  let popupOk = true;
  try {
    await waitForRatingPopup(page);
  } catch {
    popupOk = false;
  }
  report.check("rating popup appears after a completion", popupOk, "#rv-difficulty-popup");

  const firstPopup = popupOk ? await readPopup(page) : null;
  report.check(
    "popup shows RV difficulty chips",
    Boolean(firstPopup) && has(firstPopup.chips, "medium") && has(firstPopup.chips, "60"),
    JSON.stringify(firstPopup?.chips ?? [])
  );
  report.check(
    "popup shows marks, calculator and reference chips",
    Boolean(firstPopup) && has(firstPopup.chips, "6 marks") && has(firstPopup.chips, "calculator") && has(firstPopup.chips, "AA1157"),
    JSON.stringify(firstPopup?.chips ?? [])
  );
  report.check(
    "no self-rating slider when RV publishes a difficulty",
    firstPopup?.hasSlider === false,
    `hasSlider=${firstPopup?.hasSlider}`
  );

  if (popupOk) await submitRating(page, { understood: true, firstTry: true });

  let queuedOk = false;
  let secondPopup = null;
  try {
    await page.waitForFunction(
      () => {
        const popup = document.getElementById("rv-difficulty-popup");
        return Boolean(popup) && !popup.classList.contains("rv-diff--exit");
      },
      { timeout: 8000 }
    );
    secondPopup = await readPopup(page);
    queuedOk = Boolean(secondPopup) && has(secondPopup.chips, "AA037");
  } catch {
    queuedOk = false;
  }
  report.check(
    "second completion is queued and shown after the first submit",
    queuedOk,
    JSON.stringify(secondPopup?.chips ?? [])
  );
  if (queuedOk) {
    await submitRating(page, { understood: true, firstTry: false });
    await waitForPopupClosed(page).catch(() => {});
  }

  await sleep(1200);
  const rated = await readState(browser);
  const mediumRecord = rated?.questions?.[QUESTIONS.medium];
  report.check(
    "question record is rated with XP",
    mediumRecord?.rated === true && Number(mediumRecord?.xp) > 0,
    JSON.stringify(mediumRecord ?? null).slice(0, 220)
  );
  report.check("XP banked", totalXp(rated) > 0, `totalXp=${totalXp(rated)} level=${rated?.progression?.level}`);
  const today = localDayKey();
  report.check(
    "daily counter records both completions",
    rated?.daily?.[today]?.questions === 2,
    JSON.stringify(rated?.daily?.[today] ?? null)
  );
  report.check(
    "daily streak started",
    rated?.streak?.currentStreak === 1,
    JSON.stringify(rated?.streak ?? null)
  );
  report.check(
    "skill completions tracked",
    Number(rated?.skills?.[SKILL_KEY]?.completed) >= 2 && Number(rated?.skills?.[SKILL_KEY]?.xp) > 0,
    JSON.stringify(rated?.skills?.[SKILL_KEY] ?? null).slice(0, 200)
  );
  report.check(
    "question streak reflects first-try answers",
    rated?.questionStreak?.current === 0 && rated?.questionStreak?.best === 1,
    JSON.stringify(rated?.questionStreak ?? null)
  );

  // --- 4. un-tick / re-tick the same question must not pay twice -----------
  const beforeRetick = totalXp(rated);
  await toggleQuestion(page, uuidMedium); // un-tick
  await sleep(2600);
  await toggleQuestion(page, uuidMedium); // re-tick
  await sleep(2600);
  const afterRetick = await readState(browser);
  report.check(
    "re-completing a question awards no extra XP",
    totalXp(afterRetick) === beforeRetick,
    `${beforeRetick} → ${totalXp(afterRetick)}`
  );
  report.check(
    "no popup for a duplicate completion",
    (await readPopup(page)) === null,
    "rating popup stays closed"
  );

  // --- 5. DOM fallback fixture: difficulty from the card's label + stars -----
  const nodataPage = await openFixtureTab(browser, collector, { label: "tab-nodata", page: "nodata" });
  await waitForBadge(nodataPage).catch(() => {});
  await dismissWelcome(nodataPage).catch(() => {});
  await sleep(800);
  const xpBeforeSelf = totalXp(await readState(browser));
  await toggleQuestion(nodataPage, "c71d0a44-8e3b-4a6c-bf25-5a1d9e7c2b10");
  let selfPopup = null;
  try {
    await waitForRatingPopup(nodataPage);
    selfPopup = await readPopup(nodataPage);
  } catch {
    selfPopup = null;
  }
  report.check(
    "page without __NEXT_DATA__ reads difficulty from the card instead of asking for a self-rating",
    selfPopup?.hasSlider === false && has(selfPopup.chips, "medium · 60"),
    JSON.stringify(selfPopup ?? null).slice(0, 200)
  );
  if (selfPopup) {
    await submitRating(nodataPage, { understood: true, firstTry: true });
    await waitForPopupClosed(nodataPage).catch(() => {});
    await sleep(1000);
  }
  const afterSelf = await readState(browser);
  report.check(
    "question rated from card data banks XP",
    totalXp(afterSelf) > xpBeforeSelf,
    `${xpBeforeSelf} → ${totalXp(afterSelf)}`
  );
  const markedRecord = afterSelf?.questions?.["rv:c71d0a44-8e3b-4a6c-bf25-5a1d9e7c2b10"];
  report.check(
    "RV's wrong-answer marking replaces the first-try question",
    /Wrong answer.*picked C.*answer is B/.test(selfPopup?.verdict ?? "") && markedRecord?.firstTry === false,
    `verdict=${JSON.stringify(selfPopup?.verdict ?? null)} firstTry=${markedRecord?.firstTry}`
  );

  // --- 6. attribute churn must not starve the sync -------------------------
  const churnPage = await openFixtureTab(browser, collector, { label: "tab-churn", page: "churn" });
  await waitForBadge(churnPage).catch(() => {});
  await dismissWelcome(churnPage).catch(() => {});
  await sleep(800);
  const churnStart = Date.now();
  await toggleQuestion(churnPage, "aa11bb22-cc33-4d44-8e55-6f7788990011");
  let churnOk = true;
  try {
    await waitForRatingPopup(churnPage, 6000);
  } catch {
    churnOk = false;
  }
  const churnTicks = await churnPage.evaluate(() => window.__rvFixtureChurnTicks ?? 0);
  report.check(
    "completion is still detected while a watched attribute churns every 100ms",
    churnOk,
    `${Date.now() - churnStart}ms, ${churnTicks} churn ticks`
  );
  if (churnOk) {
    await submitRating(churnPage, { understood: false, firstTry: false });
    await waitForPopupClosed(churnPage).catch(() => {});
  }
  await churnPage.close();
  await nodataPage.close();

  // --- 7. side panel views --------------------------------------------------
  // The Time tile only becomes a route at level >= 5 (views/main.js:54), so the
  // wallet/progression is seeded high enough for that view to be reachable.
  const panelSeed = await readState(browser);
  await storageSet(browser, {
    [STORAGE_KEY]: {
      ...panelSeed,
      progression: { level: 6, xp: 20, progressPercent: 10, totalXp: 900 },
      timeSpentMs: 300000,
      timeSpentSeconds: 300,
      pageTime: { ...(panelSeed?.pageTime ?? {}), [PAGES.main.pageKey]: 300000 }
    }
  });
  const panel = await openExtensionPage(browser, collector, extensionId, "sidepanel.html");
  await sleep(1200);
  const panelErrorsStart = collector.errors.filter((e) => e.label === "sidepanel.html").length;
  const mainText = await panel.evaluate(() => document.body.innerText.trim());
  report.check(
    "side panel main view renders stored progress",
    /LEVEL/i.test(mainText) && mainText.includes(String(await readState(browser).then((s) => s?.progression?.level ?? 1))),
    mainText.replace(/\s+/g, " ").slice(0, 120)
  );

  const routes = ["skills", "achievements", "time-spent"];
  for (const route of routes) {
    const clicked = await panel.evaluate((r) => {
      const el = document.querySelector(`[data-route="${r}"]`);
      if (!el) return false;
      el.click();
      return true;
    }, route);
    await sleep(600);
    const text = await panel.evaluate(() => document.body.innerText.trim());
    report.check(`side panel renders the ${route} view`, clicked && text.length > 0, clicked ? `${text.length} chars` : "no nav control");
    await panel.evaluate(() => document.querySelector('[data-route="main"]')?.click());
    await sleep(300);
  }
  const panelErrors = collector.errors.filter((e) => e.label === "sidepanel.html").slice(panelErrorsStart);
  report.check("side panel logs no console errors", panelErrors.length === 0, summarizeErrors(panelErrors));
  await panel.close();

  // --- 8. options: daily goal persists -------------------------------------
  const options = await openExtensionPage(browser, collector, extensionId, "pages/options.html");
  await options.waitForSelector("#daily-goal", { timeout: 10000 });
  await options.$eval("#daily-goal", (el) => { el.value = "7"; });
  await options.$eval("#goal-form button[type=submit]", (el) => el.click());
  await sleep(900);
  const afterGoal = await readState(browser);
  report.check("options daily goal persists", afterGoal?.settings?.dailyGoal === 7, `dailyGoal=${afterGoal?.settings?.dailyGoal}`);
  const optionsErrors = collector.errors.filter((e) => e.label === "pages/options.html");
  report.check("options page logs no console errors", optionsErrors.length === 0, summarizeErrors(optionsErrors));
  await options.close();

  // --- 9. shop: QSS debits exactly 2 BC ------------------------------------
  await page.close(); // stop the study tab writing while we seed the wallet
  await sleep(300);
  const seedBase = await readState(browser);
  await storageSet(browser, {
    [STORAGE_KEY]: { ...seedBase, economy: { ...(seedBase?.economy ?? {}), braincells: 10 } }
  });
  const shop = await openExtensionPage(browser, collector, extensionId, "pages/shop.html");
  await shop.waitForSelector('[data-buy="QSS"]', { timeout: 10000 });
  const shieldsBefore = Number((await readState(browser))?.inventory?.questionStreakShields ?? 0);
  await shop.$eval('[data-buy="QSS"]', (el) => el.click());
  await sleep(1200);
  const afterBuy = await readState(browser);
  report.check(
    "shop purchase debits exactly 2 braincells",
    Number(afterBuy?.economy?.braincells) === 8,
    `10 → ${afterBuy?.economy?.braincells}`
  );
  report.check(
    "shop purchase grants exactly one shield",
    Number(afterBuy?.inventory?.questionStreakShields) === shieldsBefore + 1,
    `${shieldsBefore} → ${afterBuy?.inventory?.questionStreakShields}`
  );
  const shopErrors = collector.errors.filter((e) => e.label === "pages/shop.html");
  report.check("shop page logs no console errors", shopErrors.length === 0, summarizeErrors(shopErrors));
  await shop.close();

  // --- 10. global console hygiene ------------------------------------------
  const fixtureErrors = collector.errors.filter((e) => String(e.label).startsWith("tab-"));
  report.check("no console errors on fixture pages", fixtureErrors.length === 0, summarizeErrors(fixtureErrors));
} catch (error) {
  report.check("harness completed without crashing", false, String(error?.stack ?? error).slice(0, 600));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await server.close().catch(() => {});
}

process.exit(report.print() > 0 ? 1 : 0);
