import { attachStyles } from "../styles.js";
import { escapeHtml } from "../html.js";
import {
  timeSince,
  formatTimeWc,
  getTopSubject,
  greetingFor,
  orbitRadius,
  WC_DEER
} from "./helpers.js";
import { rankForLevel, xpForLevel } from "../../../core/xp.js";
import { localDayKey } from "../../../core/dates.js";
import { DEFAULT_DAILY_GOAL, MAX_LEVEL } from "../../../core/constants.js";

const WELCOME_ID = "rv-welcome";
const RANK_TIERS = new Set(["bronze", "silver", "gold", "platinum", "diamond", "grandmaster"]);
// Bubble values longer than this drop to the smaller type size so they stay on one line.
const LONG_VALUE_LENGTH = 8;

let activeWelcome = null;

export function isWelcomeActive() {
  return Boolean(activeWelcome);
}

export function clearWelcome() {
  if (activeWelcome) activeWelcome.dismiss();
  document.getElementById(WELCOME_ID)?.remove();
}

// Three bubbles per side, clockwise from the upper left. The top and bottom of the orbit
// stay free for the greeting and the buttons.
function buildBubbles(state, previousSeenAt) {
  const streak = Number(state.streak?.currentStreak) || 0;
  const longestStreak = Number(state.streak?.longestStreak) || 0;
  const achievements = (state.achievements ?? []).length;
  const focusMilestones = Number(state.focusMilestones) || 0;
  const topSubject = getTopSubject(state);
  const todayQuestions = Number(state.daily?.[localDayKey()]?.questions) || 0;
  const dailyGoal = Number(state.settings?.dailyGoal) || DEFAULT_DAILY_GOAL;

  return [
    {
      label: "Today",
      value: `${todayQuestions}/${dailyGoal}`,
      sub: todayQuestions >= dailyGoal ? "goal reached" : "daily goal",
      deg: 312
    },
    {
      label: "Streak",
      value: streak > 0 ? `${streak} day${streak === 1 ? "" : "s"}` : "0 days",
      sub: streak > 0 ? `best ${longestStreak}d` : "complete a question",
      deg: 48
    },
    {
      label: "Badges",
      value: String(achievements),
      sub: focusMilestones > 0 ? `${focusMilestones} focus blocks` : "unlocked",
      deg: 90
    },
    {
      label: "Subject",
      value: topSubject ? topSubject.label : "None yet",
      sub: topSubject ? formatTimeWc(Math.floor(topSubject.time / 1000)) : "study to unlock",
      deg: 132
    },
    { label: "Time", value: formatTimeWc(state.timeSpentSeconds ?? 0), sub: "studied", deg: 228 },
    { label: "Seen", value: timeSince(previousSeenAt), sub: "last session", deg: 270 }
  ];
}

