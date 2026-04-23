const RV_STORAGE_KEY = "rv_gamifier_state";
const SESSION_FLUSH_INTERVAL_MS = 15000;
const ACHIEVEMENT_INTERVAL_SECONDS = 300;
const QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
let achievementToastQueue = [];
let achievementToastActive = false;
const LEVEL_SEGMENTS = new Set(["sl", "hl"]);

function isInvalidatedError(error) {
  const message = String(error?.message ?? error).toLowerCase();
  return message.includes("extension context invalidated") || message.includes("context invalidated");
}

function isRevisionVillagePage() {
  return /(^|\.)revisionvillage\.com$/i.test(window.location.hostname);
}

function defaultState() {
  return {
    version: 1,
    profile: {
      name: null
    },
    visitedPages: 0,
    timeSpentMs: 0,
    timeSpentSeconds: 0,
    achievements: [],
    ranks: [],
    skills: [],
    pageTime: {},
    currentPagePath: null,
    currentQuestionPagePath: null,
    pageQuestionProgress: {}
  };
}

function normalizeState(snapshot) {
  const base = defaultState();
  const source = snapshot ?? {};

  return {
    ...base,
    ...source,
    profile: {
      ...base.profile,
      ...(source.profile ?? {})
    },
    achievements: [...(source.achievements ?? [])],
    ranks: [...(source.ranks ?? [])],
    skills: [...(source.skills ?? [])],
    pageTime: { ...(source.pageTime ?? {}) },
    pageQuestionProgress: { ...(source.pageQuestionProgress ?? {}) }
  };
}

function syncStateInPlace(target, snapshot) {
  const nextState = normalizeState(snapshot);

  for (const key of Object.keys(target)) {
    delete target[key];
  }

  Object.assign(target, nextState);
  return target;
}

function getLeafPath() {
  const segments = window.location.pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/-(sl|hl)$/i, ""))
    .filter((segment) => segment && !LEVEL_SEGMENTS.has(segment.toLowerCase()));
  return segments.length ? segments.join("/") : null;
}

function parseAnalyticsAttrs(rawAttrs) {
  if (!rawAttrs) return {};

  return rawAttrs.split(",").reduce((accumulator, entry) => {
    const [rawKey, ...rawValue] = entry.split(":");
    const key = rawKey?.trim();
    const value = rawValue.join(":").trim();
    if (key && value) accumulator[key] = value;
    return accumulator;
  }, {});
}

