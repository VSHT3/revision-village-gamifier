const ROUTE_VIEW_MAP = {
  main: "main",
  skills: "skills",
  achievements: "achievements",
  "time-spent": "timeSpent"
};

let currentRoute = "main";
let currentDrillPath = null;
let currentState = null;
let currentDisabled = false;
let hasStorageSubscription = false;
let levelUpClearInFlight = false;

function getRenderer(route) {
  const viewKey = ROUTE_VIEW_MAP[route] || "main";
  return window.RVPopupViews?.[viewKey] || window.RVPopupViews?.main;
}

function render(route = currentRoute, drillPath = currentDrillPath) {
  currentRoute = route;
  currentDrillPath = drillPath;
  const app = document.getElementById("app");
  const renderer = getRenderer(route);
  if (!app || typeof renderer !== "function") return;

  app.innerHTML = renderer(currentState, { drillPath, isDisabled: currentDisabled });
  animateProgressFill(app);
}

function animateProgressFill(root) {
  const fill = root.querySelector(".level-progress__fill[data-target]");
  if (!fill) return;
  const target = fill.dataset.target;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      fill.style.width = `${target}%`;
    });
  });
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el && el.textContent !== text) el.textContent = text;
}

function setTitle(id, text) {
  const el = document.getElementById(id);
  if (el && el.title !== text) el.title = text;
}

function updateSyncPill() {
  const syncPill = document.getElementById("sync-state");
  if (!syncPill) return;
  const label = currentDisabled ? "Inactive" : (currentState ? "Active" : "Waiting");
  syncPill.classList.toggle("sync-pill--inactive", currentDisabled);
  syncPill.title = currentDisabled ? "Click to enable tracking" : "Click to pause tracking";
  const textNode = syncPill.lastChild;
  if (textNode && textNode.nodeType === Node.TEXT_NODE) {
    if (textNode.textContent !== label) textNode.textContent = label;
  } else {
    syncPill.textContent = label;
  }
}

