import { RV_DISABLED_KEY } from "../core/constants.js";
import { SESSION_DISABLED_KEY } from "./constants.js";
import { dispatch, openSessionPort, readDisabledFlag, readState } from "./messaging.js";
import { getPageKey } from "./rv-page.js";
import { collectSyncPayload, readAccessToken } from "./rv-api.js";
import { isRevisionVillagePage } from "./utils/url.js";
import { createQuestionTracker } from "./tracking/questions.js";
import { createTimeTracker } from "./tracking/time.js";
import * as ui from "./ui/index.js";

const SYNC_MIN_INTERVAL_MS = 10 * 60 * 1000;
let syncing = false;

let starting = false;
let instance = null;
let welcomeShown = false;

function isSessionDisabled() {
  try {
    return window.sessionStorage.getItem(SESSION_DISABLED_KEY) === "1";
  } catch (error) {
    return false;
  }
}

function markSessionDisabled() {
  try {
    window.sessionStorage.setItem(SESSION_DISABLED_KEY, "1");
  } catch (error) {
    console.warn("RV Gamifier: session disable could not be stored", error);
  }
}

function newSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rv-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Every dispatch result is surfaced through the in-page UI (toasts, level-up, sounds).
async function send(event) {
  const response = await dispatch(event);
  if (response?.ok && response.effects) {
    try {
      ui.presentEffects(response.effects, response.state);
    } catch (error) {
      console.warn("RV Gamifier: effect rendering failed", error);
    }
  }
  return response;
}

// Pulls the account's own Revision Village history (docs/rv-api.md) and hands it to the
// background as one `rvSync` event. Never blocks tracking, never throws, never logs a
// token: a failure is a single console.info line and the next page visit tries again.
async function runSync({ force = false } = {}) {
  if (syncing) return null;
  syncing = true;
  try {
    if (!readAccessToken()) return null;
    if (!force) {
      const state = await readState();
      const lastSyncedAt = Date.parse(state?.rvSync?.syncedAt ?? "");
      if (Number.isFinite(lastSyncedAt) && Date.now() - lastSyncedAt < SYNC_MIN_INTERVAL_MS) {
        return null;
      }
    }
    const event = await collectSyncPayload();
    if (!event) return null;
    return await send(event);
  } catch (error) {
    console.info("RV Gamifier: Revision Village sync skipped", error?.kind || error?.message || "failed");
    return null;
  } finally {
    syncing = false;
  }
}

function startTracking() {
  let sessionId = newSessionId();
  let currentPageKey = getPageKey();
  let tornDown = false;
  let dismissWelcome = null;
  // The background ends the session when this port drops (same-tab navigation, close,
  // BFCache entry), so no endSession message is sent from the dying page.
  let sessionPort = openSessionPort(sessionId);

  const timeTracker = createTimeTracker({ send, pageKey: currentPageKey });
  const questionTracker = createQuestionTracker({
    send,
    ui,
    onPathChange: async ({ pageKey }) => {
      currentPageKey = pageKey;
      await timeTracker.setPageKey(pageKey);
      await send({ type: "visit", pageKey });
    }
  });

  // Disable / context loss must NOT break the question streak (popup audit P2):
  // `detach` tells the background this disconnect is deliberate.
  function closeSessionPort({ detach }) {
    try {
      if (detach) sessionPort.detach();
      else sessionPort.close();
    } catch (error) {
      /* port already gone */
    }
  }

  function stop({ detach = true } = {}) {
    if (tornDown) return;
    tornDown = true;
    closeSessionPort({ detach });
    window.removeEventListener("pagehide", handlePageHide);
    window.removeEventListener("pageshow", handlePageShow);
    questionTracker.stop();
    timeTracker.flush({ force: true }).catch(() => {});
    timeTracker.stop();
    if (typeof dismissWelcome === "function") {
      try {
        dismissWelcome();
      } catch (error) {
        /* welcome already gone */
      }
      dismissWelcome = null;
    }
    try {
      ui.teardownUI();
    } catch (error) {
      console.warn("RV Gamifier: UI teardown failed", error);
    }
    if (window.__rvGamifierStopTracking === stop) delete window.__rvGamifierStopTracking;
    if (instance?.stop === stop) instance = null;
  }

  function handlePageHide(event) {
    timeTracker.flush({ force: true }).catch(() => {});
    if (event?.persisted) {
      // Back/forward cache: the page may come back, so keep the instance alive. The port
      // drops while frozen, which ends this session; pageshow starts a fresh one.
      timeTracker.pause();
      questionTracker.pause();
      return;
    }
    // Real unload: let the port disconnect end the session in the background.
    stop({ detach: false });
  }

  function handlePageShow(event) {
    if (!event?.persisted || tornDown) return;
    closeSessionPort({ detach: false });
    sessionId = newSessionId();
    sessionPort = openSessionPort(sessionId);
    timeTracker.resume();
    questionTracker.resume();
  }

  instance = { stop };
  window.__rvGamifierStopTracking = stop;

  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("pageshow", handlePageShow);

  try {
    ui.attachStyles();
    ui.renderBadge();
  } catch (error) {
    console.warn("RV Gamifier: UI bootstrap failed", error);
  }

  timeTracker.start();
  questionTracker.start();

  return (async () => {
    const response = await send({ type: "visit", pageKey: currentPageKey });
    // Account sync runs detached: tracking must never wait on the RV API. This is the
    // initial visit only, so a BFCache restore (pageshow) never triggers a sync.
    if (!tornDown) {
      runSync().catch(() => {});
    }
    if (tornDown || !response?.ok || welcomeShown) return;
    welcomeShown = true;
    try {
      dismissWelcome = ui.showWelcome(response.state, {
        // Audit M11: the pre-visit timestamp, not the one `visit` just wrote.
        previousSeenAt: response.effects?.previousSeenAt ?? null,
        onDisableSession: () => {
          markSessionDisabled();
          stop();
        }
      });
    } catch (error) {
      console.warn("RV Gamifier: welcome screen failed", error);
    }
  })();
}

async function initialize() {
  if (!isRevisionVillagePage()) return;
  // Audit M7: both guards are set before the first await.
  if (instance || starting) return;
  starting = true;
  try {
    if (isSessionDisabled()) return;
    if (await readDisabledFlag()) return;
    if (instance) return;
    await startTracking();
  } finally {
    starting = false;
  }
}

// Debug handle: forces a sync regardless of the 10-minute cooldown.
window.__rvGamifierSyncNow = () => runSync({ force: true });

try {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[RV_DISABLED_KEY]) return;
    if (changes[RV_DISABLED_KEY].newValue === true) {
      instance?.stop();
      return;
    }
    initialize().catch((error) => {
      console.error("RV Gamifier: re-enable failed", error);
    });
  });
} catch (error) {
  console.warn("RV Gamifier: could not watch the disabled flag", error);
}

initialize().catch((error) => {
  console.error("Revision Village Gamifier content script failed:", error);
});
