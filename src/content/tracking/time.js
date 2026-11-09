import { IDLE_TIMEOUT_MS, MAX_TIME_DELTA_MS } from "../../core/constants.js";
import { ACTIVITY_EVENTS, MIN_FLUSH_MS, SESSION_FLUSH_INTERVAL_MS } from "../constants.js";

// Accrues study time for the current pageKey and flushes it to the background as
// `time` events. Never writes storage itself (contract §1).
export function createTimeTracker({ send, pageKey }) {
  let currentPageKey = pageKey;
  let pendingMs = 0;
  let lastTick = Date.now();
  let lastInputAt = Date.now();
  let accruing = document.visibilityState === "visible";
  let suspended = false;
  let stopped = false;
  let flushTimer = null;

  const markActivity = () => {
    lastInputAt = Date.now();
  };

  // Moves the clock forward, crediting only the part of the window that was both
  // visible and within IDLE_TIMEOUT_MS of the last user input.
  function collect() {
    const now = Date.now();
    const since = lastTick;
    lastTick = now;
    if (stopped || suspended || !accruing) return;

    const idleBoundary = lastInputAt + IDLE_TIMEOUT_MS;
    if (since >= idleBoundary) return;

    let delta = Math.min(now, idleBoundary) - since;
    if (!Number.isFinite(delta) || delta <= 0) return;
    // Sleep / suspended-timer gaps must not be credited as study time.
    if (delta > MAX_TIME_DELTA_MS) delta = MAX_TIME_DELTA_MS;
    pendingMs += delta;
  }

  async function flush({ force = false } = {}) {
    collect();
    if (pendingMs <= 0) return;
    if (pendingMs < MIN_FLUSH_MS && !force) return;

    const targetPageKey = currentPageKey;
    while (pendingMs > 0) {
      const elapsedMs = Math.min(Math.round(pendingMs), MAX_TIME_DELTA_MS);
      pendingMs -= elapsedMs;
      if (elapsedMs <= 0) break;
      await send({ type: "time", pageKey: targetPageKey, elapsedMs });
    }
    pendingMs = 0;
  }

  // Audit H1: time accrued before the tab was hidden is collected while the
  // accrual flag is still on, then the flag flips.
  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      lastTick = Date.now();
      lastInputAt = Date.now();
      accruing = true;
      return;
    }
    collect();
    accruing = false;
    flush({ force: true }).catch(() => {});
  };

  function start() {
    if (flushTimer !== null) return;
    lastTick = Date.now();
    lastInputAt = Date.now();
    accruing = document.visibilityState === "visible";
    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, markActivity, { passive: true, capture: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    flushTimer = window.setInterval(() => {
      flush().catch(() => {});
    }, SESSION_FLUSH_INTERVAL_MS);
  }

  async function setPageKey(nextPageKey) {
    if (nextPageKey === currentPageKey) return;
    // Audit L2: the previous page's time belongs to the previous pageKey.
    await flush({ force: true });
    currentPageKey = nextPageKey;
    lastTick = Date.now();
  }

  function pause() {
    collect();
    suspended = true;
  }

  function resume() {
    suspended = false;
    lastTick = Date.now();
    lastInputAt = Date.now();
    accruing = document.visibilityState === "visible";
  }

  function stop() {
    stopped = true;
    if (flushTimer !== null) {
      window.clearInterval(flushTimer);
      flushTimer = null;
    }
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    for (const eventName of ACTIVITY_EVENTS) {
      window.removeEventListener(eventName, markActivity, { capture: true });
    }
  }

  return { start, stop, flush, pause, resume, setPageKey, getPageKey: () => currentPageKey };
}
