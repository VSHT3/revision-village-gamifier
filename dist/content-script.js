(() => {
  // src/content/constants.js
  var RV_STORAGE_KEY = "rv_gamifier_state";
  var SESSION_FLUSH_INTERVAL_MS = 15e3;
  var ACHIEVEMENT_INTERVAL_SECONDS = 300;
  var QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
  var MAX_LEVEL = 50;
  var LEVEL_SEGMENTS = /* @__PURE__ */ new Set(["sl", "hl"]);

  // src/content/utils/errors.js
  function isInvalidatedError(error) {
    const message = String(error?.message ?? error).toLowerCase();
    return message.includes("extension context invalidated") || message.includes("context invalidated");
  }
  function stopTrackingOnContextLoss() {
    if (typeof window.__rvGamifierStopTracking === "function") {
      window.__rvGamifierStopTracking();
    }
  }

  // src/content/utils/url.js
  function isRevisionVillagePage() {
    return /(^|\.)revisionvillage\.com$/i.test(window.location.hostname);
  }
  function getLeafPath() {
    const segments = window.location.pathname.split("/").filter(Boolean).filter((segment) => segment && !LEVEL_SEGMENTS.has(segment.toLowerCase()));
    return segments.join("/") || null;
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

  // src/content/state/schema.js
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
      progression: { level: 1, xp: 0, progressPercent: 0 },
      economy: { braincells: 0 },
      inventory: { questionStreakShields: 0 },
      streak: { currentStreak: 0, lastStreakDate: null, longestStreak: 0 },
      questionStreak: { current: 0 }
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
        ...source.profile ?? {}
      },
      achievements: [...source.achievements ?? []],
      ranks: [...source.ranks ?? []],
      skills: [...source.skills ?? []],
      pageTime: { ...source.pageTime ?? {} },
      pageQuestionProgress: { ...source.pageQuestionProgress ?? {} },
      questionDifficulty: { ...source.questionDifficulty ?? {} },
      economy: { ...{ braincells: 0 }, ...source.economy ?? {} },
      inventory: { ...{ questionStreakShields: 0 }, ...source.inventory ?? {} },
      streak: { ...{ currentStreak: 0, lastStreakDate: null, longestStreak: 0 }, ...source.streak ?? {} },
      questionStreak: { ...{ current: 0 }, ...source.questionStreak ?? {} }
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

  // src/content/state/storage.js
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
          ...state.profile ?? {},
          ...latest.profile ?? {}
        },
        pageTime: {
          ...latest.pageTime ?? {},
          ...state.pageTime ?? {}
        },
        pageQuestionProgress: {
          ...latest.pageQuestionProgress ?? {},
          ...state.pageQuestionProgress ?? {}
        },
        questionDifficulty: {
          ...latest.questionDifficulty ?? {},
          ...state.questionDifficulty ?? {}
        },
        economy: {
          ...latest.economy ?? {},
          ...state.economy ?? {}
        },
        inventory: {
          ...latest.inventory ?? {},
          ...state.inventory ?? {}
        },
        streak: {
          ...{ currentStreak: 0, lastStreakDate: null, longestStreak: 0 },
          ...latest.streak ?? {},
          ...state.streak ?? {}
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

  // src/content/ui/badge.js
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

  // src/content/ui/styles.js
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
@keyframes rv-levelup-badge-pulse {
      0%   { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0.85); transform: scale(1); }
      30%  { box-shadow: 0 0 0 10px rgba(234, 179, 8, 0.4); transform: scale(1.18); }
      60%  { box-shadow: 0 0 0 20px rgba(234, 179, 8, 0); transform: scale(1.08); }
      100% { box-shadow: 0 0 0 0 rgba(234, 179, 8, 0); transform: scale(1); }
    }
    .rv-levelup-badge-pulse {
      animation: rv-levelup-badge-pulse 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    #rv-levelup-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.72);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      font-family: system-ui, sans-serif;
      opacity: 0;
      animation: rv-overlay-fade-in 400ms ease forwards;
    }
    @keyframes rv-overlay-fade-in {
      to { opacity: 1; }
    }
    .rv-levelup-overlay__card {
      position: relative;
      width: min(420px, calc(100vw - 40px));
      border-radius: 28px;
      color: #fefce8;
      background:
        linear-gradient(135deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0.04)),
        linear-gradient(160deg, rgba(60, 30, 0, 0.96), rgba(161, 98, 7, 0.88));
      box-shadow:
        0 32px 72px rgba(100, 60, 0, 0.5),
        0 0 0 1px rgba(234, 179, 8, 0.4),
        inset 0 1px 0 rgba(255, 255, 255, 0.3);
      border: 1px solid rgba(234, 179, 8, 0.3);
      padding: 36px 32px 28px;
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      overflow: hidden;
      text-align: center;
      transform: scale(0.82) translateY(20px);
      animation: rv-overlay-card-in 560ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    @keyframes rv-overlay-card-in {
      to { transform: scale(1) translateY(0); }
    }
    .rv-levelup-overlay__shine {
      position: absolute;
      inset: 0;
      background:
        radial-gradient(circle at top left, rgba(255, 255, 255, 0.38), transparent 30%),
        radial-gradient(circle at bottom right, rgba(255, 220, 50, 0.18), transparent 38%);
      pointer-events: none;
    }
    .rv-levelup-overlay__particles {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
    }
    .rv-levelup-overlay__particle {
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #fbbf24;
      bottom: 20%;
      animation: rv-particle-burst var(--dur, 900ms) cubic-bezier(0.25, 0.46, 0.45, 0.94) var(--delay, 0ms) forwards;
      opacity: 0;
    }
    @keyframes rv-particle-burst {
      0%   { opacity: 1; transform: translate(0, 0) scale(1); }
      100% { opacity: 0; transform: translate(var(--tx, 0px), var(--ty, -120px)) scale(0.3); }
    }
    .rv-levelup-overlay__eyebrow {
      margin: 0 0 8px;
      font-size: 11px;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: rgba(254, 240, 138, 0.82);
      font-weight: 700;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__level-num {
      display: block;
      font-size: 88px;
      font-weight: 900;
      line-height: 1;
      color: #fef08a;
      text-shadow: 0 0 40px rgba(250, 204, 21, 0.6), 0 4px 16px rgba(0,0,0,0.4);
      position: relative;
      z-index: 1;
      animation: rv-num-pop 600ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
    }
    @keyframes rv-num-pop {
      0%   { transform: scale(0.5); opacity: 0; }
      60%  { transform: scale(1.1); opacity: 1; }
      100% { transform: scale(1); }
    }
    .rv-levelup-overlay__label {
      font-size: 13px;
      color: rgba(254, 240, 138, 0.7);
      margin: 0 0 8px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__title {
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      margin: 0 0 24px;
      position: relative;
      z-index: 1;
    }
    .rv-levelup-overlay__dismiss {
      position: relative;
      z-index: 1;
      border: 1px solid rgba(234, 179, 8, 0.5);
      background: rgba(234, 179, 8, 0.18);
      color: #fef08a;
      border-radius: 999px;
      padding: 10px 28px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      letter-spacing: 0.04em;
      transition: background 180ms, transform 100ms;
    }
    .rv-levelup-overlay__dismiss:hover {
      background: rgba(234, 179, 8, 0.32);
      transform: scale(1.04);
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

    /* \u2500\u2500 Difficulty popup \u2500\u2500 */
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
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
    }
    .rv-diff__xp-row {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .rv-diff__xp-formula {
      font-size: 11px;
      color: rgba(226, 232, 240, 0.42);
      letter-spacing: 0.02em;
      min-height: 14px;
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

    /* \u2500\u2500 Welcome Screen \u2500\u2500 */
    #rv-welcome {
      position: fixed;
      inset: 0;
      z-index: 2147483645;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(14px) saturate(140%);
      -webkit-backdrop-filter: blur(14px) saturate(140%);
      opacity: 0;
      transition: opacity 420ms ease;
    }
    #rv-welcome.rv-wc--enter { opacity: 1; }
    #rv-welcome.rv-wc--exit  { opacity: 0; }
    .rv-wc__card {
      position: relative;
      width: min(860px, calc(100vw - 32px));
      height: min(860px, calc(100vw - 32px));
      max-height: 96vh;
      overflow: visible;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.1);
      background:
        linear-gradient(160deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.02)),
        linear-gradient(180deg, rgba(4, 14, 26, 0.98), rgba(6, 22, 36, 0.97));
      box-shadow:
        0 40px 80px rgba(2, 6, 23, 0.7),
        inset 0 1px 0 rgba(255, 255, 255, 0.1);
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(0.88) translateY(24px);
      transition:
        transform 500ms cubic-bezier(0.16, 1, 0.3, 1),
        opacity 420ms ease;
    }
    #rv-welcome.rv-wc--enter .rv-wc__card {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
    #rv-welcome.rv-wc--exit .rv-wc__card {
      opacity: 0;
      transform: scale(0.94) translateY(12px);
    }
    .rv-wc__shine {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      background:
        radial-gradient(ellipse at 20% 10%, rgba(255, 255, 255, 0.08), transparent 36%),
        radial-gradient(ellipse at 85% 90%, rgba(103, 232, 249, 0.06), transparent 38%);
      pointer-events: none;
    }
    .rv-wc__blob {
      position: absolute;
      border-radius: 50%;
      filter: blur(50px);
      pointer-events: none;
      will-change: transform, opacity;
    }
    .rv-wc__blob--a {
      width: 260px;
      height: 260px;
      background: rgba(55, 211, 194, 0.12);
      top: -80px;
      left: -60px;
      animation: rv-wc-blob-a 18s ease-in-out infinite;
    }
    .rv-wc__blob--b {
      width: 220px;
      height: 220px;
      background: rgba(142, 227, 255, 0.1);
      bottom: -60px;
      right: -40px;
      animation: rv-wc-blob-b 22s ease-in-out infinite;
    }
    @keyframes rv-wc-blob-a {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.8; }
      40%  { transform: translate(80px, 60px) scale(1.15); opacity: 1; }
      70%  { transform: translate(140px, 120px) scale(0.9); opacity: 0.6; }
    }
    @keyframes rv-wc-blob-b {
      0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.7; }
      35%  { transform: translate(-70px, -50px) scale(1.2); opacity: 1; }
      65%  { transform: translate(-30px, -100px) scale(0.85); opacity: 0.5; }
    }
    .rv-wc__ascii {
      font-family: "Courier New", Courier, monospace;
      font-size: 13.5px;
      line-height: 1.28;
      text-align: left;
      letter-spacing: 0;
      margin: 0 0 0 -20px;
      user-select: none;
      position: relative;
      z-index: 1;
      white-space: pre;
      overflow: visible;
      background: linear-gradient(
        105deg,
        #67e8f9 0%,
        #37d3c2 12%,
        #818cf8 26%,
        #67e8f9 38%,
        #34d399 50%,
        #818cf8 62%,
        #37d3c2 74%,
        #67e8f9 86%,
        #818cf8 100%
      );
      background-size: 300% 300%;
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
      animation: rv-wc-ascii-wave 8s ease-in-out infinite;
    }
    .rv-wc__clock {
      font-size: 44px;
      font-weight: 800;
      letter-spacing: -0.05em;
      text-align: center;
      background: linear-gradient(135deg, #67e8f9 0%, #37d3c2 55%, #f0f9ff 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      position: relative;
      z-index: 1;
      line-height: 1;
    }
    .rv-wc__colon {
      -webkit-text-fill-color: initial;
      color: #67e8f9;
      animation: rv-wc-blink 3s steps(1, end) infinite;
    }
    @keyframes rv-wc-blink {
      0%  { color: #67e8f9; }
      50% { color: rgba(0,0,0,0); }
    }
    .rv-wc__hero {
      text-align: center;
      font-size: 18px;
      font-weight: 700;
      line-height: 1.4;
      position: relative;
      z-index: 1;
      color: rgba(248, 250, 252, 0.7);
    }
    .rv-wc__hero-name {
      color: rgba(248, 250, 252, 0.9);
      margin-right: 6px;
    }
    .rv-wc__hero-title {
      font-size: 20px;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      -webkit-background-clip: text;
      background: linear-gradient(135deg, #67e8f9, #37d3c2);
    }
    .rv-wc__hero-title--glass {
      background: linear-gradient(135deg, #bae6fd, #e0f2fe, #7dd3fc, #bae6fd);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4s linear infinite;
    }
    .rv-wc__hero-title--bronze {
      background: linear-gradient(135deg, #cd7f32, #e8a96a);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--silver {
      background: linear-gradient(135deg, #c0c0c0, #e8edf0);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .rv-wc__hero-title--gold {
      background: linear-gradient(135deg, #ffe27a, #ffc94d);
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      filter: drop-shadow(0 0 6px rgba(255, 210, 80, 0.55));
    }
    .rv-wc__hero-title--platinum {
      background: linear-gradient(135deg, #bae6fd, #93c5fd, #dbeafe, #bae6fd);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 3.4s linear infinite;
    }
    .rv-wc__hero-title--onyx {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 30px;
      background: linear-gradient(135deg, #22d3ee, #818cf8, #22d3ee);
      background-size: 200% auto;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rv-wc-shimmer-ice 4.8s linear infinite;
    }
    @keyframes rv-wc-shimmer-ice {
      0%   { background-position: 0% center; }
      100% { background-position: 200% center; }
    }
    @keyframes rv-wc-ascii-wave {
      0%   { background-position: 0% 0%; }
      33%  { background-position: 100% 50%; }
      66%  { background-position: 50% 100%; }
      100% { background-position: 0% 0%; }
    }
    .rv-wc__orbital {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1;
    }
    .rv-wc__center-top {
      position: absolute;
      top: 12%;
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      z-index: 2;
      white-space: nowrap;
    }
    .rv-wc__bubble {
      position: absolute;
      top: 50%;
      left: 50%;
      margin-top: -60px;
      margin-left: -60px;
      width: 120px;
      height: 120px;
      padding: 10px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background:
        linear-gradient(160deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.04)),
        rgba(6, 18, 32, 0.82);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow:
        0 8px 24px rgba(2, 6, 23, 0.5),
        inset 0 1px 0 rgba(255, 255, 255, 0.14);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      transition: transform 160ms ease, box-shadow 160ms ease;
      cursor: default;
    }
    .rv-wc__bubble:hover {
      box-shadow:
        0 12px 32px rgba(2, 6, 23, 0.6),
        inset 0 1px 0 rgba(255, 255, 255, 0.22),
        0 0 0 1px rgba(103, 232, 249, 0.3);
    }
    .rv-wc__bubble-label {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: rgba(226, 232, 240, 0.55);
    }
    .rv-wc__bubble-value {
      font-size: 20px;
      font-weight: 800;
      color: #f8fafc;
      letter-spacing: -0.02em;
      line-height: 1.1;
      word-break: break-word;
      hyphens: auto;
    }
    .rv-wc__bubble-sub {
      font-style: normal;
      font-size: 10px;
      color: rgba(226, 232, 240, 0.45);
      line-height: 1.3;
      word-break: break-word;
    }
    .rv-wc__actions {
      position: absolute;
      bottom: 6%;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      white-space: nowrap;
    }
    .rv-wc__dismiss {
      padding: 13px 36px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.9);
      color: #082f49;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      letter-spacing: -0.01em;
      transition: transform 120ms ease, background 120ms ease;
      font-family: inherit;
    }
    .rv-wc__dismiss:hover {
      background: #ffffff;
      transform: translateY(-2px);
    }
    .rv-wc__dismiss:active {
      transform: translateY(0);
    }
    .rv-wc__disable {
      padding: 7px 20px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: transparent;
      color: rgba(255, 255, 255, 0.5);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      font-family: inherit;
      transition: color 150ms ease, border-color 150ms ease;
    }
    .rv-wc__disable:hover {
      color: rgba(255, 255, 255, 0.8);
      border-color: rgba(255, 255, 255, 0.4);
    }
  `;
    document.documentElement.appendChild(style);
  }

  // src/content/ui/welcome/helpers.js
  function timeSince(iso) {
    if (!iso) return "First visit!";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 6e4);
    if (mins < 2) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
  }
  function formatTimeWc(seconds) {
    if (!seconds) return "0m";
    const h = Math.floor(seconds / 3600);
    const m = Math.floor(seconds % 3600 / 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }
  function getTopSubject(state) {
    const pageTime = state.pageTime ?? {};
    let topPath = null, topMs = 0;
    for (const [path, ms] of Object.entries(pageTime)) {
      if (ms > topMs) {
        topMs = ms;
        topPath = path;
      }
    }
    if (!topPath || topMs < 1e4) return null;
    const parts = topPath.split("/").filter(Boolean);
    const raw = parts[parts.length - 1] ?? parts[parts.length - 2] ?? topPath;
    const label = raw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return { label, time: topMs };
  }
  var WC_DEER = `                      ____
                 ____ \\__ \\
                 \\__ \\__/ / __
                 __/ ____ \\ \\ \\    ____
                / __ \\__ \\ \\/ / __ \\__ \\
           ____ \\ \\ \\__/ / __ \\/ / __/ / __
      ____ \\__ \\ \\/ ____ \\/ / __/ / __ \\ \\ \\
      \\__ \\__/ / __ \\__ \\__/ / __ \\ \\ \\ \\/
      __/ ____ \\ \\ \\__/ ____ \\ \\ \\ \\/ / __
     / __ \\__ \\ \\/ ____ \\__ \\ \\/ / __ \\/ /
     \\ \\ \\__/ / __ \\__ \\__/ / __ \\ \\ \\__/
      \\/ ____ \\/ / __/ ____ \\ \\ \\ \\/ ____
         \\__ \\__/ / __ \\__ \\ \\/ / __ \\__ \\
         __/ ____ \\ \\ \\__/ / __ \\/ / __/ / __
        / __ \\__ \\ \\/ ____ \\/ / __/ / __ \\/ /
        \\/ / __/ / __ \\__ \\__/ / __ \\/ / __/
        __/ / __ \\ \\ \\__/ ____ \\ \\ \\__/ / __
       / __ \\ \\ \\ \\/ ____ \\__ \\ \\/ ____ \\/ /
       \\ \\ \\ \\/ / __ \\__ \\__/ / __ \\__ \\__/
        \\/ / __ \\/ / __/ ____ \\ \\ \\__/
           \\ \\ \\__/ / __ \\__ \\ \\/
            \\/      \\ \\ \\__/ / __
                     \\/ ____ \\/ /
                        \\__ \\__/
                        __/`;

  // src/content/ui/welcome/index.js
  var WC_LEVEL_TITLES = [
    { minLevel: 1, title: "Glassborn Novice" },
    { minLevel: 3, title: "Copper Initiate" },
    { minLevel: 5, title: "Bronze Scholar" },
    { minLevel: 8, title: "Silver Analyst" },
    { minLevel: 12, title: "Gold Strategist" },
    { minLevel: 18, title: "Platinum Tactician" },
    { minLevel: 25, title: "Emerald Architect" },
    { minLevel: 33, title: "Sapphire Commander" },
    { minLevel: 40, title: "Diamond Virtuoso" },
    { minLevel: 47, title: "Onyx Grandmaster" },
    { minLevel: 50, title: "Revision Sovereign" }
  ];
  var WC_TIME_TITLES = [
    { title: "Hour Forger", seconds: 3600 },
    { title: "Day Tamer", seconds: 10800 },
    { title: "Epoch Keeper", seconds: 21600 },
    { title: "Platinum Continuum", seconds: 43200 },
    { title: "Onyx Ascendant", seconds: 86400 },
    { title: "Bank Initiate", seconds: 1800, qbOnly: true },
    { title: "Past Paper Hunter", seconds: 7200, qbOnly: true },
    { title: "Markscheme Tyrant", seconds: 18e3, qbOnly: true },
    { title: "Platinum Examiner", seconds: 36e3, qbOnly: true },
    { title: "Onyx Invigilator", seconds: 72e3, qbOnly: true },
    { title: "Subject Scout", seconds: 1800, subjectOnly: true },
    { title: "Subject Keeper", seconds: 7200, subjectOnly: true },
    { title: "Chronos Lord", seconds: 18e3, subjectOnly: true },
    { title: "Platinum Savant", seconds: 36e3, subjectOnly: true },
    { title: "Onyx Oracle", seconds: 72e3, subjectOnly: true }
  ];
  var WC_TITLE_TIERS = {
    "Glassborn Novice": "glass",
    "Copper Initiate": "bronze",
    "Bronze Scholar": "bronze",
    "Silver Analyst": "silver",
    "Gold Strategist": "gold",
    "Platinum Tactician": "platinum",
    "Emerald Architect": "gold",
    "Sapphire Commander": "platinum",
    "Diamond Virtuoso": "platinum",
    "Onyx Grandmaster": "onyx",
    "Revision Sovereign": "onyx",
    "Hour Forger": "bronze",
    "Day Tamer": "silver",
    "Epoch Keeper": "gold",
    "Platinum Continuum": "platinum",
    "Onyx Ascendant": "onyx",
    "Bank Initiate": "bronze",
    "Past Paper Hunter": "silver",
    "Markscheme Tyrant": "gold",
    "Platinum Examiner": "platinum",
    "Onyx Invigilator": "onyx",
    "Subject Scout": "bronze",
    "Subject Keeper": "silver",
    "Chronos Lord": "gold",
    "Platinum Savant": "platinum",
    "Onyx Oracle": "onyx"
  };
  function buildWelcomeScreen(state) {
    if (document.getElementById("rv-welcome")) return null;
    const level = state.progression?.level ?? 1;
    let levelTitle = WC_LEVEL_TITLES[0].title;
    for (const entry of WC_LEVEL_TITLES) {
      if (level >= entry.minLevel) levelTitle = entry.title;
    }
    const getActiveTitle = () => {
      const override = state.profile?.titleOverride;
      if (!override) return levelTitle;
      const levelMatch = WC_LEVEL_TITLES.find((t) => t.title === override);
      if (levelMatch && level >= levelMatch.minLevel) return override;
      const totalSeconds = state.timeSpentSeconds ?? 0;
      const pageTime = state.pageTime ?? {};
      const qbSeconds = Object.entries(pageTime).filter(([k]) => k.includes("questionbank")).reduce((sum, [, ms]) => sum + Math.floor(ms / 1e3), 0);
      const subjectSeconds = Math.max(
        ...Object.values(pageTime).map((ms) => Math.floor(ms / 1e3)),
        0
      );
      const timeMatch = WC_TIME_TITLES.find((t) => t.title === override);
      if (timeMatch) {
        const relevant = timeMatch.qbOnly ? qbSeconds : timeMatch.subjectOnly ? subjectSeconds : totalSeconds;
        if (relevant >= timeMatch.seconds) return override;
      }
      return levelTitle;
    };
    const name = state.profile?.name || null;
    const heroName = name ? `${name},` : "Welcome,";
    const heroTitle = getActiveTitle();
    const titleTier = WC_TITLE_TIERS[heroTitle] || "bronze";
    const since = timeSince(state.lastSeenAt);
    const totalTime = formatTimeWc(state.timeSpentSeconds ?? 0);
    const achievements = (state.achievements ?? []).length;
    const streak = state.streak?.currentStreak ?? 0;
    const longestStreak = state.streak?.longestStreak ?? 0;
    const topSubject = getTopSubject(state);
    const topSubjectLabel = topSubject ? topSubject.label : "None yet";
    const topSubjectSub = topSubject ? formatTimeWc(Math.floor(topSubject.time / 1e3)) : "Study to unlock";
    const streakLabel = streak > 0 ? `${streak} day${streak !== 1 ? "s" : ""}` : "0 days";
    const streakSub = streak > 0 ? `Best: ${longestStreak}d` : "Complete a question";
    const bubbles = [
      { label: "Time", value: totalTime, sub: "total", deg: 330 },
      { label: "Level", value: `${level}`, sub: heroTitle, deg: 30 },
      { label: "Badges", value: `${achievements}`, sub: "unlocked", deg: 90 },
      { label: "Streak", value: streakLabel, sub: streakSub, deg: 150 },
      { label: "Subject", value: topSubjectLabel, sub: topSubjectSub, deg: 210 },
      { label: "Seen", value: since, sub: "last session", deg: 270 }
    ];
    const R = 360;
    const bubbleHtml = bubbles.map(({ label, value, sub, deg }) => {
      const rad = (deg - 90) * Math.PI / 180;
      const x = Math.round(R * Math.cos(rad));
      const y = Math.round(R * Math.sin(rad));
      return `<div class="rv-wc__bubble" style="transform:translate(${x}px,${y}px)">
      <span class="rv-wc__bubble-label">${label}</span>
      <strong class="rv-wc__bubble-value">${value}</strong>
      <em class="rv-wc__bubble-sub">${sub}</em>
    </div>`;
    }).join("");
    const screen = document.createElement("div");
    screen.id = "rv-welcome";
    screen.innerHTML = `
    <div class="rv-wc__card">
      <div class="rv-wc__blob rv-wc__blob--a"></div>
      <div class="rv-wc__blob rv-wc__blob--b"></div>
      <div class="rv-wc__shine"></div>
      <div class="rv-wc__orbital">
        <pre class="rv-wc__ascii">${WC_DEER}</pre>
        <div class="rv-wc__center-top">
          <div class="rv-wc__clock"><span class="rv-wc__hhmm">00</span><span class="rv-wc__colon">:</span><span class="rv-wc__hhmm">00</span></div>
          <div class="rv-wc__hero">
            <span class="rv-wc__hero-name">${heroName}</span>
            <span class="rv-wc__hero-title rv-wc__hero-title--${titleTier}">${heroTitle}</span>
          </div>
        </div>
        ${bubbleHtml}
      </div>
      <div class="rv-wc__actions">
        <button class="rv-wc__dismiss" type="button">Let's go \u2192</button>
        <button class="rv-wc__disable" type="button">Disable for this session</button>
      </div>
    </div>
  `;
    return screen;
  }
  function mountWelcomeScreen(screen, { onDisable = null } = {}) {
    attachGlassToastStyles();
    let clockInterval = null;
    const clockEl = screen.querySelector(".rv-wc__clock");
    const hhEl = clockEl ? clockEl.querySelectorAll(".rv-wc__hhmm") : [];
    const updateClock = () => {
      if (!clockEl) return;
      const now = /* @__PURE__ */ new Date();
      if (hhEl[0]) hhEl[0].textContent = String(now.getHours()).padStart(2, "0");
      if (hhEl[1]) hhEl[1].textContent = String(now.getMinutes()).padStart(2, "0");
    };
    updateClock();
    clockInterval = setInterval(updateClock, 6e4);
    const dismiss = () => {
      clearInterval(clockInterval);
      screen.classList.remove("rv-wc--enter");
      screen.classList.add("rv-wc--exit");
      setTimeout(() => {
        if (screen.parentNode) screen.parentNode.removeChild(screen);
      }, 420);
    };
    document.documentElement.appendChild(screen);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => screen.classList.add("rv-wc--enter"));
    });
    screen.querySelector(".rv-wc__dismiss").addEventListener("click", dismiss);
    screen.querySelector(".rv-wc__disable").addEventListener("click", () => {
      chrome.storage.local.set({ rv_gamifier_disabled: true });
      dismiss();
      if (typeof onDisable === "function") onDisable();
    });
    screen.addEventListener("click", (e) => {
      if (e.target === screen) dismiss();
    });
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        window.removeEventListener("keydown", onKeyDown);
        dismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return dismiss;
  }

  // src/content/utils/audio.js
  function playExtensionSound(fileName, volume = 0.55) {
    if (typeof chrome === "undefined" || !chrome.runtime?.getURL) return;
    const audio = new Audio(chrome.runtime.getURL(fileName));
    audio.volume = volume;
    audio.play().catch(() => {
    });
  }

  // src/content/gamification/levelup.js
  function onLevelUp(prevLevel, newLevel, state) {
    pulseLevelBadge(state);
    playLevelUpSound();
    if (newLevel % 5 === 0) {
      showLevelUpOverlay(newLevel);
    }
  }
  function pulseLevelBadge(state) {
    state.levelUpPending = true;
  }
  function playLevelUpSound() {
    playExtensionSound("levelup.mp3", 0.55);
  }
  function getLevelUpTier(level) {
    if (level >= 50) return {
      name: "Legendary",
      emoji: "\u{1F451}",
      particleCount: 40,
      particleDist: [100, 200],
      colors: ["#fef08a", "#fbbf24", "#ffffff", "#f0abfc", "#c084fc", "#818cf8"],
      cardBg: "linear-gradient(160deg, rgba(60,0,80,0.96), rgba(139,92,246,0.88))",
      glow: "rgba(192,132,252,0.6)",
      border: "rgba(192,132,252,0.5)",
      numColor: "#f0abfc",
      numShadow: "0 0 60px rgba(192,132,252,0.8), 0 4px 20px rgba(0,0,0,0.5)",
      autoDismiss: 9e3
    };
    if (level >= 30) return {
      name: "Elite",
      emoji: "\u{1F48E}",
      particleCount: 30,
      particleDist: [80, 160],
      colors: ["#7dd3fc", "#38bdf8", "#ffffff", "#bae6fd", "#fef08a"],
      cardBg: "linear-gradient(160deg, rgba(0,30,70,0.96), rgba(14,116,144,0.88))",
      glow: "rgba(56,189,248,0.5)",
      border: "rgba(56,189,248,0.4)",
      numColor: "#7dd3fc",
      numShadow: "0 0 50px rgba(56,189,248,0.7), 0 4px 16px rgba(0,0,0,0.5)",
      autoDismiss: 8e3
    };
    if (level >= 15) return {
      name: "Advanced",
      emoji: "\u{1F525}",
      particleCount: 22,
      particleDist: [70, 130],
      colors: ["#fb923c", "#fbbf24", "#ffffff", "#fde68a", "#f97316"],
      cardBg: "linear-gradient(160deg, rgba(70,20,0,0.96), rgba(194,65,12,0.88))",
      glow: "rgba(251,146,60,0.5)",
      border: "rgba(251,146,60,0.4)",
      numColor: "#fdba74",
      numShadow: "0 0 44px rgba(251,146,60,0.65), 0 4px 16px rgba(0,0,0,0.4)",
      autoDismiss: 7e3
    };
    return {
      name: "Milestone",
      emoji: "\u2B50",
      particleCount: 14,
      particleDist: [60, 110],
      colors: ["#fbbf24", "#fef08a", "#f59e0b", "#ffffff"],
      cardBg: "linear-gradient(160deg, rgba(60,30,0,0.96), rgba(161,98,7,0.88))",
      glow: "rgba(234,179,8,0.4)",
      border: "rgba(234,179,8,0.35)",
      numColor: "#fef08a",
      numShadow: "0 0 40px rgba(250,204,21,0.6), 0 4px 16px rgba(0,0,0,0.4)",
      autoDismiss: 6e3
    };
  }
  function showLevelUpOverlay(level) {
    if (document.getElementById("rv-levelup-overlay")) return;
    attachGlassToastStyles();
    const tier = getLevelUpTier(level);
    const particles = Array.from({ length: tier.particleCount }, (_, i) => {
      const angle = i / tier.particleCount * 360 + Math.random() * 15;
      const rad = angle * Math.PI / 180;
      const [minD, maxD] = tier.particleDist;
      const dist = minD + Math.random() * (maxD - minD);
      const tx = Math.round(Math.cos(rad) * dist);
      const ty = Math.round(-Math.abs(Math.sin(rad) * dist) - 30);
      const color = tier.colors[i % tier.colors.length];
      const size = 4 + Math.random() * 5 | 0;
      const dur = 700 + Math.floor(Math.random() * 500);
      const delay = Math.floor(Math.random() * 300);
      return `<div class="rv-levelup-overlay__particle" style="left:calc(50% + ${tx / 2}px);--tx:${tx}px;--ty:${ty}px;--dur:${dur}ms;--delay:${delay}ms;background:${color};width:${size}px;height:${size}px;"></div>`;
    }).join("");
    const overlay = document.createElement("div");
    overlay.id = "rv-levelup-overlay";
    overlay.innerHTML = `
    <div class="rv-levelup-overlay__card" style="
      background: linear-gradient(135deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04)), ${tier.cardBg};
      box-shadow: 0 32px 72px ${tier.glow}, 0 0 0 1px ${tier.border}, inset 0 1px 0 rgba(255,255,255,0.28);
      border-color: ${tier.border};
    ">
      <div class="rv-levelup-overlay__shine"></div>
      <div class="rv-levelup-overlay__particles">${particles}</div>
      <p class="rv-levelup-overlay__eyebrow">${tier.emoji} ${tier.name} milestone</p>
      <span class="rv-levelup-overlay__level-num" style="color:${tier.numColor};text-shadow:${tier.numShadow}">${level}</span>
      <p class="rv-levelup-overlay__label">Level reached</p>
      <p class="rv-levelup-overlay__title">Keep pushing.</p>
      <button class="rv-levelup-overlay__dismiss" style="border-color:${tier.border};color:${tier.numColor}" type="button">Continue \u2192</button>
    </div>
  `;
    document.body.appendChild(overlay);
    const dismiss = () => {
      overlay.style.transition = "opacity 280ms ease";
      overlay.style.opacity = "0";
      setTimeout(() => overlay.remove(), 300);
    };
    overlay.querySelector(".rv-levelup-overlay__dismiss").addEventListener("click", dismiss);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) dismiss();
    });
    const onKey = (e) => {
      if (e.key === "Escape") {
        window.removeEventListener("keydown", onKey);
        dismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    setTimeout(dismiss, tier.autoDismiss);
  }

  // src/content/gamification/xp.js
  function xpForLevel(level) {
    return 100 + (level - 1) * 20;
  }
  function calcXP(difficulty, understood, firstTry, questionStreak = 0, dayStreak = 0) {
    let base = Math.round(difficulty * 20);
    if (firstTry) base = Math.round(base * 1.5);
    if (!understood) base = Math.floor(base / 2);
    base = Math.max(1, base);
    const dayStreakMult = 1 + dayStreak * 0.1;
    const questionStreakMult = 1 + questionStreak * 0.1;
    const total = Math.round(base * dayStreakMult * questionStreakMult);
    return { base, dayStreakMult, questionStreakMult, total, questionStreak, dayStreak };
  }
  function isMaxXP(difficulty, understood, firstTry) {
    return difficulty === 5 && understood && firstTry;
  }
  async function awardXP(xp, state) {
    const progression = state.progression ?? { level: 1, xp: 0, progressPercent: 0 };
    let totalXP = (progression.xp ?? 0) + xp;
    let level = progression.level ?? 1;
    const previousLevel = level;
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
      progressPercent: Math.round(totalXP / xpForLevel(level) * 100)
    };
    if (level > previousLevel) {
      const levelsGained = level - previousLevel;
      state.economy = state.economy ?? { braincells: 0 };
      state.economy.braincells = Math.max(0, Number(state.economy.braincells) || 0) + levelsGained;
      onLevelUp(previousLevel, level, state);
    }
  }
  async function saveDifficultyRating(questionKey, { rating, understood, firstTry, xp }, state, saveStateFn) {
    state.questionDifficulty = state.questionDifficulty ?? {};
    state.questionDifficulty[questionKey] = { rating, understood, firstTry, xp, ratedAt: (/* @__PURE__ */ new Date()).toISOString() };
    state.questionStreak = state.questionStreak ?? { current: 0 };
    state.inventory = state.inventory ?? { questionStreakShields: 0 };
    if (firstTry) {
      state.questionStreak.current += 1;
    } else if ((state.questionStreak.current ?? 0) > 0 && (state.inventory.questionStreakShields ?? 0) > 0) {
      state.inventory.questionStreakShields -= 1;
      state.questionStreak.protectedAt = (/* @__PURE__ */ new Date()).toISOString();
    } else {
      state.questionStreak.current = 0;
      playExtensionSound("lost streak.mp3", 0.5);
    }
    await awardXP(xp, state);
    return saveStateFn(state);
  }

  // src/content/ui/difficulty-popup.js
  var difficultyPopupActive = false;
  function isDifficultyPopupActive() {
    return difficultyPopupActive;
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
        <button type="button" class="rv-diff__close" aria-label="Skip">\xD7</button>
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
        <div class="rv-diff__xp-row">
          <span class="rv-diff__xp-label">+</span><span class="rv-diff__xp-val">25</span><span class="rv-diff__xp-label"> XP</span>
        </div>
        <div class="rv-diff__xp-formula"></div>
      </div>
      <div class="rv-diff__actions">
        <button type="button" class="rv-diff__skip">Skip</button>
        <button type="button" class="rv-diff__submit">Save &amp; earn XP</button>
      </div>
    </div>
  `;
    return popup;
  }
  function mountDifficultyPopup(popup, { onSubmit, onSkip, questionStreak = 0, dayStreak = 0, onAfterDismiss = null }) {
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
    const difficultyColor = (d) => {
      const t = d / 5;
      if (t <= 0.5) {
        const u = t * 2;
        const r = Math.round(74 + (249 - 74) * u);
        const g = Math.round(222 + (115 - 222) * u);
        const b = Math.round(128 + (22 - 128) * u);
        return `rgb(${r},${g},${b})`;
      } else {
        const u = (t - 0.5) * 2;
        const r = Math.round(249 + (153 - 249) * u);
        const g = Math.round(115 + (27 - 115) * u);
        const b = Math.round(22 + (27 - 22) * u);
        return `rgb(${r},${g},${b})`;
      }
    };
    const updateXPPreview = () => {
      const difficulty = Number(slider.value);
      const understood = getToggleState("understood");
      const firstTry = getToggleState("firsttry");
      const { base, dayStreakMult, questionStreakMult, total } = calcXP(difficulty, understood, firstTry, questionStreak, dayStreak);
      const max = isMaxXP(difficulty, understood, firstTry);
      xpDisplay.textContent = total;
      const fontSize = 18 + Math.min(total, 150) / 150 * 22;
      xpDisplay.style.fontSize = `${fontSize.toFixed(1)}px`;
      const formulaEl = popup.querySelector(".rv-diff__xp-formula");
      if (formulaEl) {
        formulaEl.textContent = `${base} x ${dayStreakMult.toFixed(1)} (days) x ${questionStreakMult.toFixed(1)} (questions) = ${total} XP`;
      }
      xpDisplay.classList.remove("rv-diff__xp-pop");
      void xpDisplay.offsetWidth;
      xpDisplay.classList.add("rv-diff__xp-pop");
      const fillColor = difficultyColor(difficulty);
      valDisplay.style.color = fillColor;
      slider.style.setProperty("--rv-diff-fill", fillColor);
      slider.style.setProperty("--rv-diff-pct", `${difficulty / 5 * 100}%`);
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
        if (typeof onAfterDismiss === "function") onAfterDismiss();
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
      const { total: xp } = calcXP(rating, understood, firstTry, questionStreak, dayStreak);
      dismiss(() => onSubmit({ rating, understood, firstTry, xp }));
    });
    skipBtn.addEventListener("click", () => dismiss(onSkip));
    closeBtn.addEventListener("click", () => dismiss(onSkip));
    window.addEventListener("keydown", onKeyDown);
    updateXPPreview();
    document.documentElement.appendChild(popup);
    requestAnimationFrame(() => popup.classList.add("rv-diff--enter"));
  }
  function showDifficultyPopup(questionKey, state, { saveDifficultyRating: saveDifficultyRating2, onAfterDismiss = null }) {
    if (difficultyPopupActive) return;
    const popup = buildDifficultyPopup();
    mountDifficultyPopup(popup, {
      onSubmit: async (payload) => {
        await saveDifficultyRating2(questionKey, payload, state);
      },
      onSkip: () => {
      },
      questionStreak: state.questionStreak?.current ?? 0,
      dayStreak: state.streak?.currentStreak ?? 0,
      onAfterDismiss
    });
  }

  // src/content/ui/toast.js
  function buildGlassToast({ id, eyebrow, title, lede, metrics, accent = "teal" }) {
    if (document.getElementById(id)) return null;
    const panel = document.createElement("div");
    panel.id = id;
    panel.className = `rv-glass-toast rv-glass-toast--${accent}`;
    const metricsHtml = metrics.map(
      (metric) => `
        <div class="rv-glass-toast__metric">
          <span>${metric.label}</span>
          <strong>${metric.value}</strong>
        </div>`
    ).join("");
    panel.innerHTML = `
    <div class="rv-glass-toast__card" role="status" aria-live="polite" aria-label="${title}">
      <div class="rv-glass-toast__shine"></div>
      <div class="rv-glass-toast__header">
        <div>
          <p class="rv-glass-toast__eyebrow">${eyebrow}</p>
          <h2>${title}</h2>
        </div>
        <button type="button" aria-label="Dismiss" class="rv-glass-toast__close">\xD7</button>
      </div>
      <p class="rv-glass-toast__lede">${lede}</p>
      <div class="rv-glass-toast__grid">${metricsHtml}</div>
    </div>
  `;
    return panel;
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

  // src/content/gamification/achievements.js
  var achievementToastQueue = [];
  var achievementToastActive = false;
  function getMilestoneCount(state) {
    return Math.floor((state.timeSpentSeconds ?? 0) / ACHIEVEMENT_INTERVAL_SECONDS);
  }
  function renderAchievementPanel(milestoneSeconds) {
    achievementToastQueue.push(milestoneSeconds);
    pumpAchievementToastQueue();
  }
  function pumpAchievementToastQueue() {
    if (achievementToastActive || isDifficultyPopupActive() || achievementToastQueue.length === 0) return;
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

  // src/content/tracking/streak.js
  function updateStreak(state) {
    const today = (/* @__PURE__ */ new Date()).toDateString();
    const lastDate = state.streak?.lastStreakDate;
    if (lastDate === today) return;
    const yesterday = new Date(Date.now() - 864e5).toDateString();
    const current = lastDate === yesterday ? (state.streak?.currentStreak ?? 0) + 1 : 1;
    const longest = Math.max(current, state.streak?.longestStreak ?? 0);
    state.streak = { currentStreak: current, lastStreakDate: today, longestStreak: longest };
  }

  // src/content/tracking/questions.js
  var pendingDifficultyTimer = null;
  function getQuestionCompletionSnapshot() {
    const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
    const questions = /* @__PURE__ */ new Map();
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
  function getDetailedQuestionSnapshot() {
    const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
    const result = /* @__PURE__ */ new Map();
    buttons.forEach((button, index) => {
      const analytics = parseAnalyticsAttrs(button.getAttribute("data-analytics-attrs"));
      const questionKey = analytics.questionId || analytics.questionRef || `${getLeafPath()}:${index}`;
      const completionHost = button.closest("button, [role='button'], .MuiStack-root") || button;
      const completed = Boolean(completionHost.querySelector('[data-testid="CheckCircleIcon"]'));
      result.set(questionKey, { completed, index });
    });
    return result;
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
    const prevCompleted = state.pageQuestionProgress[currentPath]?.completed ?? 0;
    state.pageQuestionProgress[currentPath] = {
      completed: snapshot.completed,
      total: snapshot.total,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    state.currentQuestionPagePath = currentPath;
    if (snapshot.completed > 0 && prevCompleted === 0) {
      updateStreak(state);
    }
    return saveState(state);
  }
  function attachToggleClickListeners(state, getStopped, showDifficultyPopup2) {
    const onClick = (event) => {
      if (getStopped()) return;
      const target = event.target instanceof Element ? event.target.closest(QUESTION_TOGGLE_SELECTOR) : null;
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
          showDifficultyPopup2(questionKey, state);
        }
      }, 220);
    };
    document.documentElement.addEventListener("click", onClick, true);
    return () => {
      if (pendingDifficultyTimer) window.clearTimeout(pendingDifficultyTimer);
      document.documentElement.removeEventListener("click", onClick, true);
    };
  }

  // src/content/tracking/time.js
  async function updateTimeSpent(state, elapsedMs, { force = false } = {}) {
    if (elapsedMs <= 0) return;
    const previousMilestoneCount = getMilestoneCount(state);
    state.timeSpentMs = (state.timeSpentMs ?? state.timeSpentSeconds * 1e3 ?? 0) + elapsedMs;
    state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1e3);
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
            unlockedAt: (/* @__PURE__ */ new Date()).toISOString()
          });
          renderAchievementPanel(milestoneSeconds);
        }
      }
      state.achievements = unlocked;
    }
    if (force || elapsedMs >= 1e3 || state.timeSpentSeconds > 0) {
      const saved = await saveState(state);
      if (!saved) return false;
    }
    return true;
  }

  // src/content/index.js
  var welcomeShown = false;
  var isRunning = false;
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
    state.lastSeenAt = (/* @__PURE__ */ new Date()).toISOString();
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
    const showDiff = (questionKey, state2) => showDifficultyPopup(questionKey, state2, {
      saveDifficultyRating: (key, payload, st) => saveDifficultyRating(key, payload, st, saveState),
      onAfterDismiss: pumpAchievementToastQueue
    });
    const removeToggleListeners = attachToggleClickListeners(state, () => stopped, showDiff);
    const breakQuestionStreak = async () => {
      if ((state.questionStreak?.current ?? 0) <= 0) return;
      state.inventory = state.inventory ?? { questionStreakShields: 0 };
      if ((state.inventory.questionStreakShields ?? 0) > 0) {
        state.inventory.questionStreakShields -= 1;
        state.questionStreak = {
          ...state.questionStreak ?? {},
          protectedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        await saveState(state);
        return;
      }
      state.questionStreak = { ...state.questionStreak ?? {}, current: 0 };
      playExtensionSound("lost streak.mp3", 0.5);
      await saveState(state);
    };
    const stopTracking = ({ resetQuestionStreak = true } = {}) => {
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
      if (resetQuestionStreak) {
        breakQuestionStreak().catch((error) => {
          if (!isInvalidatedError(error)) {
            console.error("Revision Village Gamifier question streak reset failed:", error);
          }
        });
      }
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
        await breakQuestionStreak();
      } finally {
        stopTracking({ resetQuestionStreak: false });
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
    }, 2e3);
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
    if (areaName !== "local" || changes.rv_gamifier_disabled === void 0) return;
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
})();
