import { STATE_VERSION, DEFAULT_DAILY_GOAL, FOCUS_MILESTONE_SECONDS, PROFILE_NAME_MAX_LENGTH } from "./constants.js";
import { levelFromTotal, totalXpForLevel, xpForLevel } from "./xp.js";
import { isDayKey, localDayKey } from "./dates.js";

const DIFFICULTY_LEVELS = new Set(["easy", "medium", "hard"]);

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Finite number >= 0 (NaN/Infinity/strings that do not parse => fallback). */
export function num(value, fallback = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed < 0 ? fallback : parsed;
}

function int(value, fallback = 0) {
  return Math.floor(num(value, fallback));
}

/** Any finite number (may be negative), else null. null/undefined/"" stay null. */
function numOrNull(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function strOrNull(value, maxLength = 0) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return maxLength > 0 ? trimmed.slice(0, maxLength) : trimmed;
}

function boolOrNull(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

function isoOrNull(value) {
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    return null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return null;
}

/**
 * "YYYY-MM-DD" day key, accepting v1's `new Date().toDateString()` values
 * ("Mon Nov 03 2026") so a migrated daily streak keeps its anchor day.
 */
function toDayKey(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  if (isDayKey(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return localDayKey(parsed);
}

export function defaultState() {
  return {
    version: STATE_VERSION,
    profile: { name: null, titleOverride: null },
    settings: { dailyGoal: DEFAULT_DAILY_GOAL },
    visitedPages: 0,
    timeSpentMs: 0,
    timeSpentSeconds: 0,
    lastSeenAt: null,
    focusMilestones: 0,
    achievements: [],
    progression: { level: 1, xp: 0, progressPercent: 0, totalXp: 0 },
    economy: { braincells: 0, lifetimeBraincells: 0 },
    inventory: { questionStreakShields: 0 },
    streak: { currentStreak: 0, lastStreakDate: null, longestStreak: 0 },
    questionStreak: { current: 0, best: 0, protectedAt: null },
    daily: {},
    pageTime: {},
    pageQuestionProgress: {},
    questions: {},
    skills: {},
    rvSync: {
      syncedAt: null,
      questionbankCompleted: 0,
      quizCompleted: 0,
      revisitCount: 0,
      revisitQuestionIds: []
    },
    levelUpPending: false,
    lastLevelUp: null,
    lastEndedSessionId: null
  };
}

function normalizeAchievements(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    if (!isPlainObject(entry)) continue;
    const id = strOrNull(entry.id);
    if (!id || seen.has(id)) continue;
    // Focus milestones are a counter in v2, never achievements.
    if (entry.type === "focus-milestone" || id.startsWith("focus-")) continue;
    seen.add(id);
    out.push({
      id,
      type: strOrNull(entry.type) ?? "milestone",
      title: strOrNull(entry.title) ?? id,
      description: strOrNull(entry.description) ?? "",
      unlockedAt: isoOrNull(entry.unlockedAt)
    });
  }
  return out;
}

function countV1FocusMilestones(raw) {
  const list = Array.isArray(raw) ? raw : [];
  let count = 0;
  for (const entry of list) {
    if (!isPlainObject(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (entry.type === "focus-milestone" || id.startsWith("focus-")) count += 1;
  }
  return count;
}

function normalizeQuestionRecord(key, raw, fallbackPageKey) {
  const entry = isPlainObject(raw) ? raw : {};
  const difficultyLevel = strOrNull(entry.difficultyLevel);
  return {
    ref: strOrNull(entry.ref),
    pageKey: strOrNull(entry.pageKey) ?? fallbackPageKey ?? null,
    subjectSlug: strOrNull(entry.subjectSlug),
    subtopicId: strOrNull(entry.subtopicId),
    skillKey: strOrNull(entry.skillKey),
    difficultyLevel: difficultyLevel && DIFFICULTY_LEVELS.has(difficultyLevel.toLowerCase())
      ? difficultyLevel.toLowerCase()
      : null,
    difficultyValue: numOrNull(entry.difficultyValue),
    maximumMark: numOrNull(entry.maximumMark),
    calculatorAllowed: boolOrNull(entry.calculatorAllowed),
    completedAt: isoOrNull(entry.completedAt) ?? isoOrNull(entry.ratedAt),
    rated: entry.rated === true,
    // Imported from the RV account sync: completed on RV, never XP-bearing here.
    imported: entry.imported === true,
    understood: boolOrNull(entry.understood),
    firstTry: boolOrNull(entry.firstTry),
    xp: int(entry.xp, 0)
  };
}

function normalizeSkill(raw) {
  const entry = isPlainObject(raw) ? raw : {};
  const total = numOrNull(entry.total);
  return {
    subjectSlug: strOrNull(entry.subjectSlug),
    subjectName: strOrNull(entry.subjectName),
    topicName: strOrNull(entry.topicName),
    subtopicName: strOrNull(entry.subtopicName),
    completed: int(entry.completed, 0),
    // A missing or non-positive total means "unknown", never "already complete".
    total: total !== null && total > 0 ? total : null,
    // Where `total` came from: the visited page's real count ("page") beats the
    // RV progress estimate ("rv-progress"); null is an unknown/legacy total.
    totalSource: entry.totalSource === "page" || entry.totalSource === "rv-progress"
      ? entry.totalSource
      : null,
    xp: int(entry.xp, 0),
    lastPracticedAt: isoOrNull(entry.lastPracticedAt)
  };
}

/** Hard cap on the stored revisit bookmark list (ids only, no other payload). */
export const REVISIT_ID_CAP = 2000;

function normalizeRvSync(raw) {
  const entry = isPlainObject(raw) ? raw : {};
  const ids = [];
  const seen = new Set();
  if (Array.isArray(entry.revisitQuestionIds)) {
    for (const value of entry.revisitQuestionIds) {
      const id = strOrNull(value);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (ids.length < REVISIT_ID_CAP) ids.push(id);
    }
  }
  return {
    syncedAt: isoOrNull(entry.syncedAt),
    questionbankCompleted: int(entry.questionbankCompleted, 0),
    quizCompleted: int(entry.quizCompleted, 0),
    revisitCount: Math.max(int(entry.revisitCount, 0), ids.length),
    revisitQuestionIds: ids
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUESTION_REF_PATTERN = /^[A-Za-z]{1,6}\d{1,6}$/;

/**
 * v1 stored bare question keys: a questionId uuid, a questionRef ("AA835"), or
 * `${leafPath}:${index}`. v2 keys are namespaced (`rv:<uuid>`, `ref:<REF>`,
 * `${pageKey}#<index>`), so uuid/ref keys are mapped onto the new namespaces.
 */
function migrateQuestionKey(key) {
  if (UUID_PATTERN.test(key)) return { key: `rv:${key}`, ref: null, pageKey: null };
  if (QUESTION_REF_PATTERN.test(key)) return { key: `ref:${key}`, ref: key, pageKey: null };
  if (key.includes("#")) return { key, ref: null, pageKey: key.slice(0, key.indexOf("#")) };
  const separator = key.lastIndexOf(":");
  const pageKey = separator > 0 ? key.slice(0, separator) : null;
  return { key, ref: null, pageKey };
}

/** v1 `questionDifficulty` map -> v2 `questions` records (rated, XP preserved). */
function migrateQuestionDifficulty(raw) {
  const source = isPlainObject(raw) ? raw : {};
  const out = {};
  for (const [rawKey, value] of Object.entries(source)) {
    if (!isPlainObject(value) || !rawKey) continue;
    const mapped = migrateQuestionKey(rawKey);
    const rating = numOrNull(value.rating);
    out[mapped.key] = {
      ref: mapped.ref,
      pageKey: mapped.pageKey,
      subjectSlug: null,
      subtopicId: null,
      skillKey: null,
      difficultyLevel: null,
      // v1 stored a 0-5 self rating, not RV's 0-100 difficulty: do not pretend otherwise.
      difficultyValue: null,
      maximumMark: null,
      calculatorAllowed: null,
      completedAt: isoOrNull(value.ratedAt),
      rated: true,
      imported: false,
      understood: boolOrNull(value.understood),
      firstTry: boolOrNull(value.firstTry),
      xp: int(value.xp, rating !== null ? Math.round(Math.max(0, rating) * 20) : 0)
    };
  }
  return out;
}

/**
 * Coerces any stored blob into a complete, type-correct v2 state.
 * Non-destructive v1 -> v2 migration: v1 data is carried over, focus-milestone
 * achievements become the `focusMilestones` counter, `ranks` is dropped (ranks are
 * derived from level), `questionDifficulty` becomes `questions`.
 */
export function normalizeState(raw) {
  const base = defaultState();
  const source = isPlainObject(raw) ? raw : {};
  const legacy = num(source.version, 0) < STATE_VERSION;

  const profileSource = isPlainObject(source.profile) ? source.profile : {};
  const settingsSource = isPlainObject(source.settings) ? source.settings : {};
  const progressionSource = isPlainObject(source.progression) ? source.progression : {};
  const economySource = isPlainObject(source.economy) ? source.economy : {};
  const inventorySource = isPlainObject(source.inventory) ? source.inventory : {};
  const streakSource = isPlainObject(source.streak) ? source.streak : {};
  const questionStreakSource = isPlainObject(source.questionStreak) ? source.questionStreak : {};

  const state = base;

  state.profile = {
    name: strOrNull(profileSource.name, PROFILE_NAME_MAX_LENGTH),
    titleOverride: strOrNull(profileSource.titleOverride, PROFILE_NAME_MAX_LENGTH)
  };

  const dailyGoal = Math.round(num(settingsSource.dailyGoal, DEFAULT_DAILY_GOAL));
  state.settings = { dailyGoal: Math.min(100, Math.max(1, dailyGoal || DEFAULT_DAILY_GOAL)) };

  state.visitedPages = int(source.visitedPages, 0);

  const storedMs = Number(source.timeSpentMs);
  const storedSeconds = Number(source.timeSpentSeconds);
  const timeSpentMs = Number.isFinite(storedMs) && storedMs >= 0
    ? storedMs
    : (Number.isFinite(storedSeconds) && storedSeconds >= 0 ? storedSeconds * 1000 : 0);
  state.timeSpentMs = Math.round(timeSpentMs);
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1000);

  state.lastSeenAt = isoOrNull(source.lastSeenAt);

  const derivedMilestones = Math.floor(state.timeSpentSeconds / FOCUS_MILESTONE_SECONDS);
  const storedMilestones = legacy
    ? Math.max(int(source.focusMilestones, 0), countV1FocusMilestones(source.achievements))
    : int(source.focusMilestones, 0);
  state.focusMilestones = Math.max(storedMilestones, derivedMilestones);

  state.achievements = normalizeAchievements(source.achievements);

  const level = Math.max(1, int(progressionSource.level, 1));
  const levelXp = int(progressionSource.xp, 0);
  const storedTotal = Number(progressionSource.totalXp);
  const totalXp = Number.isFinite(storedTotal) && storedTotal >= 0
    ? Math.round(storedTotal)
    : totalXpForLevel(level) + Math.min(levelXp, xpForLevel(level));
  state.progression = levelFromTotal(totalXp);

  const braincells = int(economySource.braincells, 0);
  state.economy = {
    braincells,
    lifetimeBraincells: Math.max(int(economySource.lifetimeBraincells, 0), braincells)
  };

  state.inventory = { questionStreakShields: int(inventorySource.questionStreakShields, 0) };

  const lastStreakDate = toDayKey(streakSource.lastStreakDate);
  const currentStreak = int(streakSource.currentStreak, 0);
  state.streak = {
    currentStreak,
    lastStreakDate,
    longestStreak: Math.max(int(streakSource.longestStreak, 0), currentStreak)
  };

  const questionStreakCurrent = int(questionStreakSource.current, 0);
  state.questionStreak = {
    current: questionStreakCurrent,
    best: Math.max(int(questionStreakSource.best, 0), questionStreakCurrent),
    protectedAt: isoOrNull(questionStreakSource.protectedAt)
  };

  state.daily = {};
  if (isPlainObject(source.daily)) {
    for (const [key, value] of Object.entries(source.daily)) {
      if (!isDayKey(key) || !isPlainObject(value)) continue;
      state.daily[key] = {
        questions: int(value.questions, 0),
        xp: int(value.xp, 0),
        timeMs: Math.round(num(value.timeMs, 0))
      };
    }
  }

  state.pageTime = {};
  if (isPlainObject(source.pageTime)) {
    for (const [key, value] of Object.entries(source.pageTime)) {
      if (!key) continue;
      state.pageTime[key] = Math.round(num(value, 0));
    }
  }

  state.pageQuestionProgress = {};
  if (isPlainObject(source.pageQuestionProgress)) {
    for (const [key, value] of Object.entries(source.pageQuestionProgress)) {
      if (!key || !isPlainObject(value)) continue;
      state.pageQuestionProgress[key] = {
        completed: int(value.completed, 0),
        total: int(value.total, 0),
        updatedAt: isoOrNull(value.updatedAt)
      };
    }
  }

  state.questions = {};
  if (isPlainObject(source.questions)) {
    for (const [key, value] of Object.entries(source.questions)) {
      if (!key) continue;
      state.questions[key] = normalizeQuestionRecord(key, value, null);
    }
  }
  if (isPlainObject(source.questionDifficulty)) {
    const migrated = migrateQuestionDifficulty(source.questionDifficulty);
    for (const [key, value] of Object.entries(migrated)) {
      if (!state.questions[key]) state.questions[key] = value;
    }
  }

  state.skills = {};
  if (isPlainObject(source.skills)) {
    for (const [key, value] of Object.entries(source.skills)) {
      if (!key || !isPlainObject(value)) continue;
      state.skills[key] = normalizeSkill(value);
    }
  }

  state.rvSync = normalizeRvSync(source.rvSync);

  state.levelUpPending = source.levelUpPending === true;
  if (isPlainObject(source.lastLevelUp)) {
    const from = int(source.lastLevelUp.from, 0);
    const to = int(source.lastLevelUp.to, 0);
    state.lastLevelUp = to > 0 ? { from, to, at: isoOrNull(source.lastLevelUp.at) } : null;
  } else {
    state.lastLevelUp = null;
  }

  state.lastEndedSessionId = strOrNull(source.lastEndedSessionId);
  state.version = STATE_VERSION;
  return state;
}

export function isLegacyState(raw) {
  if (!isPlainObject(raw)) return false;
  return num(raw.version, 0) < STATE_VERSION;
}