function getQuestionCompletionSnapshot() {
  const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
  const questions = new Map();

  for (const button of buttons) {
    const analyticsSource = button.closest(QUESTION_TOGGLE_SELECTOR) || button;
    const analytics = parseAnalyticsAttrs(analyticsSource.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef;
    if (!questionKey) continue;

    const existing = questions.get(questionKey) || {
      questionId: analytics.questionId || null,
      questionRef: analytics.questionRef || null,
      completed: false
    };

    const completionHost = button.closest("button, [role='button'], .MuiStack-root") || button;
    const isComplete = Boolean(completionHost.querySelector('[data-testid="CheckCircleIcon"]'));
    if (isComplete) existing.completed = true;
    questions.set(questionKey, existing);
  }

  const total = questions.size;
  const completed = [...questions.values()].filter((question) => question.completed).length;

  return { total, completed };
}

async function syncQuestionProgress(state) {
  const currentPath = getLeafPath();
  state.currentPagePath = currentPath;
  state.pageQuestionProgress = state.pageQuestionProgress ?? {};

  if (!currentPath) return saveState(state);

  const snapshot = getQuestionCompletionSnapshot();
  if (snapshot.total === 0) return saveState(state);

  state.pageQuestionProgress[currentPath] = {
    completed: snapshot.completed,
    total: snapshot.total,
    updatedAt: new Date().toISOString()
  };
  state.currentQuestionPagePath = currentPath;

  return saveState(state);
}

async function loadState() {
  const result = await chrome.storage.local.get(RV_STORAGE_KEY);
  return normalizeState(result[RV_STORAGE_KEY]);
}

async function saveState(state) {
  try {
    const latest = await loadState();
    const nextState = normalizeState({
      ...latest,
      ...state,
      profile: {
        ...(state.profile ?? {}),
        ...(latest.profile ?? {})
      },
      pageTime: {
        ...(latest.pageTime ?? {}),
        ...(state.pageTime ?? {})
      },
      pageQuestionProgress: {
        ...(latest.pageQuestionProgress ?? {}),
        ...(state.pageQuestionProgress ?? {})
      }
    });

    syncStateInPlace(state, nextState);
    await chrome.storage.local.set({ [RV_STORAGE_KEY]: nextState });
    return true;
  } catch (error) {
    stopTrackingOnContextLoss();
    return false;
  }
}

function getMilestoneCount(state) {
  return Math.floor((state.timeSpentSeconds ?? 0) / ACHIEVEMENT_INTERVAL_SECONDS);
}

function stopTrackingOnContextLoss() {
  if (typeof window.__rvGamifierStopTracking === "function") {
    window.__rvGamifierStopTracking();
  }
}

function buildGlassToast({ id, eyebrow, title, lede, metrics, accent = "teal" }) {
  if (document.getElementById(id)) return null;

  const panel = document.createElement("div");
  panel.id = id;
  panel.className = `rv-glass-toast rv-glass-toast--${accent}`;

  const metricsHtml = metrics
    .map(
      (metric) => `
        <div class="rv-glass-toast__metric">
          <span>${metric.label}</span>
          <strong>${metric.value}</strong>
        </div>`
    )
    .join("");

  panel.innerHTML = `
    <div class="rv-glass-toast__card" role="status" aria-live="polite" aria-label="${title}">
      <div class="rv-glass-toast__shine"></div>
      <div class="rv-glass-toast__header">
        <div>
          <p class="rv-glass-toast__eyebrow">${eyebrow}</p>
          <h2>${title}</h2>
        </div>
        <button type="button" aria-label="Dismiss" class="rv-glass-toast__close">×</button>
      </div>
      <p class="rv-glass-toast__lede">${lede}</p>
      <div class="rv-glass-toast__grid">${metricsHtml}</div>
    </div>
  `;

  return panel;
}

function attachGlassToastStyles() {
  if (document.getElementById("rv-gamifier-panel-style")) return;

  const style = document.createElement("style");
  style.id = "rv-gamifier-panel-style";
  style.textContent = `
    .rv-glass-toast {
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 2147483646;
      font-family: system-ui, sans-serif;
      pointer-events: none;
    }
    .rv-glass-toast__card {
      width: min(360px, calc(100vw - 40px));
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
      box-shadow:
        0 18px 42px rgba(2, 6, 23, 0.28),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 16px 16px 14px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      overflow: hidden;
      transform-origin: top right;
      opacity: 0;
      position: relative;
      will-change: transform, opacity, filter;
    }
    .rv-glass-toast__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-glass-toast h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-glass-toast__close {
      border: 0;
      background: rgba(255, 255, 255, 0.14);
      color: #ffffff;
      border-radius: 999px;
      width: 32px;
      height: 32px;
      cursor: pointer;
      font-size: 20px;
      line-height: 1;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
      pointer-events: auto;
    }
    .rv-glass-toast__lede {
      margin: 12px 0 14px;
      color: rgba(226, 232, 240, 0.92);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-glass-toast__metric {
      padding: 10px;
      border-radius: 14px;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .rv-glass-toast__metric span {
      display: block;
      font-size: 11px;
      color: rgba(226, 232, 240, 0.75);
      margin-bottom: 6px;
    }
    .rv-glass-toast__metric strong {
      font-size: 18px;
      color: #ffffff;
    }
    .rv-glass-toast__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.36), transparent 28%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.12), transparent 35%);
      pointer-events: none;
    }
    .rv-glass-toast--teal .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.88), rgba(15, 118, 110, 0.72));
    }
    .rv-glass-toast--amber .rv-glass-toast__card {
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.24), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(92, 40, 0, 0.88), rgba(245, 158, 11, 0.72));
    }
    .rv-glass-toast--enter .rv-glass-toast__card {
      animation: rv-glass-toast-enter 540ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .rv-glass-toast--exit .rv-glass-toast__card {
      animation: rv-glass-toast-exit 320ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    .rv-glass-toast--amber .rv-glass-toast__card {
      box-shadow:
        0 20px 48px rgba(120, 53, 15, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    }
    @keyframes rv-glass-toast-enter {
      0% {
        opacity: 0;
        transform: translate3d(24px, -18px, 0) scale(0.9) rotate(2deg);
        filter: blur(8px);
      }
      60% {
        opacity: 1;
        transform: translate3d(0, 2px, 0) scale(1.015) rotate(0deg);
        filter: blur(0);
      }
      100% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
    }
    @keyframes rv-glass-toast-exit {
      0% {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
        filter: blur(0);
      }
      100% {
        opacity: 0;
        transform: translate3d(18px, -10px, 0) scale(0.94);
        filter: blur(6px);
      }
    }
  `;

  document.documentElement.appendChild(style);
}

function mountGlassToast(panel, { autoDismissMs = 3800, onDismiss = null } = {}) {
  attachGlassToastStyles();
  panel.classList.add("rv-glass-toast--enter");

  const closeButton = panel.querySelector(".rv-glass-toast__close");
  const card = panel.querySelector(".rv-glass-toast__card");
  let removalTimer = null;
  let autoDismissTimer = null;
  let dismissed = false;

  const cleanup = () => {
    if (autoDismissTimer) window.clearTimeout(autoDismissTimer);
    if (removalTimer) window.clearTimeout(removalTimer);
    window.removeEventListener("keydown", onKeyDown);
  };

  const removePanel = () => {
    if (dismissed) return;
    dismissed = true;
    cleanup();
    panel.remove();
    if (typeof onDismiss === "function") onDismiss();
  };

  const dismiss = () => {
    if (dismissed || panel.classList.contains("rv-glass-toast--exit")) return;
    panel.classList.remove("rv-glass-toast--enter");
    panel.classList.add("rv-glass-toast--exit");
    if (autoDismissTimer) window.clearTimeout(autoDismissTimer);
    removalTimer = window.setTimeout(removePanel, 340);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") dismiss();
  };

  if (closeButton) closeButton.addEventListener("click", dismiss);
  window.addEventListener("keydown", onKeyDown);
  autoDismissTimer = window.setTimeout(dismiss, autoDismissMs);
  panel.addEventListener("animationend", (event) => {
    if (event.animationName === "rv-glass-toast-exit") {
      removePanel();
    }
  });

  document.documentElement.appendChild(panel);
  return { dismiss, card };
}

function renderBadge() {
  if (document.getElementById("rv-gamifier-badge")) return;

  const badge = document.createElement("div");
  badge.id = "rv-gamifier-badge";
  badge.textContent = "RV Gamifier active";
  badge.style.position = "fixed";
  badge.style.bottom = "16px";
  badge.style.right = "16px";
  badge.style.zIndex = "2147483647";
  badge.style.padding = "10px 12px";
  badge.style.borderRadius = "999px";
  badge.style.background = "rgba(17, 24, 39, 0.94)";
  badge.style.color = "#fff";
  badge.style.fontFamily = "system-ui, sans-serif";
  badge.style.fontSize = "12px";
  badge.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.18)";
  badge.style.pointerEvents = "none";
  document.documentElement.appendChild(badge);
}

