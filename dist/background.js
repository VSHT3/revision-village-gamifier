// src/core/constants.js
var RV_STORAGE_KEY = "rv_gamifier_state";
var STATE_VERSION = 2;
var MAX_LEVEL = 50;
var FOCUS_MILESTONE_SECONDS = 300;
var MAX_TIME_DELTA_MS = 6e4;
var QSS_COST = 2;
var DEFAULT_DAILY_GOAL = 5;
var DAILY_RETENTION_DAYS = 60;
var PROFILE_NAME_MAX_LENGTH = 40;
var MANUAL_TIME_PAGE_KEY = "manual/testing-session";
var MAX_XP_MULTIPLIER = 3;

// src/core/xp.js
function finite(value, fallback = 0) {
  const num2 = Number(value);
  return Number.isFinite(num2) ? num2 : fallback;
}
function xpForLevel(level) {
  const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
  return 100 + (safe - 1) * 20;
}
function totalXpForLevel(level) {
  const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
  let total = 0;
  for (let current = 1; current < safe; current += 1) total += xpForLevel(current);
  return total;
}
function levelFromTotal(totalXpInput) {
  const totalXp = Math.max(0, Math.round(finite(totalXpInput, 0)));
  let level = 1;
  let remaining = totalXp;
  while (level < MAX_LEVEL) {
    const needed2 = xpForLevel(level);
    if (remaining < needed2) break;
    remaining -= needed2;
    level += 1;
  }
  if (level >= MAX_LEVEL) {
    level = MAX_LEVEL;
    remaining = Math.min(remaining, xpForLevel(MAX_LEVEL) - 1);
    return { level, xp: remaining, progressPercent: 100, totalXp };
  }
  const needed = xpForLevel(level);
  const progressPercent = Math.max(0, Math.min(100, Math.round(remaining / needed * 100)));
  return { level, xp: remaining, progressPercent, totalXp };
}
function applyXP(progression, xp) {
  const source = progression ?? {};
  const previousLevel = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(source.level, 1))));
  const storedTotal = finite(source.totalXp, NaN);
  const baseTotal = Number.isFinite(storedTotal) && storedTotal >= 0 ? Math.round(storedTotal) : totalXpForLevel(previousLevel) + Math.max(0, Math.round(finite(source.xp, 0)));
  const gained = Math.max(0, Math.round(finite(xp, 0)));
  const next = levelFromTotal(baseTotal + gained);
  return { progression: next, levelsGained: Math.max(0, next.level - previousLevel) };
}
function calcQuestionXP({
  rvDifficulty = null,
  maximumMark = null,
  selfRating = null,
  understood = null,
  firstTry = null,
  questionStreak = 0,
  dayStreak = 0
} = {}) {
  const rv = finite(rvDifficulty, NaN);
  const self = finite(selfRating, NaN);
  let difficultyPoints;
  let source;
  if (Number.isFinite(rv) && rv > 0) {
    difficultyPoints = Math.min(100, Math.max(0, rv));
    source = "rv";
  } else if (Number.isFinite(self) && self > 0) {
    difficultyPoints = Math.min(100, Math.max(0, self * 20));
    source = "self";
  } else {
    difficultyPoints = 20;
    source = "default";
  }
  const mark = finite(maximumMark, NaN);
  const markFactor = Number.isFinite(mark) && mark > 0 ? Math.min(1.5, Math.max(0.75, 0.75 + mark / 16)) : 1;
  const base = Math.max(1, Math.round(difficultyPoints * markFactor));
  const firstTryMult = firstTry === true ? 1.5 : 1;
  const understoodMult = understood === false ? 0.5 : 1;
  const qStreak = Math.max(0, Math.floor(finite(questionStreak, 0)));
  const dStreak = Math.max(0, Math.floor(finite(dayStreak, 0)));
  const questionStreakMult = 1 + qStreak * 0.1;
  const dayStreakMult = 1 + dStreak * 0.1;
  const rawMultiplier = firstTryMult * understoodMult * questionStreakMult * dayStreakMult;
  const multiplier = Math.min(MAX_XP_MULTIPLIER, rawMultiplier);
  const total = Math.max(1, Math.round(base * multiplier));
  return {
    base,
    difficultyPoints,
    difficultySource: source,
    markFactor,
    firstTryMult,
    understoodMult,
    questionStreakMult,
    dayStreakMult,
    multiplier,
    rawMultiplier,
    capped: rawMultiplier > MAX_XP_MULTIPLIER,
    questionStreak: qStreak,
    dayStreak: dStreak,
    total
  };
}

