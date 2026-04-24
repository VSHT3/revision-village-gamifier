const RV_STORAGE_KEY = "rv_gamifier_state";
const SESSION_FLUSH_INTERVAL_MS = 15000;
const ACHIEVEMENT_INTERVAL_SECONDS = 300;
const QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
let achievementToastQueue = [];
let achievementToastActive = false;
let difficultyPopupActive = false;
let pendingDifficultyTimer = null;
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
    pageQuestionProgress: {},
    questionDifficulty: {},
    progression: { level: 1, xp: 0, progressPercent: 0 }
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
    pageQuestionProgress: { ...(source.pageQuestionProgress ?? {}) },
    questionDifficulty: { ...(source.questionDifficulty ?? {}) }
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
  if (snapshot.total === 0) {
    state.currentQuestionPagePath = null;
    return saveState(state);
  }

  state.pageQuestionProgress[currentPath] = {
    completed: snapshot.completed,
    total: snapshot.total,
    updatedAt: new Date().toISOString()
  };
  state.currentQuestionPagePath = currentPath;

  return saveState(state);
}

function getDetailedQuestionSnapshot() {
  const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
  const result = new Map();

  buttons.forEach((button, index) => {
    const analytics = parseAnalyticsAttrs(button.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef || `${getLeafPath()}:${index}`;
    const completionHost = button.closest("button, [role='button'], .MuiStack-root") || button;
    const completed = Boolean(completionHost.querySelector('[data-testid="CheckCircleIcon"]'));
    result.set(questionKey, { completed, index });
  });

  return result;
}

const MAX_LEVEL = 50;

function xpForLevel(level) {
  // Each level needs 100 + (level-1)*20 XP. Level 1→2 = 100, Level 10→11 = 280, Level 49→50 = 1060.
  return 100 + (level - 1) * 20;
}

async function awardXP(xp, state) {
  const progression = state.progression ?? { level: 1, xp: 0, progressPercent: 0 };
  let totalXP = (progression.xp ?? 0) + xp;
  let level = progression.level ?? 1;

  while (level < MAX_LEVEL) {
    const needed = xpForLevel(level);
    if (totalXP < needed) break;
    totalXP -= needed;
    level += 1;
  }
  if (level >= MAX_LEVEL) totalXP = Math.min(totalXP, xpForLevel(MAX_LEVEL) - 1);

  state.progression = {
    level,
    xp: totalXP,
    progressPercent: Math.round((totalXP / xpForLevel(level)) * 100)
  };
}

async function saveDifficultyRating(questionKey, { rating, understood, firstTry, xp }, state) {
  state.questionDifficulty = state.questionDifficulty ?? {};
  state.questionDifficulty[questionKey] = { rating, understood, firstTry, xp, ratedAt: new Date().toISOString() };
  await awardXP(xp, state);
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
      },
      questionDifficulty: {
        ...(latest.questionDifficulty ?? {}),
        ...(state.questionDifficulty ?? {})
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

    /* ── Difficulty popup ── */
    #rv-difficulty-popup {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.55);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      font-family: system-ui, sans-serif;
    }
    .rv-diff__card {
      position: relative;
      width: min(380px, calc(100vw - 40px));
      border-radius: 24px;
      color: #ecfeff;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.06)),
        linear-gradient(160deg, rgba(8, 47, 73, 0.92), rgba(15, 118, 110, 0.80));
      box-shadow:
        0 24px 56px rgba(2, 6, 23, 0.36),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
      border: 1px solid rgba(255, 255, 255, 0.22);
      padding: 20px 20px 18px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      overflow: hidden;
      will-change: transform, opacity, filter;
    }
    .rv-diff__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.32), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 255, 255, 0.10), transparent 36%);
      pointer-events: none;
    }
    .rv-diff__header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__eyebrow {
      margin: 0 0 4px;
      font-size: 11px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: rgba(236, 254, 255, 0.78);
      font-weight: 700;
    }
    .rv-diff__header h2 {
      margin: 0;
      font-size: 18px;
      line-height: 1.15;
      color: #ffffff;
    }
    .rv-diff__close {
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
      flex-shrink: 0;
    }
    .rv-diff__lede {
      margin: 12px 0 16px;
      color: rgba(226, 232, 240, 0.88);
      font-size: 13px;
      line-height: 1.45;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val-display {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 4px;
      margin-bottom: 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__val {
      font-size: 42px;
      font-weight: 800;
      color: #4ade80;
      line-height: 1;
      letter-spacing: -0.04em;
      transition: color 220ms ease;
    }
    .rv-diff__val-label {
      font-size: 16px;
      color: rgba(226, 232, 240, 0.5);
      font-weight: 500;
    }
    .rv-diff__slider-row {
      position: relative;
      z-index: 1;
      margin-bottom: 0;
    }
    .rv-diff__slider {
      width: 100%;
      display: block;
      -webkit-appearance: none;
      appearance: none;
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(to right, var(--rv-diff-fill, #4ade80) 0%, var(--rv-diff-fill, #4ade80) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) var(--rv-diff-pct, 50%), rgba(255, 255, 255, 0.22) 100%);
      transition: background 180ms ease;
      outline: none;
      cursor: pointer;
    }
    .rv-diff__slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__slider::-moz-range-thumb {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: none;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(2, 6, 23, 0.32);
      cursor: grab;
    }
    .rv-diff__toggles {
      display: grid;
      gap: 8px;
      margin: 14px 0 10px;
      position: relative;
      z-index: 1;
    }
    .rv-diff__toggle {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 10px 14px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.06);
      color: rgba(226, 232, 240, 0.72);
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition: border-color 200ms ease, background 200ms ease, color 200ms ease;
    }
    .rv-diff__toggle--on {
      border-color: rgba(52, 211, 153, 0.6);
      background: rgba(52, 211, 153, 0.1);
      color: #ffffff;
      box-shadow: 0 0 14px rgba(52, 211, 153, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
    }
    .rv-diff__toggle-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1.5px solid rgba(255, 255, 255, 0.3);
      background: transparent;
      flex-shrink: 0;
      transition: background 200ms ease, border-color 200ms ease, box-shadow 200ms ease;
    }
    .rv-diff__toggle--on .rv-diff__toggle-dot {
      background: #34d399;
      border-color: #34d399;
      box-shadow: 0 0 6px rgba(52, 211, 153, 0.7);
    }
    .rv-diff__xp-preview {
      text-align: center;
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      margin-bottom: 14px;
      position: relative;
      z-index: 1;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 3px;
    }
    .rv-diff__xp-label {
      font-size: 13px;
      color: rgba(226, 232, 240, 0.6);
      line-height: 1;
    }
    .rv-diff__xp-val {
      display: inline-block;
      font-weight: 700;
      color: #34d399;
      font-size: 18px;
      line-height: 1;
      transform-origin: center;
      margin: 0 2px;
      transition: font-size 180ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    .rv-diff__xp-val.rv-diff__xp-pop {
      animation: rv-diff-xp-pop 320ms cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes rv-diff-xp-pop {
      0%   { transform: scale(1); }
      35%  { transform: scale(1.72); }
      100% { transform: scale(1); }
    }
    #rv-difficulty-popup .rv-diff__card.rv-diff__shaking,
    #rv-difficulty-popup.rv-diff--enter .rv-diff__card.rv-diff__shaking,
    #rv-difficulty-popup.rv-diff--exit .rv-diff__card.rv-diff__shaking {
      animation: rv-diff-shake 520ms cubic-bezier(0.36, 0.07, 0.19, 0.97) !important;
    }
    @keyframes rv-diff-shake {
      0%,100% { opacity: 1; transform: translate3d(0,0,0) rotate(0deg); }
      10%     { opacity: 1; transform: translate3d(-7px,0,0) rotate(-0.5deg); }
      20%     { opacity: 1; transform: translate3d(8px,0,0) rotate(0.5deg); }
      30%     { opacity: 1; transform: translate3d(-8px,-2px,0) rotate(-0.4deg); }
      40%     { opacity: 1; transform: translate3d(7px,2px,0) rotate(0.4deg); }
      50%     { opacity: 1; transform: translate3d(-5px,0,0) rotate(-0.3deg); }
      60%     { opacity: 1; transform: translate3d(4px,0,0) rotate(0.2deg); }
      70%     { opacity: 1; transform: translate3d(-3px,0,0); }
      80%     { opacity: 1; transform: translate3d(2px,0,0); }
    }
    .rv-diff__actions {
      display: flex;
      gap: 10px;
      justify-content: flex-end;
      position: relative;
      z-index: 1;
    }
    .rv-diff__submit {
      padding: 9px 20px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.92);
      color: #082f49;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .rv-diff__skip {
      padding: 9px 16px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.28);
      background: transparent;
      color: rgba(226, 232, 240, 0.78);
      font-size: 13px;
      cursor: pointer;
    }
    #rv-difficulty-popup.rv-diff--enter .rv-diff__card {
      animation: rv-diff-enter 480ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-difficulty-popup.rv-diff--exit .rv-diff__card {
      animation: rv-diff-exit 280ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    @keyframes rv-diff-enter {
      0%   { opacity: 0; transform: scale(0.88); filter: blur(6px); }
      60%  { opacity: 1; transform: scale(1.02); filter: blur(0); }
      100% { opacity: 1; transform: scale(1); }
    }
    @keyframes rv-diff-exit {
      0%   { opacity: 1; transform: scale(1); filter: blur(0); }
      100% { opacity: 0; transform: scale(0.92); filter: blur(4px); }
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

function buildDifficultyPopup() {
  const popup = document.createElement("div");
  popup.id = "rv-difficulty-popup";

  popup.innerHTML = `
    <div class="rv-diff__card">
      <div class="rv-diff__shine"></div>
      <div class="rv-diff__header">
        <div>
          <p class="rv-diff__eyebrow">Question complete</p>
          <h2>How difficult was it?</h2>
        </div>
        <button type="button" class="rv-diff__close" aria-label="Skip">×</button>
      </div>
      <p class="rv-diff__lede">Rate difficulty to track weak spots and earn XP.</p>
      <div class="rv-diff__val-display">
        <span class="rv-diff__val">2.5</span>
        <span class="rv-diff__val-label">/ 5</span>
      </div>
      <div class="rv-diff__slider-row">
        <input class="rv-diff__slider" type="range" min="0" max="5" step="0.5" value="2.5" />
      </div>
      <div class="rv-diff__toggles">
        <button type="button" class="rv-diff__toggle" data-key="understood" data-on="false">
          <span class="rv-diff__toggle-dot"></span>
          <span class="rv-diff__toggle-label">I understood how to solve it</span>
        </button>
        <button type="button" class="rv-diff__toggle" data-key="firsttry" data-on="false">
          <span class="rv-diff__toggle-dot"></span>
          <span class="rv-diff__toggle-label">First attempt</span>
        </button>
      </div>
      <div class="rv-diff__xp-preview">
        <span class="rv-diff__xp-label">+</span><span class="rv-diff__xp-val">25</span><span class="rv-diff__xp-label"> XP</span>
      </div>
      <div class="rv-diff__actions">
        <button type="button" class="rv-diff__skip">Skip</button>
        <button type="button" class="rv-diff__submit">Save &amp; earn XP</button>
      </div>
    </div>
  `;

  return popup;
}

function calcXP(difficulty, understood, firstTry) {
  let xp = Math.round(difficulty * 20);
  if (firstTry) xp = Math.round(xp * 1.5);
  if (!understood) xp = Math.floor(xp / 2);
  return Math.max(1, xp);
}

function isMaxXP(difficulty, understood, firstTry) {
  return difficulty === 5 && understood && firstTry;
}

function mountDifficultyPopup(popup, { onSubmit, onSkip }) {
  attachGlassToastStyles();
  difficultyPopupActive = true;

  const slider = popup.querySelector(".rv-diff__slider");
  const valDisplay = popup.querySelector(".rv-diff__val");
  const xpDisplay = popup.querySelector(".rv-diff__xp-val");
  const submitBtn = popup.querySelector(".rv-diff__submit");
  const skipBtn = popup.querySelector(".rv-diff__skip");
  const closeBtn = popup.querySelector(".rv-diff__close");
  const toggleBtns = [...popup.querySelectorAll(".rv-diff__toggle")];
  let dismissed = false;

  const getToggleState = (key) => {
    const btn = popup.querySelector(`.rv-diff__toggle[data-key="${key}"]`);
    return btn?.dataset.on === "true";
  };

  const shakeEl = popup.querySelector(".rv-diff__card");

  // difficulty color: 0=light green, 2.5=orange, 5=dark red
  const difficultyColor = (d) => {
    const t = d / 5;
    if (t <= 0.5) {
      // green #4ade80 → orange #f97316
      const u = t * 2;
      const r = Math.round(74  + (249 - 74)  * u);
      const g = Math.round(222 + (115 - 222) * u);
      const b = Math.round(128 + (22  - 128) * u);
      return `rgb(${r},${g},${b})`;
    } else {
      // orange #f97316 → dark red #991b1b
      const u = (t - 0.5) * 2;
      const r = Math.round(249 + (153 - 249) * u);
      const g = Math.round(115 + (27  - 115) * u);
      const b = Math.round(22  + (27  - 22)  * u);
      return `rgb(${r},${g},${b})`;
    }
  };

  const updateXPPreview = () => {
    const difficulty = Number(slider.value);
    const understood = getToggleState("understood");
    const firstTry = getToggleState("firsttry");
    const xp = calcXP(difficulty, understood, firstTry);
    const max = isMaxXP(difficulty, understood, firstTry);

    xpDisplay.textContent = xp;
    const fontSize = 18 + Math.min(xp, 150) / 150 * 22;
    xpDisplay.style.fontSize = `${fontSize.toFixed(1)}px`;

    xpDisplay.classList.remove("rv-diff__xp-pop");
    void xpDisplay.offsetWidth;
    xpDisplay.classList.add("rv-diff__xp-pop");

    const fillColor = difficultyColor(difficulty);
    valDisplay.style.color = fillColor;
    slider.style.setProperty("--rv-diff-fill", fillColor);
    slider.style.setProperty("--rv-diff-pct", `${(difficulty / 5) * 100}%`);

    if (max) {
      shakeEl.classList.remove("rv-diff__shaking");
      void shakeEl.offsetWidth;
      shakeEl.classList.add("rv-diff__shaking");
    } else {
      shakeEl.classList.remove("rv-diff__shaking");
    }
  };

  toggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.on !== "true";
      btn.dataset.on = String(next);
      btn.classList.toggle("rv-diff__toggle--on", next);
      updateXPPreview();
    });
  });

  const dismiss = (callback) => {
    if (dismissed) return;
    dismissed = true;
    popup.classList.remove("rv-diff--enter");
    popup.classList.add("rv-diff--exit");
    window.removeEventListener("keydown", onKeyDown);
    window.setTimeout(() => {
      popup.remove();
      difficultyPopupActive = false;
      pumpAchievementToastQueue();
      if (typeof callback === "function") callback();
    }, 300);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") dismiss(onSkip);
  };

  slider.addEventListener("input", () => {
    valDisplay.textContent = slider.value;
    updateXPPreview();
  });

  submitBtn.addEventListener("click", () => {
    const rating = Number(slider.value);
    const understood = getToggleState("understood");
    const firstTry = getToggleState("firsttry");
    const xp = calcXP(rating, understood, firstTry);
    dismiss(() => onSubmit({ rating, understood, firstTry, xp }));
  });

  skipBtn.addEventListener("click", () => dismiss(onSkip));
  closeBtn.addEventListener("click", () => dismiss(onSkip));
  window.addEventListener("keydown", onKeyDown);

  updateXPPreview();
  document.documentElement.appendChild(popup);
  requestAnimationFrame(() => popup.classList.add("rv-diff--enter"));
}

