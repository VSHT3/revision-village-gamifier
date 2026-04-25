const ROUTE_VIEW_MAP = {
  main: "main",
  achievements: "achievements",
  "chronos-lord": "chronosLord",
  "chronos-overall": "chronosOverall",
  "chronos-questionbank": "chronosQuestionbank",
  "chronos-subject": "chronosSubject",
  "time-spent": "timeSpent"
};

const RV_DISABLED_KEY = "rv_gamifier_disabled";

let currentRoute = "main";
let currentDrillPath = null;
let currentState = null;
let currentDisabled = false;
let hasStorageSubscription = false;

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

function updateSyncPill() {
  const syncPill = document.getElementById("sync-state");
  if (!syncPill) return;
  const label = currentDisabled ? "Inactive" : (currentState ? "Active" : "Waiting");
  syncPill.classList.toggle("sync-pill--inactive", currentDisabled);
  syncPill.title = currentDisabled ? "Click to enable" : "Click to disable";
  const textNode = syncPill.lastChild;
  if (textNode && textNode.nodeType === Node.TEXT_NODE) {
    if (textNode.textContent !== label) textNode.textContent = label;
  } else {
    syncPill.textContent = label;
  }
}

function patchMainView(prevState, nextState) {
  if (currentRoute !== "main") return false;

  const root = document.getElementById("app");
  if (!root || !root.querySelector("#question-progress")) return false;

  const {
    formatTime,
    getTimeAchievements,
    getNormalizedPageTime,
    getSectionTime,
    getCurrentPageQuestionProgress,
    formatPathLabel,
    getBraincells,
    getQuestionStreakShields
  } = window.RVPopupState;

  const progress = getCurrentPageQuestionProgress(nextState);
  const questionLabel = progress ? `${progress.completed} / ${progress.total}` : "—";
  const questionMeta = progress ? formatPathLabel(progress.path) : "No current page tracked";

  setText("question-progress", questionLabel);
  setText("question-page-label", `Current page: ${questionMeta}`);
  setText("time-spent", formatTime(nextState?.timeSpentSeconds ?? 0));
  setText("achievement-count", String(nextState?.achievements?.length ?? 0));
  setText("braincells-balance", `${getBraincells(nextState)} BC`);

  const qs = nextState?.questionStreak?.current ?? 0;
  setText("question-streak-count", qs > 0 ? `${qs}` : "—");
  const qsStatEl = document.getElementById("question-streak-stat");
  if (qsStatEl) {
    const shields = getQuestionStreakShields(nextState);
    const streakTitle = qs > 0 ? `${(1 + qs * 0.1).toFixed(1)}x XP` : "First try = streak";
    qsStatEl.title = `${streakTitle}${shields > 0 ? ` · ${shields} shield${shields === 1 ? "" : "s"}` : ""}`;
  }

  const pageTime = getNormalizedPageTime(nextState?.pageTime ?? {});
  const statSlots = root.querySelectorAll(".stats .stat");
  if (statSlots.length >= 7) {
    const qbStrong = statSlots[4].querySelector("strong");
    const fcStrong = statSlots[5].querySelector("strong");
    if (qbStrong) {
      const next = formatTime(getSectionTime(pageTime, "questionbank"));
      if (qbStrong.textContent !== next) qbStrong.textContent = next;
    }
    if (fcStrong) {
      const next = formatTime(getSectionTime(pageTime, "flashcards"));
      if (fcStrong.textContent !== next) fcStrong.textContent = next;
    }
  }

  updateSyncPill();

  const progressFill = root.querySelector(".level-progress__fill");
  const progressPct = root.querySelector(".level-progress__meta strong");
  const pct = nextState?.progression?.progressPercent ?? 0;
  if (progressFill) progressFill.style.width = `${pct}%`;
  if (progressPct && progressPct.textContent !== `${pct}%`) progressPct.textContent = `${pct}%`;

  return true;
}

function needsFullRerender(prevState, nextState) {
  if (!prevState || !nextState) return true;

  const prevAch = prevState.achievements?.length ?? 0;
  const nextAch = nextState.achievements?.length ?? 0;
  if (prevAch !== nextAch) return true;

  if ((prevState.profile?.name || null) !== (nextState.profile?.name || null)) return true;
  if ((prevState.profile?.titleOverride || null) !== (nextState.profile?.titleOverride || null)) return true;

  const prevLevel = prevState.progression?.level ?? 1;
  const nextLevel = nextState.progression?.level ?? 1;
  if (prevLevel !== nextLevel) return true;

  return false;
}

function triggerLevelUpBadgePulse(state) {
  if (!state?.levelUpPending) return;
  const badge = document.querySelector(".level-badge");
  const fill = document.querySelector(".level-progress__fill");
  if (!badge) return;

  badge.classList.remove("rv-levelup-badge-pulse");
  void badge.offsetWidth;
  badge.classList.add("rv-levelup-badge-pulse");
  badge.addEventListener("animationend", () => badge.classList.remove("rv-levelup-badge-pulse"), { once: true });

  if (fill) {
    fill.classList.remove("rv-levelup-fill-pulse");
    void fill.offsetWidth;
    fill.classList.add("rv-levelup-fill-pulse");
    fill.addEventListener("animationend", () => fill.classList.remove("rv-levelup-fill-pulse"), { once: true });
  }

  chrome.storage.local.get("rv_gamifier_state", (result) => {
    const s = result["rv_gamifier_state"] ?? {};
    delete s.levelUpPending;
    chrome.storage.local.set({ rv_gamifier_state: s });
  });
}

function applyStateChange(nextState) {
  const prevState = currentState;
  currentState = nextState;

  if (currentRoute === "main" && !needsFullRerender(prevState, nextState)) {
    if (patchMainView(prevState, nextState)) {
      triggerLevelUpBadgePulse(nextState);
      return;
    }
  }

  render(currentRoute, currentDrillPath);
  requestAnimationFrame(() => triggerLevelUpBadgePulse(nextState));
}

function openExtensionPage(path) {
  chrome.tabs.create({ url: chrome.runtime.getURL(path) });
}

async function initialize() {
  const [stateResult, disabledResult] = await Promise.all([
    window.RVPopupState.loadState(),
    chrome.storage.local.get(RV_DISABLED_KEY)
  ]);
  currentState = stateResult;
  currentDisabled = disabledResult[RV_DISABLED_KEY] === true;
  render("main", null);
  requestAnimationFrame(() => triggerLevelUpBadgePulse(currentState));

  const app = document.getElementById("app");
  if (app && !app.dataset.routeBindingReady) {
    app.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest("[data-route], [data-action]")
        : null;
      if (!target) return;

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
        chrome.storage.local.set({ [RV_DISABLED_KEY]: currentDisabled });
        updateSyncPill();
        return;
      }

      event.preventDefault();
      const path = target.dataset.path || null;
      render(target.dataset.route || "main", path);
    });
    app.dataset.routeBindingReady = "true";
  }

  if (!hasStorageSubscription) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (changes?.[RV_DISABLED_KEY] !== undefined) {
        currentDisabled = changes[RV_DISABLED_KEY].newValue === true;
        updateSyncPill();
      }
      if (!changes?.rv_gamifier_state) return;

      applyStateChange(changes.rv_gamifier_state.newValue ?? null);
    });
    hasStorageSubscription = true;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier popup failed:", error);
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