function renderWelcomePanel(state) {
  if (document.getElementById("rv-gamifier-panel")) return;

  const panel = buildGlassToast({
    id: "rv-gamifier-panel",
    eyebrow: "Revision Village",
    title: "Progress Gamifier active",
    lede: "Tracking this session now. Your progress will sync to the popup dashboard.",
    metrics: [
      { label: "Pages", value: String(state.visitedPages) },
      { label: "Time", value: `${Math.floor((state.timeSpentSeconds ?? 0) / 60)}m` },
      { label: "Ranks", value: String((state.ranks ?? []).length) }
    ],
    accent: "teal"
  });

  if (!panel) return;
  mountGlassToast(panel, { autoDismissMs: 3600 });
}

function renderAchievementPanel(milestoneSeconds) {
  achievementToastQueue.push(milestoneSeconds);
  pumpAchievementToastQueue();
}

function pumpAchievementToastQueue() {
  if (achievementToastActive || achievementToastQueue.length === 0) return;

  const milestoneSeconds = achievementToastQueue.shift();
  const milestoneMinutes = milestoneSeconds / 60;
  const panel = buildGlassToast({
    id: `rv-achievement-panel-${milestoneSeconds}`,
    eyebrow: "Achievement unlocked",
    title: "Focus milestone unlocked",
    lede: `You just spent ${milestoneMinutes} minutes on Revision Village. Keep the streak going.`,
    metrics: [
      { label: "Focus", value: `${milestoneMinutes}m` },
      { label: "Reward", value: "+1" },
      { label: "Tier", value: "Bronze" }
    ],
    accent: "amber"
  });

  if (!panel) return;
  achievementToastActive = true;
  mountGlassToast(panel, {
    autoDismissMs: 4200,
    onDismiss: () => {
      achievementToastActive = false;
      pumpAchievementToastQueue();
    }
  });
}