function showDifficultyPopup(questionKey, state) {
  if (difficultyPopupActive) return;
  const popup = buildDifficultyPopup();
  mountDifficultyPopup(popup, {
    onSubmit: async (payload) => {
      await saveDifficultyRating(questionKey, payload, state);
    },
    onSkip: () => {}
  });
}

function attachToggleClickListeners(state, getStoppped) {
  const onClick = (event) => {
    if (getStoppped()) return;
    const target = event.target instanceof Element
      ? event.target.closest(QUESTION_TOGGLE_SELECTOR)
      : null;
    if (!target) return;

    const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
    const buttonIndex = buttons.indexOf(target);
    const analytics = parseAnalyticsAttrs(target.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef || `${getLeafPath()}:${buttonIndex}`;

    const beforeMap = getDetailedQuestionSnapshot();

    if (pendingDifficultyTimer) window.clearTimeout(pendingDifficultyTimer);
    pendingDifficultyTimer = window.setTimeout(() => {
      const afterMap = getDetailedQuestionSnapshot();
      const before = beforeMap.get(questionKey);
      const after = afterMap.get(questionKey);
      if (before && after && !before.completed && after.completed) {
        showDifficultyPopup(questionKey, state);
      }
    }, 220);
  };

  document.documentElement.addEventListener("click", onClick, true);
  return () => document.documentElement.removeEventListener("click", onClick, true);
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
  if (achievementToastActive || difficultyPopupActive || achievementToastQueue.length === 0) return;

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

  const removeToggleListeners = attachToggleClickListeners(state, () => stopped);

  const stopTracking = () => {
    if (stopped) return;
    stopped = true;
    if (flushTimer) window.clearInterval(flushTimer);
    if (questionPollTimer) window.clearInterval(questionPollTimer);
    if (questionSyncTimer) window.clearTimeout(questionSyncTimer);
    if (pendingDifficultyTimer) window.clearTimeout(pendingDifficultyTimer);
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