export function showWelcome(state, { previousSeenAt = null, onDisableSession = null } = {}) {
  const existing = document.getElementById(WELCOME_ID);
  if (existing || activeWelcome) return activeWelcome ? activeWelcome.dismiss : () => {};

  attachStyles();

  const safeState = state ?? {};
  const level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number(safeState.progression?.level) || 1)));
  const maxed = level >= MAX_LEVEL;
  const progress = maxed
    ? 100
    : Math.min(100, Math.max(0, Math.round(Number(safeState.progression?.progressPercent) || 0)));
  const xpLeft = Math.max(0, xpForLevel(level) - (Number(safeState.progression?.xp) || 0));
  const rank = rankForLevel(level);
  const override = safeState.profile?.titleOverride;
  const heroTitle = override ? String(override) : rank.name;
  const tier = RANK_TIERS.has(rank.id) ? rank.id : "bronze";
  const name = safeState.profile?.name;
  const bubbles = buildBubbles(safeState, previousSeenAt);

  const bubbleHtml = bubbles
    .map(
      ({ label, value, sub, deg }, index) => `
        <div class="rv-wc__bubble" data-deg="${deg}" style="--rv-wc-i: ${index}">
          <span class="rv-wc__bubble-label">${escapeHtml(label)}</span>
          <strong class="rv-wc__bubble-value${value.length > LONG_VALUE_LENGTH ? " rv-wc__bubble-value--long" : ""}">${escapeHtml(value)}</strong>
          <em class="rv-wc__bubble-sub">${escapeHtml(sub)}</em>
        </div>`
    )
    .join("");

  const screen = document.createElement("div");
  screen.id = WELCOME_ID;
  screen.innerHTML = `
    <div class="rv-wc__card" role="dialog" aria-modal="true" aria-label="Revision Village Gamifier welcome" tabindex="-1">
      <div class="rv-wc__blob rv-wc__blob--a"></div>
      <div class="rv-wc__blob rv-wc__blob--b"></div>
      <div class="rv-wc__orbit"></div>
      <div class="rv-wc__orbital">
        <div class="rv-wc__center-top">
          <div class="rv-wc__clock"><span class="rv-wc__hhmm">00</span><span class="rv-wc__colon">:</span><span class="rv-wc__hhmm">00</span></div>
          <div class="rv-wc__hero">
            <span class="rv-wc__hero-greet">${escapeHtml(greetingFor(new Date()))}${name ? "," : ""}</span>
            ${name ? `<span class="rv-wc__hero-name">${escapeHtml(name)}</span>` : ""}
          </div>
        </div>
        <div class="rv-wc__core">
          <pre class="rv-wc__ascii" aria-hidden="true">${escapeHtml(WC_DEER)}</pre>
          <svg class="rv-wc__ring" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="rv-wc__ring-track" cx="60" cy="60" r="56"></circle>
            ${progress > 0
              ? `<circle class="rv-wc__ring-fill" cx="60" cy="60" r="56" pathLength="100" style="--rv-wc-progress: ${progress}"></circle>`
              : ""}
          </svg>
          <div class="rv-wc__core-text">
            <span class="rv-wc__core-label">Level</span>
            <strong class="rv-wc__core-level">${level}</strong>
            <span class="rv-wc__hero-title rv-wc__hero-title--${escapeHtml(tier)}">${escapeHtml(heroTitle)}</span>
            <span class="rv-wc__core-sub">${maxed ? "Max level" : `${xpLeft} XP to level ${level + 1}`}</span>
          </div>
        </div>
        <div class="rv-wc__bubbles">${bubbleHtml}</div>
      </div>
      <div class="rv-wc__actions">
        <button class="rv-wc__dismiss" type="button">Let's go →</button>
        <button class="rv-wc__disable" type="button">Disable for this session</button>
      </div>
    </div>
  `;

  const card = screen.querySelector(".rv-wc__card");
  const bubbleNodes = [...screen.querySelectorAll(".rv-wc__bubble")];
  const clockParts = screen.querySelectorAll(".rv-wc__hhmm");
  const dismissButton = screen.querySelector(".rv-wc__dismiss");
  const previousFocus = document.activeElement;

  let dismissed = false;
  let clockInterval = null;
  let removeTimer = null;
  let layoutFrame = null;

  const updateClock = () => {
    const now = new Date();
    if (clockParts[0]) clockParts[0].textContent = String(now.getHours()).padStart(2, "0");
    if (clockParts[1]) clockParts[1].textContent = String(now.getMinutes()).padStart(2, "0");
  };

  // Positions are handed to CSS as custom properties so the stylesheet owns the transform
  // (entrance scale, compact-layout reset).
  const layoutBubbles = () => {
    layoutFrame = null;
    const radius = orbitRadius({ width: card.offsetWidth, height: card.offsetHeight });
    bubbleNodes.forEach((node) => {
      const deg = Number(node.dataset.deg) || 0;
      const rad = ((deg - 90) * Math.PI) / 180;
      node.style.setProperty("--rv-wc-x", `${Math.round(radius * Math.cos(rad))}px`);
      node.style.setProperty("--rv-wc-y", `${Math.round(radius * Math.sin(rad))}px`);
    });
  };

  const scheduleLayout = () => {
    if (layoutFrame !== null) return;
    layoutFrame = window.requestAnimationFrame(layoutBubbles);
  };

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    activeWelcome = null;
    if (clockInterval !== null) window.clearInterval(clockInterval);
    if (layoutFrame !== null) window.cancelAnimationFrame(layoutFrame);
    if (removeTimer !== null) window.clearTimeout(removeTimer);
    clockInterval = null;
    layoutFrame = null;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", scheduleLayout);
    screen.classList.remove("rv-wc--enter");
    screen.classList.add("rv-wc--exit");
    removeTimer = window.setTimeout(() => screen.remove(), 420);
    if (previousFocus && typeof previousFocus.focus === "function" && previousFocus.isConnected) {
      try { previousFocus.focus({ preventScroll: true }); } catch { /* focus may be refused */ }
    }
  };

  function onKeyDown(event) {
    if (dismissed) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === "Tab" && !screen.contains(event.target)) {
      event.preventDefault();
      dismissButton?.focus({ preventScroll: true });
    }
  }

  dismissButton?.addEventListener("click", dismiss);
  screen.querySelector(".rv-wc__disable")?.addEventListener("click", () => {
    dismiss();
    if (typeof onDisableSession === "function") onDisableSession();
  });
  screen.addEventListener("click", (event) => {
    if (event.target === screen) dismiss();
  });
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("resize", scheduleLayout);

  updateClock();
  clockInterval = window.setInterval(updateClock, 30000);

  document.documentElement.appendChild(screen);
  layoutBubbles();
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      if (!dismissed) screen.classList.add("rv-wc--enter");
    });
  });
  dismissButton?.focus({ preventScroll: true });

  activeWelcome = { dismiss };
  return dismiss;
}
