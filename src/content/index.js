import { RV_STORAGE_KEY, SESSION_FLUSH_INTERVAL_MS } from "./constants.js";
import { isInvalidatedError, stopTrackingOnContextLoss } from "./utils/errors.js";
import { isRevisionVillagePage, getLeafPath } from "./utils/url.js";
import { syncStateInPlace } from "./state/schema.js";
import { loadState, saveState } from "./state/storage.js";
import { renderBadge } from "./ui/badge.js";
import { buildWelcomeScreen, mountWelcomeScreen } from "./ui/welcome/index.js";
import { showDifficultyPopup } from "./ui/difficulty-popup.js";
import { pumpAchievementToastQueue } from "./gamification/achievements.js";
import { saveDifficultyRating } from "./gamification/xp.js";
import { syncQuestionProgress, attachToggleClickListeners } from "./tracking/questions.js";
import { updateTimeSpent } from "./tracking/time.js";

let welcomeShown = false;
let isRunning = false;

async function initialize() {
  if (!isRevisionVillagePage()) return;

  const disabledCheck = await new Promise((resolve) => {
    chrome.storage.local.get("rv_gamifier_disabled", (r) => resolve(r.rv_gamifier_disabled === true));
  });
  if (disabledCheck) return;
  if (isRunning) return;
  isRunning = true;

  const state = await loadState();
  state.visitedPages += 1;
  state.lastSeenAt = new Date().toISOString();
  state.currentPagePath = getLeafPath();
  await saveState(state);
  renderBadge();

  let dismissWelcomeScreen = null;
  if (!welcomeShown) {
    welcomeShown = true;
    const screen = buildWelcomeScreen(state);
    if (screen) {
      dismissWelcomeScreen = mountWelcomeScreen(screen, {
        onDisable: () => stopTrackingOnContextLoss()
      });
    }
  }

  let lastFlush = Date.now();
  let isVisible = document.visibilityState === "visible";
  let flushTimer = null;
  let stopped = false;
  let questionSyncTimer = null;
  let questionPollTimer = null;
  let observedPath = window.location.pathname;

  const handleStorageChange = (changes, areaName) => {
    if (areaName !== "local") return;
    if (!changes?.[RV_STORAGE_KEY]) return;

    syncStateInPlace(state, changes[RV_STORAGE_KEY].newValue);
  };

  const scheduleQuestionSync = () => {
    if (stopped) return;
    if (questionSyncTimer) window.clearTimeout(questionSyncTimer);
    questionSyncTimer = window.setTimeout(() => {
      syncQuestionProgress(state).catch((error) => {
        if (isInvalidatedError(error)) {
          stopTrackingOnContextLoss();
          return;
        }
        console.error("Revision Village Gamifier question sync failed:", error);
      });
    }, 180);
  };

  const observer = new MutationObserver(() => {
    const nextPath = window.location.pathname;
    if (nextPath !== observedPath) {
      observedPath = nextPath;
      state.currentPagePath = getLeafPath();
    }
    scheduleQuestionSync();
  });

  const showDiff = (questionKey, state) => showDifficultyPopup(questionKey, state, {
    saveDifficultyRating: (key, payload, st) => saveDifficultyRating(key, payload, st, saveState),
    onAfterDismiss: pumpAchievementToastQueue
  });

  const removeToggleListeners = attachToggleClickListeners(state, () => stopped, showDiff);

  const stopTracking = () => {
    if (stopped) return;
    stopped = true;
    isRunning = false;
    if (flushTimer) window.clearInterval(flushTimer);
    if (questionPollTimer) window.clearInterval(questionPollTimer);
    if (questionSyncTimer) window.clearTimeout(questionSyncTimer);
    if (typeof dismissWelcomeScreen === "function") dismissWelcomeScreen();
    removeToggleListeners();
    observer.disconnect();
    chrome.storage.onChanged.removeListener(handleStorageChange);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", handlePageHide);
    window.removeEventListener("beforeunload", handlePageHide);
  };
  window.__rvGamifierStopTracking = stopTracking;

  const flushTime = async ({ force = false } = {}) => {
    if (stopped) return;
    if (!isVisible) {
      lastFlush = Date.now();
      return;
    }

    const now = Date.now();
    const elapsed = now - lastFlush;
    lastFlush = now;
    if (elapsed > 0) {
      try {
        const updated = await updateTimeSpent(state, elapsed, { force });
        if (updated === false) stopTracking();
      } catch (error) {
        stopTrackingOnContextLoss();
        return;
      }
    }
  };

  const handleVisibilityChange = async () => {
    isVisible = document.visibilityState === "visible";
    if (isVisible) {
      lastFlush = Date.now();
      return;
    }
    await flushTime({ force: true });
  };

  const handlePageHide = async () => {
    try {
      await flushTime({ force: true });
    } finally {
      stopTracking();
    }
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("beforeunload", handlePageHide);
  chrome.storage.onChanged.addListener(handleStorageChange);
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  scheduleQuestionSync();
  questionPollTimer = window.setInterval(() => {
    scheduleQuestionSync();
  }, 2000);

  flushTimer = window.setInterval(() => {
    flushTime().catch((error) => {
      if (isInvalidatedError(error)) {
        stopTrackingOnContextLoss();
        return;
      }
      stopTrackingOnContextLoss();
    });
  }, SESSION_FLUSH_INTERVAL_MS);
}

initialize().catch((error) => {
  console.error("Revision Village Gamifier content script failed:", error);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || changes.rv_gamifier_disabled === undefined) return;
  const nowDisabled = changes.rv_gamifier_disabled.newValue === true;
  if (nowDisabled) {
    if (typeof window.__rvGamifierStopTracking === "function") {
      window.__rvGamifierStopTracking();
    }
  } else {
    initialize().catch((error) => {
      console.error("Revision Village Gamifier re-initialize failed:", error);
    });
  }
});