async function updateTimeSpent(state, elapsedMs, { force = false } = {}) {
  if (elapsedMs <= 0) return;

  const previousMilestoneCount = getMilestoneCount(state);
  state.timeSpentMs = (state.timeSpentMs ?? state.timeSpentSeconds * 1000 ?? 0) + elapsedMs;
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1000);

  const leafPath = getLeafPath();
  if (leafPath) {
    state.pageTime = state.pageTime ?? {};
    state.pageTime[leafPath] = (state.pageTime[leafPath] ?? 0) + elapsedMs;
  }
  const currentMilestoneCount = getMilestoneCount(state);

  if (currentMilestoneCount > previousMilestoneCount) {
    const unlocked = state.achievements ?? [];
    for (let milestoneIndex = previousMilestoneCount + 1; milestoneIndex <= currentMilestoneCount; milestoneIndex += 1) {
      const milestoneSeconds = milestoneIndex * ACHIEVEMENT_INTERVAL_SECONDS;
      const achievementId = `focus-${milestoneSeconds}`;
      if (!unlocked.some((achievement) => achievement.id === achievementId)) {
        unlocked.push({
          id: achievementId,
          type: "focus-milestone",
          title: `${milestoneSeconds / 60}-minute focus`,
          unlockedAt: new Date().toISOString()
        });
        renderAchievementPanel(milestoneSeconds);
      }
    }
    state.achievements = unlocked;
  }

  if (force || elapsedMs >= 1000 || state.timeSpentSeconds > 0) {
    const saved = await saveState(state);
    if (!saved) return false;
  }

  return true;
}

async function initialize() {
  if (!isRevisionVillagePage()) return;

  const state = await loadState();
  state.visitedPages += 1;
  state.lastSeenAt = new Date().toISOString();
  state.currentPagePath = getLeafPath();
  await saveState(state);
  renderBadge();
  renderWelcomePanel(state);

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

  const stopTracking = () => {
    if (stopped) return;
    stopped = true;
    if (flushTimer) window.clearInterval(flushTimer);
    if (questionPollTimer) window.clearInterval(questionPollTimer);
    if (questionSyncTimer) window.clearTimeout(questionSyncTimer);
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
