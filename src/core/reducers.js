import {
  DAILY_RETENTION_DAYS,
  FOCUS_MILESTONE_SECONDS,
  MANUAL_TIME_PAGE_KEY,
  MAX_TIME_DELTA_MS,
  PROFILE_NAME_MAX_LENGTH,
  QSS_COST
} from "./constants.js";
import { defaultState, normalizeState } from "./schema.js";
import { applyXP, calcQuestionXP } from "./xp.js";
import { dayDiff, localDayKey } from "./dates.js";
import { evaluateAchievements } from "./achievements.js";

const DIFFICULTY_LEVELS = new Set(["easy", "medium", "hard"]);

function finite(value, fallback = 0) {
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

function boolOrNull(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

function dailyEntry(state, dayKey) {
  if (!state.daily[dayKey]) state.daily[dayKey] = { questions: 0, xp: 0, timeMs: 0 };
  return state.daily[dayKey];
}

/** Keeps only the most recent DAILY_RETENTION_DAYS day buckets. */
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
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1000);
  const key = text(pageKey);
  if (key) state.pageTime[key] = Math.round((state.pageTime[key] ?? 0) + elapsedMs);
  dailyEntry(state, todayKey).timeMs += elapsedMs;

  const reached = Math.floor(state.timeSpentSeconds / FOCUS_MILESTONE_SECONDS);
  if (reached > state.focusMilestones) {
    const gained = reached - state.focusMilestones;
    state.focusMilestones = reached;
    // One toast no matter how many milestones a single (or catch-up) delta crossed.
    effects.focusMilestone = {
      minutes: (reached * FOCUS_MILESTONE_SECONDS) / 60,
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
      xp: 0,
      lastPracticedAt: null
    };
  }
  return state.skills[skillKey];
}

/** Shield-or-lose, shared by rateQuestion (not first try) and endSession. */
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
    difficultyLevel: level && DIFFICULTY_LEVELS.has(level.toLowerCase()) ? level.toLowerCase() : null,
    difficultyValue: Number.isFinite(difficultyValue) ? difficultyValue : null,
    maximumMark: Number.isFinite(maximumMark) ? maximumMark : null,
    calculatorAllowed: boolOrNull(source.calculatorAllowed)
  };
}

/**
 * Pure state transition. Never mutates `rawState`.
 * Returns { state, effects }; throws Error("Unknown event") for unknown types and
 * Error(<reason>) for refused events (the background turns that into { ok:false, error }).
 */
export function reduce(rawState, event, now = Date.now()) {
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
      const elapsed = Math.round(clamp(finite(payload.elapsedMs, 0), 0, MAX_TIME_DELTA_MS));
      addTime(state, effects, payload.pageKey, elapsed, todayKey);
      effects.elapsedMs = elapsed;
      break;
    }

    case "addManualTime": {
      const minutes = Math.round(clamp(finite(payload.minutes, 0), 1, 600));
      const elapsed = minutes * 60000;
      addTime(state, effects, MANUAL_TIME_PAGE_KEY, elapsed, todayKey);
      effects.elapsedMs = elapsed;
      effects.minutes = minutes;
      break;
    }

    case "pageProgress": {
      const pageKey = text(payload.pageKey);
      if (!pageKey) throw new Error("pageProgress requires pageKey");
      const completed = Math.max(0, Math.floor(finite(payload.completed, 0)));
      const total = Math.max(0, Math.floor(finite(payload.total, 0)));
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
        if (Number.isFinite(skillTotal) && skillTotal > 0) entry.total = skillTotal;
      }
      break;
    }

    case "questionCompleted": {
      const questionKey = text(payload.questionKey);
      if (!questionKey) throw new Error("questionCompleted requires questionKey");
      const pageKey = text(payload.pageKey);
      const meta = normalizeMeta(payload.meta);
      // XP is awarded at most once per question, ever: un-tick/re-tick earns nothing.
      // The same question can arrive under a different key (a v1 ref-keyed record later
      // seen with its RV uuid), so an identical `ref` counts as the same question.
      const knownByRef = meta.ref
        ? Object.values(state.questions).some((record) => record.ref === meta.ref)
        : false;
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
        // Re-rating only corrects the stored answers; the bonus is paid once.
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
        const goal = finite(payload.dailyGoal, NaN);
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
