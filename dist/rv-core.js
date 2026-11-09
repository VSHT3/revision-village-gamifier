(() => {
  // src/core/constants.js
  var RV_STORAGE_KEY = "rv_gamifier_state";
  var RV_DISABLED_KEY = "rv_gamifier_disabled";
  var STATE_VERSION = 2;
  var MAX_LEVEL = 50;
  var FOCUS_MILESTONE_SECONDS = 300;
  var MAX_TIME_DELTA_MS = 6e4;
  var IDLE_TIMEOUT_MS = 3e5;
  var QSS_COST = 2;
  var DEFAULT_DAILY_GOAL = 5;
  var DAILY_RETENTION_DAYS = 60;
  var PROFILE_NAME_MAX_LENGTH = 40;
  var MAX_XP_MULTIPLIER = 3;

  // src/core/xp.js
  var RANKS = [
    { id: "bronze", name: "Bronze", minLevel: 1 },
    { id: "silver", name: "Silver", minLevel: 10 },
    { id: "gold", name: "Gold", minLevel: 20 },
    { id: "platinum", name: "Platinum", minLevel: 30 },
    { id: "diamond", name: "Diamond", minLevel: 40 },
    { id: "grandmaster", name: "Grandmaster", minLevel: 50 }
  ];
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
  function rankForLevel(level) {
    const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
    let index = 0;
    for (let i = 0; i < RANKS.length; i += 1) {
      if (safe >= RANKS[i].minLevel) index = i;
    }
    const rank = RANKS[index];
    const next = RANKS[index + 1] ?? null;
    return {
      id: rank.id,
      name: rank.name,
      minLevel: rank.minLevel,
      nextName: next ? next.name : null,
      nextMinLevel: next ? next.minLevel : null
    };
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
  function achievementById(id) {
    return BY_ID.get(id) ?? null;
  }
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

  // src/pages/state-global.js
  window.RVCore = {
    RV_STORAGE_KEY,
    RV_DISABLED_KEY,
    STATE_VERSION,
    MAX_LEVEL,
    FOCUS_MILESTONE_SECONDS,
    MAX_TIME_DELTA_MS,
    IDLE_TIMEOUT_MS,
    QSS_COST,
    DEFAULT_DAILY_GOAL,
    DAILY_RETENTION_DAYS,
    PROFILE_NAME_MAX_LENGTH,
    MAX_XP_MULTIPLIER,
    RANKS,
    ACHIEVEMENTS,
    achievementById,
    computeStats,
    evaluateAchievements,
    defaultState,
    normalizeState,
    rankForLevel,
    xpForLevel,
    totalXpForLevel,
    levelFromTotal,
    applyXP,
    calcQuestionXP,
    localDayKey,
    dayDiff
  };
})();