function patchMainView(nextState) {
  if (currentRoute !== "main") return false;

  const root = document.getElementById("app");
  if (!root || !root.querySelector("#question-progress")) return false;

  const {
    formatTime,
    getNormalizedPageTime,
    getSectionTime,
    getCurrentPageQuestionProgress,
    getBraincells,
    getQuestionStreakShields,
    getLevelInfo,
    getDailyProgress,
    getFocusMilestones,
    getRvSync
  } = window.RVPopupState;

  const levelInfo = getLevelInfo(nextState);
  const daily = getDailyProgress(nextState);
  const progress = getCurrentPageQuestionProgress(nextState);

  setText("question-progress", progress ? `${progress.completed} / ${progress.total}` : "—");
  setText("question-page-label", progress ? progress.label : "No tracked page yet");
  setText("time-spent", formatTime(nextState?.timeSpentSeconds ?? 0));
  setText("achievement-count", String(nextState?.achievements?.length ?? 0));
  setText("braincells-balance", `${getBraincells(nextState)} BC`);
  setText("question-total", String(Object.keys(nextState?.questions ?? {}).length));
  setText("focus-milestones", `${getFocusMilestones(nextState)} focus`);

  const pageTime = getNormalizedPageTime(nextState?.pageTime ?? {});
  setText("questionbank-time", formatTime(getSectionTime(pageTime, "questionbank")));

  const dayStreak = Math.max(0, Math.floor(Number(nextState?.streak?.currentStreak) || 0));
  const longestStreak = Math.max(0, Math.floor(Number(nextState?.streak?.longestStreak) || 0));
  setText("streak-count", dayStreak > 0 ? `${dayStreak}d` : "—");
  setTitle(
    "streak-stat",
    dayStreak > 0
      ? `+${(dayStreak * 0.05).toFixed(2)}x XP · best ${longestStreak}d`
      : "Complete a question each day to build this streak"
  );

  const questionStreak = Math.max(0, Math.floor(Number(nextState?.questionStreak?.current) || 0));
  const bestQuestionStreak = Math.max(0, Math.floor(Number(nextState?.questionStreak?.best) || 0));
  const shields = getQuestionStreakShields(nextState);
  setText("question-streak-count", questionStreak > 0 ? String(questionStreak) : "—");
  setText("question-streak-best", `best ${bestQuestionStreak}`);
  setTitle(
    "question-streak-stat",
    `${questionStreak > 0 ? `${(1 + questionStreak * 0.1).toFixed(1)}x XP` : "First-try answers build this streak"}` +
      `${shields > 0 ? ` · ${shields} shield${shields === 1 ? "" : "s"}` : ""}`
  );

  const remaining = Math.max(0, daily.goal - daily.questions);
  setText("daily-goal-text", daily.met ? "Daily goal complete" : `${remaining} question${remaining === 1 ? "" : "s"} to go`);
  setText("daily-streak-count", String(dayStreak));
  const dailyMeta = document.getElementById("daily-goal-meta");
  if (dailyMeta) {
    dailyMeta.innerHTML = "";
    dailyMeta.append(`${daily.xp} XP · ${formatTime(daily.timeSeconds)} today · `);
    const streakSpan = document.createElement("span");
    streakSpan.id = "daily-streak-count";
    streakSpan.textContent = String(dayStreak);
    dailyMeta.append(streakSpan, " day streak");
  }
  const ring = document.getElementById("daily-ring");
  if (ring) {
    ring.style.setProperty("--ring-percent", String(daily.percent));
    ring.setAttribute("aria-label", `${daily.questions} of ${daily.goal} questions today`);
  }
  const ringValue = document.getElementById("daily-ring-value");
  if (ringValue) {
    ringValue.innerHTML = "";
    const small = document.createElement("small");
    small.textContent = `/${daily.goal}`;
    ringValue.append(String(daily.questions), small);
  }

  setText("level-value", String(levelInfo.level));
  setText("level-progress-pct", `${levelInfo.progressPercent}%`);
  const progressFill = root.querySelector(".level-progress__fill");
  if (progressFill) progressFill.style.width = `${levelInfo.progressPercent}%`;
  const rankFill = document.getElementById("rank-progress-fill");
  if (rankFill) rankFill.style.width = `${levelInfo.rankPercent}%`;
  setText(
    "rank-next-label",
    levelInfo.rank.nextName
      ? `${levelInfo.levelsToNextRank} level${levelInfo.levelsToNextRank === 1 ? "" : "s"} to ${levelInfo.rank.nextName}`
      : "Top rank reached"
  );

  // The sync tile swaps between an empty state and the metrics grid, so a
  // changed sync status needs the full re-render instead of a text patch.
  const rvSync = getRvSync(nextState);
  const syncTile = document.getElementById("rv-sync-tile");
  if (syncTile) {
    const hasMetrics = Boolean(document.getElementById("rv-sync-metrics"));
    if (hasMetrics !== rvSync.hasSynced) return false;
    setText("rv-sync-time", rvSync.hasSynced ? `synced ${rvSync.syncedLabel}` : "not synced");
    if (rvSync.hasSynced) {
      setText("rv-sync-questionbank", String(rvSync.questionbankCompleted));
      setText("rv-sync-quiz", String(rvSync.quizCompleted));
      setText("rv-sync-revisit", String(rvSync.revisitCount));
    }
  }

  updateSyncPill();
  return true;
}

function needsFullRerender(prevState, nextState) {
  if (!prevState || !nextState) return true;
  if ((prevState.achievements?.length ?? 0) !== (nextState.achievements?.length ?? 0)) return true;
  if ((prevState.profile?.name || null) !== (nextState.profile?.name || null)) return true;
  if ((prevState.profile?.titleOverride || null) !== (nextState.profile?.titleOverride || null)) return true;
  if ((prevState.progression?.level ?? 1) !== (nextState.progression?.level ?? 1)) return true;
  return false;
}