// src/core/dates.js
var DAY_MS = 864e5;
var DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
function pad(value) {
  return String(value).padStart(2, "0");
}
function localDayKey(date = /* @__PURE__ */ new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return null;
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}
function parseDayKey(key) {
  const match = DAY_KEY_PATTERN.exec(String(key ?? ""));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}
function isDayKey(key) {
  return parseDayKey(key) !== null;
}
function dayDiff(aKey, bKey) {
  const a = parseDayKey(aKey);
  const b = parseDayKey(bKey);
  if (!a || !b) return null;
  const aMs = Date.UTC(a.year, a.month - 1, a.day);
  const bMs = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bMs - aMs) / DAY_MS);
}

// src/core/schema.js
var DIFFICULTY_LEVELS = /* @__PURE__ */ new Set(["easy", "medium", "hard"]);
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function num(value, fallback = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed < 0 ? fallback : parsed;
}
function int(value, fallback = 0) {
  return Math.floor(num(value, fallback));
}
function numOrNull(value) {
  if (value === null || value === void 0 || value === "" || typeof value === "boolean") return null;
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
function toDayKey(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  if (isDayKey(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return localDayKey(parsed);
}
function defaultState() {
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
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const entry of list) {
    if (!isPlainObject(entry)) continue;
    const id = strOrNull(entry.id);
    if (!id || seen.has(id)) continue;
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
    difficultyLevel: difficultyLevel && DIFFICULTY_LEVELS.has(difficultyLevel.toLowerCase()) ? difficultyLevel.toLowerCase() : null,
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
    totalSource: entry.totalSource === "page" || entry.totalSource === "rv-progress" ? entry.totalSource : null,
    xp: int(entry.xp, 0),
    lastPracticedAt: isoOrNull(entry.lastPracticedAt)
  };
}
var REVISIT_ID_CAP = 2e3;
function normalizeRvSync(raw) {
  const entry = isPlainObject(raw) ? raw : {};
  const ids = [];
  const seen = /* @__PURE__ */ new Set();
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
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var QUESTION_REF_PATTERN = /^[A-Za-z]{1,6}\d{1,6}$/;
function migrateQuestionKey(key) {
  if (UUID_PATTERN.test(key)) return { key: `rv:${key}`, ref: null, pageKey: null };
  if (QUESTION_REF_PATTERN.test(key)) return { key: `ref:${key}`, ref: key, pageKey: null };
  if (key.includes("#")) return { key, ref: null, pageKey: key.slice(0, key.indexOf("#")) };
  const separator = key.lastIndexOf(":");
  const pageKey = separator > 0 ? key.slice(0, separator) : null;
  return { key, ref: null, pageKey };
}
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
function normalizeState(raw) {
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
  const timeSpentMs = Number.isFinite(storedMs) && storedMs >= 0 ? storedMs : Number.isFinite(storedSeconds) && storedSeconds >= 0 ? storedSeconds * 1e3 : 0;
  state.timeSpentMs = Math.round(timeSpentMs);
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1e3);
  state.lastSeenAt = isoOrNull(source.lastSeenAt);
  const derivedMilestones = Math.floor(state.timeSpentSeconds / FOCUS_MILESTONE_SECONDS);
  const storedMilestones = legacy ? Math.max(int(source.focusMilestones, 0), countV1FocusMilestones(source.achievements)) : int(source.focusMilestones, 0);
  state.focusMilestones = Math.max(storedMilestones, derivedMilestones);
  state.achievements = normalizeAchievements(source.achievements);
  const level = Math.max(1, int(progressionSource.level, 1));
  const levelXp = int(progressionSource.xp, 0);
  const storedTotal = Number(progressionSource.totalXp);
  const totalXp = Number.isFinite(storedTotal) && storedTotal >= 0 ? Math.round(storedTotal) : totalXpForLevel(level) + Math.min(levelXp, xpForLevel(level));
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

// src/core/achievements.js
function questionAchievement(threshold, title, description) {
  return {
    id: `questions-${threshold}`,
    type: "questions",
    group: "questions",
    threshold,
    title,
    description,
    test: (stats) => stats.questions >= threshold
  };
}
function streakAchievement(threshold, title) {
  return {
    id: `streak-${threshold}`,
    type: "streak",
    group: "streak",
    threshold,
    title,
    description: `Practise on ${threshold} days in a row.`,
    test: (stats) => stats.dayStreak >= threshold
  };
}
function questionStreakAchievement(threshold, title) {
  return {
    id: `qstreak-${threshold}`,
    type: "qstreak",
    group: "qstreak",
    threshold,
    title,
    description: `Answer ${threshold} questions in a row on the first try.`,
    test: (stats) => stats.questionStreakBest >= threshold
  };
}
function hardAchievement(threshold, title) {
  return {
    id: `hard-${threshold}`,
    type: "hard",
    group: "hard",
    threshold,
    title,
    description: `Complete ${threshold} hard-difficulty questions.`,
    test: (stats) => stats.hardCompleted >= threshold
  };
}
function noCalcAchievement(threshold, title) {
  return {
    id: `nocalc-${threshold}`,
    type: "nocalc",
    group: "nocalc",
    threshold,
    title,
    description: `Complete ${threshold} no-calculator questions.`,
    test: (stats) => stats.noCalcCompleted >= threshold
  };
}
function levelAchievement(threshold, title) {
  return {
    id: `level-${threshold}`,
    type: "level",
    group: "level",
    threshold,
    title,
    description: `Reach level ${threshold}.`,
    test: (stats) => stats.level >= threshold
  };
}
var ACHIEVEMENTS = [
  questionAchievement(1, "First blood", "Complete your first Revision Village question."),
  questionAchievement(10, "Warming up", "Complete 10 questions."),
  questionAchievement(50, "Half century", "Complete 50 questions."),
  questionAchievement(100, "Century", "Complete 100 questions."),
  questionAchievement(250, "Grinder", "Complete 250 questions."),
  questionAchievement(500, "Machine", "Complete 500 questions."),
  questionAchievement(1e3, "Legend", "Complete 1000 questions."),
  streakAchievement(3, "Three in a row"),
  streakAchievement(7, "Week warrior"),
  streakAchievement(14, "Fortnight focus"),
  streakAchievement(30, "Monthly master"),
  streakAchievement(100, "Centurion"),
  questionStreakAchievement(5, "Flawless five"),
  questionStreakAchievement(10, "Perfect ten"),
  questionStreakAchievement(25, "Untouchable"),
  hardAchievement(10, "Hard mode"),
  hardAchievement(50, "Hard labour"),
  noCalcAchievement(25, "Mental math"),
  noCalcAchievement(100, "Calculator optional"),
  levelAchievement(5, "Rising star"),
  levelAchievement(10, "Silver standard"),
  levelAchievement(20, "Gold standard"),
  levelAchievement(30, "Platinum plated"),
  levelAchievement(40, "Diamond mind"),
  levelAchievement(50, "Grandmaster"),
  {
    id: "skill-complete",
    type: "skill",
    group: "skill",
    threshold: null,
    title: "Subtopic cleared",
    description: "Complete every question in a subtopic.",
    test: (stats) => stats.skillCompleted
  },
  {
    id: "goal-1",
    type: "goal",
    group: "goal",
    threshold: 1,
    title: "Goal met",
    description: "Hit your daily question goal for the first time.",
    test: (stats) => stats.goalDays >= 1
  },
  {
    id: "goal-7",
    type: "goal",
    group: "goal",
    threshold: 7,
    title: "Seven-day goal streak",
    description: "Hit your daily question goal 7 days in a row.",
    test: (stats) => stats.goalStreak >= 7
  }
];
var BY_ID = new Map(ACHIEVEMENTS.map((entry) => [entry.id, entry]));
function longestGoalStreak(daily, dailyGoal) {
  const days = Object.keys(daily).filter((key) => (daily[key]?.questions ?? 0) >= dailyGoal).sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const key of days) {
    run = previous !== null && dayDiff(previous, key) === 1 ? run + 1 : 1;
    previous = key;
    if (run > best) best = run;
  }
  return best;
}
function computeStats(state) {
  const questions = state.questions ?? {};
  let hardCompleted = 0;
  let noCalcCompleted = 0;
  let total = 0;
  for (const record of Object.values(questions)) {
    total += 1;
    if (record?.difficultyLevel === "hard") hardCompleted += 1;
    if (record?.calculatorAllowed === false) noCalcCompleted += 1;
  }
  let skillCompleted = false;
  for (const skill of Object.values(state.skills ?? {})) {
    const skillTotal = Number(skill?.total);
    if (Number.isFinite(skillTotal) && skillTotal > 0 && (skill?.completed ?? 0) >= skillTotal) {
      skillCompleted = true;
      break;
    }
  }
  const dailyGoal = Math.max(1, Number(state.settings?.dailyGoal) || 1);
  const daily = state.daily ?? {};
  let goalDays = 0;
  for (const entry of Object.values(daily)) {
    if ((entry?.questions ?? 0) >= dailyGoal) goalDays += 1;
  }
  return {
    questions: total,
    hardCompleted,
    noCalcCompleted,
    skillCompleted,
    dayStreak: state.streak?.currentStreak ?? 0,
    questionStreakBest: state.questionStreak?.best ?? 0,
    level: state.progression?.level ?? 1,
    goalDays,
    goalStreak: longestGoalStreak(daily, dailyGoal)
  };
}
function evaluateAchievements(nextState, now = Date.now()) {
  const state = nextState ?? {};
  const unlockedIds = new Set((state.achievements ?? []).map((entry) => entry?.id));
  const stats = computeStats(state);
  const unlockedAt = new Date(Number(now) || Date.now()).toISOString();
  const unlocked = [];
  for (const entry of ACHIEVEMENTS) {
    if (unlockedIds.has(entry.id)) continue;
    let passed = false;
    try {
      passed = entry.test(stats, state) === true;
    } catch {
      passed = false;
    }
    if (!passed) continue;
    unlocked.push({
      id: entry.id,
      type: entry.type,
      title: entry.title,
      description: entry.description,
      unlockedAt
    });
  }
  return unlocked;
}

// src/core/reducers.js
var DIFFICULTY_LEVELS2 = /* @__PURE__ */ new Set(["easy", "medium", "hard"]);
function finite2(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function text(value, maxLength = 0) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return maxLength > 0 ? trimmed.slice(0, maxLength) : trimmed;
}
function boolOrNull2(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}
function dailyEntry(state, dayKey) {
  if (!state.daily[dayKey]) state.daily[dayKey] = { questions: 0, xp: 0, timeMs: 0 };
  return state.daily[dayKey];
}
function pruneDaily(state) {
  const ordered = Object.keys(state.daily).sort();
  if (ordered.length <= DAILY_RETENTION_DAYS) return;
  for (const key of ordered.slice(0, ordered.length - DAILY_RETENTION_DAYS)) {
    delete state.daily[key];
  }
}
function addTime(state, effects, pageKey, elapsedMs, todayKey) {
  if (elapsedMs <= 0) return;
  state.timeSpentMs += elapsedMs;
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1e3);
  const key = text(pageKey);
  if (key) state.pageTime[key] = Math.round((state.pageTime[key] ?? 0) + elapsedMs);
  dailyEntry(state, todayKey).timeMs += elapsedMs;
  const reached = Math.floor(state.timeSpentSeconds / FOCUS_MILESTONE_SECONDS);
  if (reached > state.focusMilestones) {
    const gained = reached - state.focusMilestones;
    state.focusMilestones = reached;
    effects.focusMilestone = {
      minutes: reached * FOCUS_MILESTONE_SECONDS / 60,
      milestones: reached,
      gained
    };
  }
}
function skillEntry(state, skillKey) {
  if (!state.skills[skillKey]) {
    state.skills[skillKey] = {
      subjectSlug: null,
      subjectName: null,
      topicName: null,
      subtopicName: null,
      completed: 0,
      total: null,
      totalSource: null,
      xp: 0,
      lastPracticedAt: null
    };
  }
  return state.skills[skillKey];
}
function breakQuestionStreak(state, effects, nowIso) {
  const current = state.questionStreak.current;
  if (current > 0 && state.inventory.questionStreakShields > 0) {
    state.inventory.questionStreakShields -= 1;
    state.questionStreak.protectedAt = nowIso;
    effects.shieldUsed = true;
    return;
  }
  if (current > 0) {
    state.questionStreak.current = 0;
    effects.questionStreakLost = true;
  }
}
function touchDailyStreak(state, effects, todayKey) {
  const streak = state.streak;
  if (streak.lastStreakDate === todayKey) return;
  const diff = streak.lastStreakDate ? dayDiff(streak.lastStreakDate, todayKey) : null;
  if (diff === 1) {
    streak.currentStreak += 1;
  } else {
    streak.currentStreak = 1;
  }
  streak.lastStreakDate = todayKey;
  if (streak.currentStreak > streak.longestStreak) streak.longestStreak = streak.currentStreak;
  effects.dayStreak = streak.currentStreak;
}
function normalizeMeta(meta) {
  const source = meta && typeof meta === "object" ? meta : {};
  const level = text(source.difficultyLevel);
  const difficultyValue = Number(source.difficultyValue);
  const maximumMark = Number(source.maximumMark);
  return {
    ref: text(source.ref),
    subjectSlug: text(source.subjectSlug),
    subtopicId: text(source.subtopicId),
    skillKey: text(source.skillKey),
    difficultyLevel: level && DIFFICULTY_LEVELS2.has(level.toLowerCase()) ? level.toLowerCase() : null,
    difficultyValue: Number.isFinite(difficultyValue) ? difficultyValue : null,
    maximumMark: Number.isFinite(maximumMark) ? maximumMark : null,
    calculatorAllowed: boolOrNull2(source.calculatorAllowed)
  };
}
function plainOrNull(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}
function isoOrNull2(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const fromMs = new Date(value);
    return Number.isNaN(fromMs.getTime()) ? null : fromMs.toISOString();
  }
  const raw = text(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
function laterIso(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  return a > b ? a : b;
}
function deriveSkillTotal(count, percentage) {
  if (percentage === null || !(percentage > 0)) return null;
  const estimate = percentage > 1 ? count * 100 / percentage : count / percentage;
  const derived = Math.round(estimate);
  if (!Number.isFinite(derived) || derived <= 0) return null;
  return Math.max(derived, count);
}
function applyRvSync(state, effects, payload, nowIso) {
  const subjects = plainOrNull(payload.subjects) ?? {};
  const subtopics = plainOrNull(payload.subtopics) ?? {};
  const rows = Array.isArray(payload.completed) ? payload.completed : [];
  const seenQuestionIds = /* @__PURE__ */ new Set();
  const groups = /* @__PURE__ */ new Map();
  let imported = 0;
  let totalCompleted = 0;
  for (const row of rows) {
    const entry = plainOrNull(row);
    if (!entry) continue;
    const questionId = text(entry.questionId);
    if (!questionId || seenQuestionIds.has(questionId)) continue;
    seenQuestionIds.add(questionId);
    totalCompleted += 1;
    const subtopicId = text(entry.subtopicId);
    const subtopic = subtopicId ? plainOrNull(subtopics[subtopicId]) : null;
    const subjectId = (subtopic ? text(subtopic.subjectId) : null) ?? text(entry.subjectId);
    const subject = subjectId ? plainOrNull(subjects[subjectId]) : null;
    const groupSlug = subject ? text(subject.groupSlug) : null;
    const subjectSlug = subject ? text(subject.slug) : null;
    const subtopicSlug = subtopic ? text(subtopic.slug) : null;
    const topicSlug = subtopic ? text(subtopic.topicSlug) : null;
    const fullSubjectSlug = groupSlug && subjectSlug ? `${groupSlug}/${subjectSlug}` : null;
    const skillKey = fullSubjectSlug && subtopicSlug ? `${fullSubjectSlug}/${subtopicSlug}` : null;
    const pageKey = skillKey ? `/${[groupSlug, subjectSlug, "questionbank", topicSlug, subtopicSlug].filter(Boolean).join("/")}` : null;
    const completedAt = isoOrNull2(entry.completedAt);
    if (skillKey) {
      let group = groups.get(skillKey);
      if (!group) {
        const percentage = subtopic ? Number(subtopic.progressPercentage) : NaN;
        group = {
          count: 0,
          newest: null,
          subjectSlug: fullSubjectSlug,
          subjectName: subject ? text(subject.shortName) ?? text(subject.name) : null,
          topicName: subtopic ? text(subtopic.topicName) : null,
          subtopicName: subtopic ? text(subtopic.name) : null,
          progressPercentage: Number.isFinite(percentage) ? percentage : null
        };
        groups.set(skillKey, group);
      }
      group.count += 1;
      group.newest = laterIso(group.newest, completedAt);
    }
    const questionKey = `rv:${questionId}`;
    if (state.questions[questionKey]) continue;
    state.questions[questionKey] = {
      ref: null,
      pageKey,
      subjectSlug: fullSubjectSlug,
      subtopicId,
      skillKey,
      difficultyLevel: null,
      difficultyValue: null,
      maximumMark: null,
      calculatorAllowed: null,
      completedAt,
      rated: true,
      imported: true,
      understood: null,
      firstTry: null,
      xp: 0
    };
    imported += 1;
  }
  for (const [skillKey, group] of groups) {
    const skill = skillEntry(state, skillKey);
    skill.subjectSlug = group.subjectSlug ?? skill.subjectSlug;
    skill.subjectName = group.subjectName ?? skill.subjectName;
    skill.topicName = group.topicName ?? skill.topicName;
    skill.subtopicName = group.subtopicName ?? skill.subtopicName;
    skill.completed = Math.max(skill.completed, group.count);
    if (skill.totalSource !== "page") {
      const derived = deriveSkillTotal(group.count, group.progressPercentage);
      skill.total = derived;
      skill.totalSource = derived === null ? null : "rv-progress";
    }
    skill.lastPracticedAt = laterIso(skill.lastPracticedAt, group.newest);
  }
  const revisitIds = [];
  const seenRevisit = /* @__PURE__ */ new Set();
  const revisitRaw = Array.isArray(payload.revisitQuestionIds) ? payload.revisitQuestionIds : [];
  for (const value of revisitRaw) {
    const id = text(value);
    if (!id || seenRevisit.has(id)) continue;
    seenRevisit.add(id);
    if (revisitIds.length < REVISIT_ID_CAP) revisitIds.push(id);
  }
  const quizCompleted = Math.max(0, Math.floor(finite2(payload.quizCompleted, 0)));
  const revisitCount = seenRevisit.size;
  state.rvSync = {
    syncedAt: isoOrNull2(payload.syncedAt) ?? nowIso,
    questionbankCompleted: totalCompleted,
    quizCompleted,
    revisitCount,
    revisitQuestionIds: revisitIds
  };
  effects.sync = { imported, totalCompleted, quizCompleted, revisitCount };
}
function reduce(rawState, event, now = Date.now()) {
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const nowDate = new Date(nowMs);
  const nowIso = nowDate.toISOString();
  const todayKey = localDayKey(nowDate);
  const source = event && typeof event === "object" ? event : {};
  const type = typeof source.type === "string" ? source.type : "";
  const payload = source.payload && typeof source.payload === "object" ? source.payload : source;
  let state = normalizeState(rawState);
  const effects = { xp: 0 };
  let xpGain = 0;
  switch (type) {
    case "visit": {
      effects.previousSeenAt = state.lastSeenAt;
      state.visitedPages += 1;
      state.lastSeenAt = nowIso;
      break;
    }
    case "time": {
      const elapsed = Math.round(clamp(finite2(payload.elapsedMs, 0), 0, MAX_TIME_DELTA_MS));
      addTime(state, effects, payload.pageKey, elapsed, todayKey);
      effects.elapsedMs = elapsed;
      break;
    }
    case "addManualTime": {
      const minutes = Math.round(clamp(finite2(payload.minutes, 0), 1, 600));
      const elapsed = minutes * 6e4;
      addTime(state, effects, MANUAL_TIME_PAGE_KEY, elapsed, todayKey);
      effects.elapsedMs = elapsed;
      effects.minutes = minutes;
      break;
    }
    case "pageProgress": {
      const pageKey = text(payload.pageKey);
      if (!pageKey) throw new Error("pageProgress requires pageKey");
      const completed = Math.max(0, Math.floor(finite2(payload.completed, 0)));
      const total = Math.max(0, Math.floor(finite2(payload.total, 0)));
      const existing = state.pageQuestionProgress[pageKey];
      if (!existing || existing.completed !== completed || existing.total !== total) {
        state.pageQuestionProgress[pageKey] = { completed, total, updatedAt: nowIso };
        effects.changed = true;
      } else {
        effects.changed = false;
      }
      const skill = payload.skill && typeof payload.skill === "object" ? payload.skill : null;
      const skillKey = skill ? text(skill.key) : null;
      if (skillKey) {
        const entry = skillEntry(state, skillKey);
        entry.subjectSlug = text(skill.subjectSlug) ?? entry.subjectSlug;
        entry.subjectName = text(skill.subjectName) ?? entry.subjectName;
        entry.topicName = text(skill.topicName) ?? entry.topicName;
        entry.subtopicName = text(skill.subtopicName) ?? entry.subtopicName;
        const skillTotal = Number(skill.total);
        if (Number.isFinite(skillTotal) && skillTotal > 0) {
          entry.total = skillTotal;
          entry.totalSource = "page";
        }
        if (completed > entry.completed) entry.completed = completed;
      }
      break;
    }
    case "questionCompleted": {
      const questionKey = text(payload.questionKey);
      if (!questionKey) throw new Error("questionCompleted requires questionKey");
      const pageKey = text(payload.pageKey);
      const meta = normalizeMeta(payload.meta);
      const knownByRef = meta.ref ? Object.values(state.questions).some((record) => record.ref === meta.ref) : false;
      if (state.questions[questionKey] || knownByRef) {
        effects.duplicate = true;
        break;
      }
      const award = calcQuestionXP({
        rvDifficulty: meta.difficultyValue,
        maximumMark: meta.maximumMark,
        selfRating: null,
        understood: null,
        firstTry: null,
        questionStreak: 0,
        dayStreak: 0
      });
      state.questions[questionKey] = {
        ref: meta.ref,
        pageKey,
        subjectSlug: meta.subjectSlug,
        subtopicId: meta.subtopicId,
        skillKey: meta.skillKey,
        difficultyLevel: meta.difficultyLevel,
        difficultyValue: meta.difficultyValue,
        maximumMark: meta.maximumMark,
        calculatorAllowed: meta.calculatorAllowed,
        completedAt: nowIso,
        rated: false,
        imported: false,
        understood: null,
        firstTry: null,
        xp: award.total
      };
      touchDailyStreak(state, effects, todayKey);
      const day = dailyEntry(state, todayKey);
      day.questions += 1;
      day.xp += award.total;
      if (meta.skillKey) {
        const entry = skillEntry(state, meta.skillKey);
        entry.completed += 1;
        entry.xp += award.total;
        entry.lastPracticedAt = nowIso;
        if (!entry.subjectSlug && meta.subjectSlug) entry.subjectSlug = meta.subjectSlug;
      }
      xpGain = award.total;
      effects.awaitRating = true;
      effects.questionKey = questionKey;
      break;
    }
    case "rateQuestion": {
      const questionKey = text(payload.questionKey);
      if (!questionKey) throw new Error("rateQuestion requires questionKey");
      const record = state.questions[questionKey];
      if (!record) throw new Error("Unknown question");
      const understood = payload.understood === true;
      const firstTry = payload.firstTry === true;
      const selfRatingRaw = Number(payload.selfRating);
      const selfRating = Number.isFinite(selfRatingRaw) ? clamp(selfRatingRaw, 0, 5) : null;
      if (record.rated) {
        record.understood = understood;
        record.firstTry = firstTry;
        effects.alreadyRated = true;
        effects.questionKey = questionKey;
        break;
      }
      const full = calcQuestionXP({
        rvDifficulty: record.difficultyValue,
        maximumMark: record.maximumMark,
        selfRating,
        understood,
        firstTry,
        questionStreak: state.questionStreak.current,
        dayStreak: state.streak.currentStreak
      });
      const bonus = Math.max(0, full.total - record.xp);
      record.rated = true;
      record.understood = understood;
      record.firstTry = firstTry;
      record.xp += bonus;
      if (bonus > 0) {
        dailyEntry(state, todayKey).xp += bonus;
        if (record.skillKey) skillEntry(state, record.skillKey).xp += bonus;
      }
      if (firstTry) {
        state.questionStreak.current += 1;
        if (state.questionStreak.current > state.questionStreak.best) {
          state.questionStreak.best = state.questionStreak.current;
        }
      } else {
        breakQuestionStreak(state, effects, nowIso);
      }
      xpGain = bonus;
      effects.questionKey = questionKey;
      break;
    }
    case "rvSync": {
      applyRvSync(state, effects, payload, nowIso);
      break;
    }
    case "endSession": {
      const sessionId = text(payload.sessionId);
      if (!sessionId) throw new Error("endSession requires sessionId");
      if (state.lastEndedSessionId === sessionId) {
        effects.duplicate = true;
        break;
      }
      state.lastEndedSessionId = sessionId;
      breakQuestionStreak(state, effects, nowIso);
      break;
    }
    case "purchase": {
      const code = text(payload.code);
      if (code !== "QSS") throw new Error("Unknown item");
      if (state.economy.braincells < QSS_COST) throw new Error("insufficient");
      state.economy.braincells -= QSS_COST;
      state.inventory.questionStreakShields += 1;
      effects.purchased = { code, cost: QSS_COST };
      break;
    }
    case "setProfile": {
      if ("name" in payload) state.profile.name = text(payload.name, PROFILE_NAME_MAX_LENGTH);
      if ("titleOverride" in payload) {
        state.profile.titleOverride = text(payload.titleOverride, PROFILE_NAME_MAX_LENGTH);
      }
      break;
    }
    case "setSettings": {
      if ("dailyGoal" in payload) {
        const goal = finite2(payload.dailyGoal, NaN);
        if (!Number.isFinite(goal)) throw new Error("Invalid dailyGoal");
        state.settings.dailyGoal = Math.round(clamp(goal, 1, 100));
      }
      break;
    }
    case "clearLevelUpPending": {
      state.levelUpPending = false;
      break;
    }
    case "reset": {
      const fresh = defaultState();
      fresh.profile = { ...state.profile };
      fresh.settings = { ...state.settings };
      state = fresh;
      effects.reset = true;
      break;
    }
    default:
      throw new Error("Unknown event");
  }
  if (xpGain > 0) {
    const { progression, levelsGained } = applyXP(state.progression, xpGain);
    state.progression = progression;
    if (levelsGained > 0) {
      const from = progression.level - levelsGained;
      state.economy.braincells += levelsGained;
      state.economy.lifetimeBraincells += levelsGained;
      state.levelUpPending = true;
      state.lastLevelUp = { from, to: progression.level, at: nowIso };
      effects.levelUp = {
        from,
        to: progression.level,
        levelsGained,
        // Overlay when any multiple of 5 was crossed anywhere in (from, to].
        overlay: Math.floor(progression.level / 5) > Math.floor(from / 5)
      };
    }
  }
  effects.xp = xpGain;
  const unlocked = evaluateAchievements(state, nowMs);
  if (unlocked.length > 0) state.achievements = state.achievements.concat(unlocked);
  effects.achievements = unlocked;
  pruneDaily(state);
  return { state, effects };
}

// src/background/index.js
var queue = Promise.resolve();
function enqueue(work) {
  const run = queue.then(work, work);
  queue = run.then(() => void 0, () => void 0);
  return run;
}
async function readState() {
  const stored = await chrome.storage.local.get(RV_STORAGE_KEY);
  return stored?.[RV_STORAGE_KEY] ?? null;
}
async function applyEvent(event) {
  const raw = await readState();
  const { state, effects } = reduce(raw, event, Date.now());
  await chrome.storage.local.set({ [RV_STORAGE_KEY]: state });
  return { ok: true, state, effects };
}
function handleDispatch(event) {
  return enqueue(async () => {
    try {
      return await applyEvent(event);
    } catch (error) {
      return { ok: false, error: error?.message ? String(error.message) : "Dispatch failed" };
    }
  });
}
async function migrateStoredState() {
  const raw = await readState();
  const state = normalizeState(raw);
  await chrome.storage.local.set({ [RV_STORAGE_KEY]: state });
}
function openPanelOnActionClick() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => console.warn("RV Gamifier: setPanelBehavior failed", error));
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id !== chrome.runtime.id) return false;
  if (!message || message.type !== "rv:dispatch") return false;
  handleDispatch(message.event).then(sendResponse, (error) => {
    sendResponse({ ok: false, error: error?.message ? String(error.message) : "Dispatch failed" });
  });
  return true;
});
var SESSION_PORT_NAME = "rv:session";
var sessionPorts = /* @__PURE__ */ new WeakMap();
chrome.runtime.onConnect.addListener((port) => {
  if (port?.name !== SESSION_PORT_NAME) return;
  if (port.sender?.id !== chrome.runtime.id) {
    port.disconnect();
    return;
  }
  sessionPorts.set(port, { sessionId: null, detached: false });
  port.onMessage.addListener((message) => {
    const entry = sessionPorts.get(port);
    if (!entry || !message || typeof message !== "object") return;
    if (message.type === "start") {
      const sessionId = typeof message.sessionId === "string" ? message.sessionId.trim() : "";
      entry.sessionId = sessionId || null;
      entry.detached = false;
      return;
    }
    if (message.type === "detach") {
      entry.detached = true;
    }
  });
  port.onDisconnect.addListener(() => {
    const entry = sessionPorts.get(port);
    sessionPorts.delete(port);
    void chrome.runtime.lastError;
    if (!entry || entry.detached || !entry.sessionId) return;
    handleDispatch({ type: "endSession", sessionId: entry.sessionId }).then((result) => {
      if (!result?.ok) console.warn("RV Gamifier: endSession on disconnect failed", result?.error);
    }, (error) => {
      console.warn("RV Gamifier: endSession on disconnect failed", error);
    });
  });
});
chrome.runtime.onInstalled.addListener(() => {
  openPanelOnActionClick();
  enqueue(() => migrateStoredState()).catch((error) => {
    console.warn("RV Gamifier: state migration failed", error);
  });
});
chrome.runtime.onStartup?.addListener(() => {
  openPanelOnActionClick();
});
openPanelOnActionClick();
