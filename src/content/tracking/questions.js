import {
  QUESTION_POLL_INTERVAL_MS,
  QUESTION_SYNC_DEBOUNCE_MS,
  QUESTION_SYNC_MAX_WAIT_MS
} from "../constants.js";
import {
  collectQuestions,
  getPageKey,
  getQuestionMeta,
  getSkillPayload,
  readAnswerOutcome,
  readPageContext,
  resetPageContext
} from "../rv-page.js";

// Watches RV question cards, reports page progress and completions, and drives the
// in-page rating popup. All state changes go through `send` (background single writer).
export function createQuestionTracker({ send, ui, onPathChange }) {
  let currentPageKey = getPageKey();
  let observedPath = window.location.pathname;
  let observer = null;
  let debounceTimer = null;
  let pollTimer = null;
  let lastRunAt = 0;
  let stopped = true;
  let paused = false;
  let syncing = false;
  let resyncQueued = false;

  // null until the first sync of this page: the questions already ticked on arrival are
  // server-side completions and must not be re-counted as completed now (audit H4).
  let knownCompleted = null;
  let lastProgress = null;

  async function handleCompletion(entry) {
    const meta = getQuestionMeta(entry);
    const response = await send({
      type: "questionCompleted",
      questionKey: entry.key,
      pageKey: currentPageKey,
      meta
    });
    if (!response?.ok) return false;
    if (!response.effects?.awaitRating) return true;

    try {
      ui.queueRatingPopup({
        questionKey: entry.key,
        meta,
        // RV's own right/wrong marking for multiple choice; null → the student self-reports.
        answer: readAnswerOutcome(entry),
        state: response.state,
        onSubmit: (rating) => {
          const event = {
            type: "rateQuestion",
            questionKey: entry.key,
            understood: rating?.understood === true,
            firstTry: rating?.firstTry === true
          };
          // Only sent when RV publishes no difficulty of its own; `null` would read as 0.
          if (Number.isFinite(rating?.selfRating)) event.selfRating = rating.selfRating;
          send(event).catch(() => {});
        },
        onSkip: () => {}
      });
    } catch (error) {
      console.warn("RV Gamifier: rating popup failed", error);
    }
    return true;
  }

  async function sync() {
    if (stopped || paused) return;
    if (syncing) {
      resyncQueued = true;
      return;
    }
    syncing = true;
    lastRunAt = Date.now();

    try {
      const questions = collectQuestions(currentPageKey);
      if (questions.size === 0) {
        if (knownCompleted === null) knownCompleted = new Set();
        return;
      }

      const completedEntries = [...questions.values()].filter((entry) => entry.completed);
      const completedKeys = completedEntries.map((entry) => entry.key);

      if (knownCompleted === null) {
        knownCompleted = new Set(completedKeys);
      } else {
        const newlyCompleted = completedEntries.filter((entry) => !knownCompleted.has(entry.key));
        const nextKnown = new Set(completedKeys);
        knownCompleted = nextKnown;
        for (const entry of newlyCompleted) {
          const delivered = await handleCompletion(entry);
          // A rejected dispatch stays unknown so the next sync tick retries it once.
          if (!delivered) nextKnown.delete(entry.key);
          if (stopped) return;
        }
      }

      const completed = completedKeys.length;
      const total = questions.size;
      // Audit M3: only talk to the background when the numbers actually moved.
      if (lastProgress && lastProgress.completed === completed && lastProgress.total === total) return;
      lastProgress = { completed, total };

      const context = readPageContext();
      const skill = getSkillPayload(context);
      const event = { type: "pageProgress", pageKey: currentPageKey, completed, total };
      if (skill) event.skill = skill;
      await send(event);
    } finally {
      syncing = false;
      if (resyncQueued && !stopped) {
        resyncQueued = false;
        sync().catch(() => {});
      }
    }
  }

  function runSync() {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    sync().catch((error) => console.warn("RV Gamifier: question sync failed", error));
  }

  // Debounce with a max-wait so constant MUI churn cannot starve the sync (audit M2).
  function scheduleSync() {
    if (stopped || paused) return;
    if (Date.now() - lastRunAt >= QUESTION_SYNC_MAX_WAIT_MS) {
      runSync();
      return;
    }
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(runSync, QUESTION_SYNC_DEBOUNCE_MS);
  }

  async function checkPathChange() {
    const path = window.location.pathname;
    if (path === observedPath) return false;
    observedPath = path;

    const nextPageKey = getPageKey();
    if (nextPageKey === currentPageKey) return false;

    const previousPageKey = currentPageKey;
    currentPageKey = nextPageKey;
    knownCompleted = null;
    lastProgress = null;
    resetPageContext();

    if (typeof onPathChange === "function") {
      await onPathChange({ previousPageKey, pageKey: nextPageKey });
    }
    return true;
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    paused = false;
    observer = new MutationObserver(scheduleSync);
    observer.observe(document.body ?? document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-testid", "data-analytics-attrs"]
    });
    pollTimer = window.setInterval(() => {
      checkPathChange()
        .then(() => runSync())
        .catch((error) => console.warn("RV Gamifier: question poll failed", error));
    }, QUESTION_POLL_INTERVAL_MS);
    runSync();
  }

  function pause() {
    paused = true;
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  function resume() {
    if (stopped) return;
    paused = false;
    runSync();
  }

  function stop() {
    stopped = true;
    paused = false;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  return { start, stop, pause, resume, syncNow: runSync, getPageKey: () => currentPageKey };
}