function triggerLevelUpBadgePulse(state) {
  if (!state?.levelUpPending) return;
  const badge = document.querySelector(".level-badge");
  const fill = document.querySelector(".level-progress__fill");

  if (badge) {
    badge.classList.remove("rv-levelup-badge-pulse");
    void badge.offsetWidth;
    badge.classList.add("rv-levelup-badge-pulse");
    badge.addEventListener("animationend", () => badge.classList.remove("rv-levelup-badge-pulse"), { once: true });
  }

  if (fill) {
    fill.classList.remove("rv-levelup-fill-pulse");
    void fill.offsetWidth;
    fill.classList.add("rv-levelup-fill-pulse");
    fill.addEventListener("animationend", () => fill.classList.remove("rv-levelup-fill-pulse"), { once: true });
  }

  // Clear the flag even when the badge is not on screen, so it never survives a reset.
  if (levelUpClearInFlight) return;
  levelUpClearInFlight = true;
  window.RVPopupState.dispatch({ type: "clearLevelUpPending" })
    .catch((error) => console.error("Revision Village Gamifier could not clear level-up flag:", error))
    .finally(() => {
      levelUpClearInFlight = false;
    });
}

function applyStateChange(nextState) {
  const prevState = currentState;
  currentState = nextState;

  if (currentRoute === "main" && !needsFullRerender(prevState, nextState) && patchMainView(nextState)) {
    triggerLevelUpBadgePulse(nextState);
    return;
  }

  render(currentRoute, currentDrillPath);
  requestAnimationFrame(() => triggerLevelUpBadgePulse(nextState));
}

function openExtensionPage(path) {
  chrome.tabs.create({ url: chrome.runtime.getURL(path) });
}

function handleActivation(event, target) {
  if (target.dataset.action === "open-options") {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
    return;
  }

  if (target.dataset.action === "open-shop") {
    event.preventDefault();
    openExtensionPage("pages/shop.html");
    return;
  }

  if (target.dataset.action === "toggle-disabled") {
    event.preventDefault();
    currentDisabled = !currentDisabled;
    window.RVPopupState.setDisabled(currentDisabled).catch((error) => {
      console.error("Revision Village Gamifier could not change tracking state:", error);
    });
    updateSyncPill();
    return;
  }

  if (target.dataset.route) {
    event.preventDefault();
    render(target.dataset.route, target.dataset.path || null);
  }
}

async function initialize() {
  const [state, disabled] = await Promise.all([
    window.RVPopupState.loadState(),
    window.RVPopupState.loadDisabled()
  ]);
  currentState = state;
  currentDisabled = disabled;
  render("main", null);
  requestAnimationFrame(() => triggerLevelUpBadgePulse(currentState));

  const app = document.getElementById("app");
  if (app && !app.dataset.routeBindingReady) {
    app.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest("[data-route], [data-action]")
        : null;
      if (target) handleActivation(event, target);
    });

    app.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") return;
      const target = event.target instanceof Element
        ? event.target.closest("[data-route], [data-action]")
        : null;
      if (!target || target.tagName === "BUTTON") return;
      handleActivation(event, target);
    });

    app.dataset.routeBindingReady = "true";
  }

  if (!hasStorageSubscription) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      const disabledChange = changes?.[window.RVPopupState.RV_DISABLED_KEY];
      if (disabledChange !== undefined) {
        currentDisabled = disabledChange.newValue === true;
        updateSyncPill();
      }
      const stateChange = changes?.[window.RVPopupState.RV_STORAGE_KEY];
      if (!stateChange) return;
      applyStateChange(window.RVPopupState.normalizeState(stateChange.newValue ?? null));
    });
    hasStorageSubscription = true;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier side panel failed:", error);
    const app = document.getElementById("app");
    if (app) {
      app.innerHTML = `
        <section class="view view--active">
          <header class="topbar">
            <div>
              <p class="eyebrow">Revision Village</p>
              <h1>Progress Gamifier</h1>
            </div>
          </header>
          <p class="status">Unable to load extension state.</p>
        </section>
      `;
    }
  });
});
