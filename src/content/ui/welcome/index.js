import { attachGlassToastStyles } from "../styles.js";
import { timeSince, formatTimeWc, getTopSubject, WC_DEER } from "./helpers.js";

const WC_LEVEL_TITLES = [
  { minLevel: 1,  title: "Glassborn Novice" },
  { minLevel: 3,  title: "Copper Initiate" },
  { minLevel: 5,  title: "Bronze Scholar" },
  { minLevel: 8,  title: "Silver Analyst" },
  { minLevel: 12, title: "Gold Strategist" },
  { minLevel: 18, title: "Platinum Tactician" },
  { minLevel: 25, title: "Emerald Architect" },
  { minLevel: 33, title: "Sapphire Commander" },
  { minLevel: 40, title: "Diamond Virtuoso" },
  { minLevel: 47, title: "Onyx Grandmaster" },
  { minLevel: 50, title: "Revision Sovereign" }
];
const WC_TIME_TITLES = [
  { title: "Hour Forger",         seconds: 3600 },
  { title: "Day Tamer",           seconds: 10800 },
  { title: "Epoch Keeper",        seconds: 21600 },
  { title: "Platinum Continuum",  seconds: 43200 },
  { title: "Onyx Ascendant",      seconds: 86400 },
  { title: "Bank Initiate",       seconds: 1800,  qbOnly: true },
  { title: "Past Paper Hunter",   seconds: 7200,  qbOnly: true },
  { title: "Markscheme Tyrant",   seconds: 18000, qbOnly: true },
  { title: "Platinum Examiner",   seconds: 36000, qbOnly: true },
  { title: "Onyx Invigilator",    seconds: 72000, qbOnly: true },
  { title: "Subject Scout",       seconds: 1800,  subjectOnly: true },
  { title: "Subject Keeper",      seconds: 7200,  subjectOnly: true },
  { title: "Chronos Lord",        seconds: 18000, subjectOnly: true },
  { title: "Platinum Savant",     seconds: 36000, subjectOnly: true },
  { title: "Onyx Oracle",         seconds: 72000, subjectOnly: true }
];
const WC_TITLE_TIERS = {
  "Glassborn Novice": "glass", "Copper Initiate": "bronze", "Bronze Scholar": "bronze",
  "Silver Analyst": "silver", "Gold Strategist": "gold", "Platinum Tactician": "platinum",
  "Emerald Architect": "gold", "Sapphire Commander": "platinum", "Diamond Virtuoso": "platinum",
  "Onyx Grandmaster": "onyx", "Revision Sovereign": "onyx",
  "Hour Forger": "bronze", "Day Tamer": "silver", "Epoch Keeper": "gold",
  "Platinum Continuum": "platinum", "Onyx Ascendant": "onyx",
  "Bank Initiate": "bronze", "Past Paper Hunter": "silver", "Markscheme Tyrant": "gold",
  "Platinum Examiner": "platinum", "Onyx Invigilator": "onyx",
  "Subject Scout": "bronze", "Subject Keeper": "silver", "Chronos Lord": "gold",
  "Platinum Savant": "platinum", "Onyx Oracle": "onyx"
};

export function buildWelcomeScreen(state) {
  if (document.getElementById("rv-welcome")) return null;

  const level = state.progression?.level ?? 1;
  let levelTitle = WC_LEVEL_TITLES[0].title;
  for (const entry of WC_LEVEL_TITLES) {
    if (level >= entry.minLevel) levelTitle = entry.title;
  }

  const getActiveTitle = () => {
    const override = state.profile?.titleOverride;
    if (!override) return levelTitle;
    // Check level titles
    const levelMatch = WC_LEVEL_TITLES.find((t) => t.title === override);
    if (levelMatch && level >= levelMatch.minLevel) return override;
    // Check time-based titles using total seconds or pageTime
    const totalSeconds = state.timeSpentSeconds ?? 0;
    const pageTime = state.pageTime ?? {};
    const qbSeconds = Object.entries(pageTime)
      .filter(([k]) => k.includes("questionbank"))
      .reduce((sum, [, ms]) => sum + Math.floor(ms / 1000), 0);
    const subjectSeconds = Math.max(
      ...Object.values(pageTime).map((ms) => Math.floor(ms / 1000)), 0
    );
    const timeMatch = WC_TIME_TITLES.find((t) => t.title === override);
    if (timeMatch) {
      const relevant = timeMatch.qbOnly ? qbSeconds
        : timeMatch.subjectOnly ? subjectSeconds
        : totalSeconds;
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
  const topSubjectSub = topSubject ? formatTimeWc(Math.floor(topSubject.time / 1000)) : "Study to unlock";
  const streakLabel = streak > 0 ? `${streak} day${streak !== 1 ? "s" : ""}` : "0 days";
  const streakSub = streak > 0 ? `Best: ${longestStreak}d` : "Complete a question";

  // 6 bubbles at clock positions: 11, 1, 3, 5, 7, 9 o'clock (in degrees)
  const bubbles = [
    { label: "Time",     value: totalTime,        sub: "total",         deg: 330 },
    { label: "Level",    value: `${level}`,        sub: heroTitle,       deg: 30  },
    { label: "Badges",   value: `${achievements}`, sub: "unlocked",      deg: 90  },
    { label: "Streak",   value: streakLabel,        sub: streakSub,       deg: 150 },
    { label: "Subject",  value: topSubjectLabel,    sub: topSubjectSub,   deg: 210 },
    { label: "Seen",     value: since,              sub: "last session",  deg: 270 },
  ];

  const R = 360; // orbital radius px from card center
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
        <button class="rv-wc__dismiss" type="button">Let's go →</button>
        <button class="rv-wc__disable" type="button">Disable for this session</button>
      </div>
    </div>
  `;

  return screen;
}

export function mountWelcomeScreen(screen, { onDisable = null } = {}) {
  attachGlassToastStyles();

  let clockInterval = null;

  const clockEl = screen.querySelector(".rv-wc__clock");
  const hhEl = clockEl ? clockEl.querySelectorAll(".rv-wc__hhmm") : [];
  const updateClock = () => {
    if (!clockEl) return;
    const now = new Date();
    if (hhEl[0]) hhEl[0].textContent = String(now.getHours()).padStart(2, "0");
    if (hhEl[1]) hhEl[1].textContent = String(now.getMinutes()).padStart(2, "0");
  };
  updateClock();
  clockInterval = setInterval(updateClock, 60000);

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
