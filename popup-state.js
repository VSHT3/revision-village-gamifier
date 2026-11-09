/**
 * Shared read-side helpers for the extension pages (side panel, options, shop).
 * Pure presentation + storage reads. Every WRITE goes through dispatch(), which
 * messages the background service worker — the single writer of rv_gamifier_state.
 * Requires dist/rv-core.js (window.RVCore) to be loaded first.
 */
const RVCoreApi = window.RVCore || {};

const RV_STORAGE_KEY = RVCoreApi.RV_STORAGE_KEY || "rv_gamifier_state";
const RV_DISABLED_KEY = RVCoreApi.RV_DISABLED_KEY || "rv_gamifier_disabled";
const MAX_LEVEL = RVCoreApi.MAX_LEVEL || 50;
const DEFAULT_DAILY_GOAL = RVCoreApi.DEFAULT_DAILY_GOAL || 5;
const QSS_COST = RVCoreApi.QSS_COST || 2;
const FOCUS_MILESTONE_SECONDS = RVCoreApi.FOCUS_MILESTONE_SECONDS || 300;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function toFiniteNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, toFiniteNumber(seconds));
  if (safeSeconds < 60) return `${Math.floor(safeSeconds)}s`;
  const minutes = Math.floor(safeSeconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

function formatDate(isoish) {
  if (!isoish) return "never";
  const time = typeof isoish === "number" ? isoish : Date.parse(isoish);
  if (!Number.isFinite(time)) return "never";
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/* ------------------------------------------------------------------ state */

function normalizeState(raw) {
  if (typeof RVCoreApi.normalizeState === "function") return RVCoreApi.normalizeState(raw);
  return raw ?? null;
}

async function loadState() {
  const result = await chrome.storage.local.get(RV_STORAGE_KEY);
  return normalizeState(result[RV_STORAGE_KEY] ?? null);
}

async function loadDisabled() {
  const result = await chrome.storage.local.get(RV_DISABLED_KEY);
  return result[RV_DISABLED_KEY] === true;
}

async function setDisabled(disabled) {
  await chrome.storage.local.set({ [RV_DISABLED_KEY]: disabled === true });
}

/**
 * Single-writer write path. Resolves with the fresh normalized state.
 * Rejects with a readable Error when the background refuses the event.
 */
async function dispatch(event) {
  const response = await chrome.runtime.sendMessage({ type: "rv:dispatch", event });
  if (!response) throw new Error("No response from the extension background worker.");
  if (!response.ok) throw new Error(response.error || "The extension rejected that action.");
  return {
    state: normalizeState(response.state),
    effects: response.effects || {}
  };
}

/* -------------------------------------------------------------- page time */

function normalizeTrackedPath(path) {
  if (!path) return null;
  const segments = String(path)
    .toLowerCase()
    .split("/")
    .filter(Boolean);
  return segments.length > 0 ? segments.join("/") : null;
}

function getNormalizedPageTime(pageTime) {
  if (!pageTime) return {};
  const normalized = {};
  for (const [path, ms] of Object.entries(pageTime)) {
    const key = normalizeTrackedPath(path);
    if (!key) continue;
    normalized[key] = (normalized[key] ?? 0) + Math.max(0, toFiniteNumber(ms));
  }
  return normalized;
}

function getRollupTime(pageTime, prefix) {
  if (!pageTime) return 0;
  const search = prefix ? prefix + "/" : "";
  let total = 0;
  for (const [key, ms] of Object.entries(pageTime)) {
    if (!prefix || key === prefix || key.startsWith(search)) total += toFiniteNumber(ms);
  }
  return Math.floor(total / 1000);
}

function getChildren(pageTime, prefix) {
  if (!pageTime) return [];
  const search = prefix ? prefix + "/" : "";
  const results = new Set();
  for (const key of Object.keys(pageTime)) {
    if (prefix && key !== prefix && !key.startsWith(search)) continue;
    const next = key.slice(search.length).split("/")[0];
    if (next) results.add(next);
  }
  return [...results].sort();
}

function hasChildren(pageTime, prefix) {
  if (!pageTime || !prefix) return false;
  const search = prefix + "/";
  return Object.keys(pageTime).some((key) => key.startsWith(search));
}

function getSectionTime(pageTime, sectionName) {
  if (!pageTime) return 0;
  const needle = "/" + sectionName + "/";
  let total = 0;
  for (const [key, ms] of Object.entries(pageTime)) {
    if (("/" + key + "/").includes(needle)) total += toFiniteNumber(ms);
  }
  return Math.floor(total / 1000);
}

/* ------------------------------------------------------------ path labels */

const SEGMENT_ACRONYMS = new Set(["ib", "sl", "hl", "aa", "ai", "ess", "tok", "ia"]);
const SUBJECT_LABELS = {
  "ib-math": "IB Math",
  "ib-mathematics": "IB Math",
  "ib-biology": "IB Biology",
  "ib-chemistry": "IB Chemistry",
  "ib-physics": "IB Physics",
  "ib-psychology": "IB Psychology",
  "ib-economics": "IB Economics",
  "ib-business": "IB Business",
  "ib-history": "IB History",
  "ib-english": "IB English",
  "ib-ess": "IB ESS",
  "ib-global-politics": "IB Global Politics",
  "ib-theory-of-knowledge": "IB TOK",
  manual: "Manual Entry"
};

function formatSegment(seg) {
  return String(seg ?? "")
    .split("-")
    .map((word) =>
      SEGMENT_ACRONYMS.has(word.toLowerCase())
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");
}

function formatSubjectName(seg) {
  return SUBJECT_LABELS[seg] || formatSegment(seg);
}

function formatPathLabel(path) {
  const normalized = normalizeTrackedPath(path);
  if (!normalized) return "Current page";
  const segments = normalized.split("/");
  if (segments.length === 1) return formatSubjectName(segments[0]);
  const tail = segments.slice(-2).map(formatSegment).join(" › ");
  return tail || formatSegment(segments[segments.length - 1]);
}

/**
 * The pages have no tabs permission, so "current page" is defined as the most
 * recently updated pageQuestionProgress entry. Keys are trusted verbatim
 * (contract §4: no sl/hl stripping) and only normalized for display.
 */
function getCurrentPageQuestionProgress(state) {
  const entries = Object.entries(state?.pageQuestionProgress ?? {});
  if (entries.length === 0) return null;

  let best = null;
  for (const [pageKey, progress] of entries) {
    if (!progress) continue;
    const updatedAt = typeof progress.updatedAt === "number"
      ? progress.updatedAt
      : Date.parse(progress.updatedAt ?? "");
    const rank = Number.isFinite(updatedAt) ? updatedAt : 0;
    if (!best || rank > best.rank) {
      best = {
        rank,
        pageKey,
        completed: Math.max(0, toFiniteNumber(progress.completed)),
        total: Math.max(0, toFiniteNumber(progress.total)),
        updatedAt: progress.updatedAt ?? null
      };
    }
  }
  if (!best) return null;
  return {
    pageKey: best.pageKey,
    label: formatPathLabel(best.pageKey),
    completed: best.completed,
    total: best.total,
    updatedAt: best.updatedAt
  };
}

/* ------------------------------------------------------- level and ranks */

function xpForLevel(level) {
  if (typeof RVCoreApi.xpForLevel === "function") return RVCoreApi.xpForLevel(level);
  return 100 + (Math.max(1, toFiniteNumber(level) || 1) - 1) * 20;
}

const FALLBACK_RANKS = [
  { id: "bronze", name: "Bronze", minLevel: 1 },
  { id: "silver", name: "Silver", minLevel: 10 },
  { id: "gold", name: "Gold", minLevel: 20 },
  { id: "platinum", name: "Platinum", minLevel: 30 },
  { id: "diamond", name: "Diamond", minLevel: 40 },
  { id: "grandmaster", name: "Grandmaster", minLevel: 50 }
];

function getRanks() {
  return Array.isArray(RVCoreApi.RANKS) && RVCoreApi.RANKS.length > 0 ? RVCoreApi.RANKS : FALLBACK_RANKS;
}

function rankForLevel(level) {
  if (typeof RVCoreApi.rankForLevel === "function") return RVCoreApi.rankForLevel(level);
  const ranks = getRanks();
  let current = ranks[0];
  for (const rank of ranks) {
    if (level >= rank.minLevel) current = rank;
  }
  const next = ranks.find((rank) => rank.minLevel > level) || null;
  return {
    id: current.id,
    name: current.name,
    minLevel: current.minLevel,
    nextName: next?.name ?? null,
    nextMinLevel: next?.minLevel ?? null
  };
}

const RANK_TIER_CLASS = {
  bronze: "bronze",
  silver: "silver",
  gold: "gold",
  platinum: "platinum",
  diamond: "platinum",
  grandmaster: "onyx"
};

function getTitleTier(rankId) {
  return RANK_TIER_CLASS[String(rankId ?? "").toLowerCase()] || "bronze";
}

function getLevelInfo(state) {
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.floor(toFiniteNumber(state?.progression?.level)) || 1));
  const xp = Math.max(0, toFiniteNumber(state?.progression?.xp));
  const needed = Math.max(1, xpForLevel(level));
  const atMax = level >= MAX_LEVEL;
  const progressPercent = atMax ? 100 : Math.max(0, Math.min(100, Math.round((xp / needed) * 100)));
  const rank = rankForLevel(level);

  const rankSpan = rank.nextMinLevel ? rank.nextMinLevel - rank.minLevel : 0;
  const levelsIntoRank = level - rank.minLevel;
  const rankPercent = rankSpan > 0
    ? Math.max(0, Math.min(100, Math.round(((levelsIntoRank + (atMax ? 1 : xp / needed)) / rankSpan) * 100)))
    : 100;

  return {
    level,
    xp,
    xpForNextLevel: needed,
    atMax,
    progressPercent,
    totalXp: Math.max(0, toFiniteNumber(state?.progression?.totalXp)),
    rank,
    rankPercent,
    rankTier: getTitleTier(rank.id),
    levelsToNextRank: rank.nextMinLevel ? Math.max(0, rank.nextMinLevel - level) : 0
  };
}

function getProfileName(state) {
  const name = state?.profile?.name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

/** Unlocked titles = the rank names reached at the current level. */
function getAvailableTitles(state) {
  const level = getLevelInfo(state).level;
  return getRanks().map((rank) => ({
    title: rank.name,
    source: rank.minLevel <= 1 ? "Level 1" : `Level ${rank.minLevel}+`,
    unlocked: level >= rank.minLevel
  }));
}

function getActiveTitle(state, levelInfo) {
  const info = levelInfo || getLevelInfo(state);
  const override = state?.profile?.titleOverride;
  if (typeof override === "string" && override.trim()) {
    const match = getAvailableTitles(state).find((entry) => entry.title === override.trim() && entry.unlocked);
    if (match) return match.title;
  }
  return info.rank.name;
}

/* ---------------------------------------------------------------- economy */

function getBraincells(state) {
  return Math.max(0, Math.floor(toFiniteNumber(state?.economy?.braincells)));
}

function getQuestionStreakShields(state) {
  return Math.max(0, Math.floor(toFiniteNumber(state?.inventory?.questionStreakShields)));
}

/* ------------------------------------------------------------ daily goal */

function todayKey(date = new Date()) {
  if (typeof RVCoreApi.localDayKey === "function") return RVCoreApi.localDayKey(date);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function getDailyGoal(state) {
  const goal = Math.floor(toFiniteNumber(state?.settings?.dailyGoal));
  return goal >= 1 ? Math.min(100, goal) : DEFAULT_DAILY_GOAL;
}

function getDailyProgress(state) {
  const key = todayKey();
  const today = state?.daily?.[key] ?? {};
  const goal = getDailyGoal(state);
  const questions = Math.max(0, Math.floor(toFiniteNumber(today.questions)));
  return {
    dayKey: key,
    goal,
    questions,
    xp: Math.max(0, Math.round(toFiniteNumber(today.xp))),
    timeSeconds: Math.floor(Math.max(0, toFiniteNumber(today.timeMs)) / 1000),
    percent: goal > 0 ? Math.max(0, Math.min(100, Math.round((questions / goal) * 100))) : 0,
    met: questions >= goal
  };
}

/* ----------------------------------------------------------------- skills */

function humanizeSkillName(skill, skillKey) {
  if (skill?.subtopicName) return skill.subtopicName;
  const tail = String(skillKey ?? "").split("/").pop() || "";
  if (!tail) return "Unnamed skill";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(tail)) return "Unnamed skill";
  return formatSegment(tail.replace(/_/g, "-"));
}

function getSkillGroups(state) {
  const groups = new Map();

  for (const [skillKey, raw] of Object.entries(state?.skills ?? {})) {
    if (!raw) continue;
    const completed = Math.max(0, Math.floor(toFiniteNumber(raw.completed)));
    const totalRaw = Math.floor(toFiniteNumber(raw.total));
    const total = totalRaw > 0 ? totalRaw : null;
    const subjectSlug = raw.subjectSlug || String(skillKey).split("/")[0] || "other";
    const subjectName = raw.subjectName || formatSubjectName(subjectSlug);

    const skill = {
      key: skillKey,
      name: humanizeSkillName(raw, skillKey),
      topicName: raw.topicName || null,
      completed,
      total,
      percent: total ? Math.max(0, Math.min(100, Math.round((completed / total) * 100))) : null,
      xp: Math.max(0, Math.round(toFiniteNumber(raw.xp))),
      lastPracticedAt: raw.lastPracticedAt ?? null
    };

    if (!groups.has(subjectSlug)) {
      groups.set(subjectSlug, { subjectSlug, subjectName, skills: [], completed: 0, total: 0, xp: 0 });
    }
    const group = groups.get(subjectSlug);
    group.skills.push(skill);
    group.completed += completed;
    group.total += total ?? 0;
    group.xp += skill.xp;
  }

  const list = [...groups.values()];
  for (const group of list) {
    // Weakest first: lowest completion ratio, unknown totals last.
    group.skills.sort((left, right) => {
      const leftPct = left.percent ?? 999;
      const rightPct = right.percent ?? 999;
      if (leftPct !== rightPct) return leftPct - rightPct;
      return left.name.localeCompare(right.name);
    });
    group.percent = group.total > 0
      ? Math.max(0, Math.min(100, Math.round((group.completed / group.total) * 100)))
      : null;
  }
  list.sort((left, right) => right.xp - left.xp || left.subjectName.localeCompare(right.subjectName));
  return list;
}

/** The subtopic the student should practise next: weakest incomplete skill. */
function getPracticeNextKey(groups) {
  let best = null;
  for (const group of groups) {
    for (const skill of group.skills) {
      if (skill.percent === null || skill.percent >= 100) continue;
      if (!best || skill.percent < best.percent) best = skill;
    }
  }
  return best?.key ?? null;
}

/* ----------------------------------------------------------- achievements */

function getAchievementCatalog() {
  return Array.isArray(RVCoreApi.ACHIEVEMENTS) ? RVCoreApi.ACHIEVEMENTS : [];
}

function getUnlockedAchievementMap(state) {
  const map = new Map();
  for (const entry of state?.achievements ?? []) {
    if (entry?.id) map.set(entry.id, entry);
  }
  return map;
}

function getFocusMilestones(state) {
  return Math.max(0, Math.floor(toFiniteNumber(state?.focusMilestones)));
}

/* -------------------------------------------------------------- rv sync */

/** Short relative label for a sync timestamp, e.g. "just now", "4m ago". */
function formatRelativeTime(isoish, now = Date.now()) {
  if (!isoish) return "never";
  const time = typeof isoish === "number" ? isoish : Date.parse(isoish);
  if (!Number.isFinite(time)) return "never";
  const deltaSeconds = Math.round((now - time) / 1000);
  if (deltaSeconds < 45) return "just now";
  const minutes = Math.round(deltaSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(time);
}

/**
 * Read-side view of state.rvSync (Revision Village account import).
 * Tolerates a missing/partial block so the first run renders an empty state.
 */
function getRvSync(state) {
  const raw = state?.rvSync ?? null;
  const syncedAt = typeof raw?.syncedAt === "string" && raw.syncedAt ? raw.syncedAt : null;
  const revisitIds = Array.isArray(raw?.revisitQuestionIds) ? raw.revisitQuestionIds.length : 0;

  return {
    hasSynced: syncedAt !== null,
    syncedAt,
    syncedLabel: syncedAt ? formatRelativeTime(syncedAt) : "never",
    questionbankCompleted: Math.max(0, Math.floor(toFiniteNumber(raw?.questionbankCompleted))),
    quizCompleted: Math.max(0, Math.floor(toFiniteNumber(raw?.quizCompleted))),
    revisitCount: Math.max(0, Math.floor(toFiniteNumber(raw?.revisitCount)), revisitIds)
  };
}

window.RVPopupState = {
  RV_STORAGE_KEY,
  RV_DISABLED_KEY,
  MAX_LEVEL,
  DEFAULT_DAILY_GOAL,
  QSS_COST,
  FOCUS_MILESTONE_SECONDS,
  escapeHtml,
  formatTime,
  formatDate,
  formatRelativeTime,
  normalizeState,
  loadState,
  loadDisabled,
  setDisabled,
  dispatch,
  normalizeTrackedPath,
  getNormalizedPageTime,
  getRollupTime,
  getChildren,
  hasChildren,
  getSectionTime,
  formatSegment,
  formatSubjectName,
  formatPathLabel,
  getCurrentPageQuestionProgress,
  xpForLevel,
  rankForLevel,
  getRanks,
  getTitleTier,
  getLevelInfo,
  getProfileName,
  getAvailableTitles,
  getActiveTitle,
  getBraincells,
  getQuestionStreakShields,
  todayKey,
  getDailyGoal,
  getDailyProgress,
  getSkillGroups,
  getPracticeNextKey,
  getAchievementCatalog,
  getUnlockedAchievementMap,
  getFocusMilestones,
  getRvSync
};
