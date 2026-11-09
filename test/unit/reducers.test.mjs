import test from "node:test";
import assert from "node:assert/strict";
import {
  FOCUS_MILESTONE_SECONDS,
  MAX_TIME_DELTA_MS,
  QSS_COST,
  defaultState,
  localDayKey,
  normalizeState,
  reduce,
  totalXpForLevel
} from "../../src/core/index.js";
import { REVISIT_ID_CAP } from "../../src/core/schema.js";

const PAGE = "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs";
const AT = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0).getTime();

function questionEvent(questionKey, meta = {}) {
  return {
    type: "questionCompleted",
    questionKey,
    pageKey: PAGE,
    meta: {
      // Unique per key by default: an identical ref means the same question.
      ref: `AA${questionKey.replace(/\W/g, "")}`,
      subjectSlug: "analysis-and-approaches-hl",
      subtopicId: "6f5122fb",
      skillKey: "analysis-and-approaches-hl/6f5122fb",
      difficultyLevel: "easy",
      difficultyValue: 25,
      maximumMark: 4,
      calculatorAllowed: false,
      ...meta
    }
  };
}

test("unknown events throw", () => {
  assert.throws(() => reduce(null, { type: "nope" }), /Unknown event/);
  assert.throws(() => reduce(null, {}), /Unknown event/);
  assert.throws(() => reduce(null, null), /Unknown event/);
});

test("reduce never mutates the input state", () => {
  const raw = defaultState();
  const snapshot = JSON.parse(JSON.stringify(raw));
  reduce(raw, questionEvent("rv:1"), AT(2026, 11, 9));
  assert.deepEqual(raw, snapshot);
});

test("visit reports the previous lastSeenAt", () => {
  const first = reduce(null, { type: "visit", pageKey: PAGE }, AT(2026, 11, 8));
  assert.equal(first.effects.previousSeenAt, null);
  assert.equal(first.state.visitedPages, 1);

  const second = reduce(first.state, { type: "visit", pageKey: PAGE }, AT(2026, 11, 9));
  assert.equal(second.effects.previousSeenAt, first.state.lastSeenAt);
  assert.equal(second.state.visitedPages, 2);
});

test("time clamps the delta and emits at most one focus effect", () => {
  const now = AT(2026, 11, 9);
  const clamped = reduce(null, { type: "time", pageKey: PAGE, elapsedMs: 8 * 3600 * 1000 }, now);
  assert.equal(clamped.effects.elapsedMs, MAX_TIME_DELTA_MS);
  assert.equal(clamped.state.timeSpentMs, MAX_TIME_DELTA_MS);
  assert.equal(clamped.state.pageTime[PAGE], MAX_TIME_DELTA_MS);
  assert.equal(clamped.state.daily[localDayKey(new Date(now))].timeMs, MAX_TIME_DELTA_MS);
  assert.equal(clamped.state.focusMilestones, 0);
  assert.equal(clamped.effects.focusMilestone, undefined);

  const negative = reduce(null, { type: "time", pageKey: PAGE, elapsedMs: -5000 }, now);
  assert.equal(negative.state.timeSpentMs, 0);

  const nan = reduce(null, { type: "time", pageKey: PAGE, elapsedMs: "banana" }, now);
  assert.equal(nan.state.timeSpentMs, 0);

  // 30 minutes at once crosses 6 milestones but produces exactly one toast.
  const manual = reduce(null, { type: "addManualTime", minutes: 30 }, now);
  assert.equal(manual.state.focusMilestones, 6);
  assert.equal(manual.effects.focusMilestone.minutes, 30);
  assert.equal(manual.effects.focusMilestone.gained, 6);
  assert.equal(manual.state.pageTime["manual/testing-session"], 30 * 60000);
  assert.equal(manual.state.achievements.length, 0, "focus milestones are not achievements");

  const stepped = reduce(
    { timeSpentMs: FOCUS_MILESTONE_SECONDS * 1000 - 1000, version: 2 },
    { type: "time", pageKey: PAGE, elapsedMs: 2000 },
    now
  );
  assert.equal(stepped.state.focusMilestones, 1);
  assert.equal(stepped.effects.focusMilestone.milestones, 1);
});

test("addManualTime clamps the minutes to 1..600", () => {
  const now = AT(2026, 11, 9);
  assert.equal(reduce(null, { type: "addManualTime", minutes: 10000 }, now).effects.minutes, 600);
  assert.equal(reduce(null, { type: "addManualTime", minutes: 0 }, now).effects.minutes, 1);
});

test("pageProgress only rewrites when something changed and updates skill metadata", () => {
  const now = AT(2026, 11, 9);
  const first = reduce(null, {
    type: "pageProgress",
    pageKey: PAGE,
    completed: 3,
    total: 9,
    skill: {
      key: "analysis-and-approaches-hl/6f5122fb",
      subjectSlug: "analysis-and-approaches-hl",
      subjectName: "AA HL",
      topicName: "Number & Algebra",
      subtopicName: "Proofs",
      total: 59
    }
  }, now);
  assert.equal(first.effects.changed, true);
  assert.equal(first.state.pageQuestionProgress[PAGE].completed, 3);
  assert.equal(first.state.skills["analysis-and-approaches-hl/6f5122fb"].total, 59);
  assert.equal(first.state.skills["analysis-and-approaches-hl/6f5122fb"].subtopicName, "Proofs");

  const again = reduce(first.state, { type: "pageProgress", pageKey: PAGE, completed: 3, total: 9 }, now + 60000);
  assert.equal(again.effects.changed, false);
  assert.equal(again.state.pageQuestionProgress[PAGE].updatedAt, first.state.pageQuestionProgress[PAGE].updatedAt);

  assert.throws(() => reduce(null, { type: "pageProgress", completed: 1, total: 2 }, now), /pageKey/);
});

test("questionCompleted awards base XP once per question", () => {
  const now = AT(2026, 11, 9);
  const first = reduce(null, questionEvent("rv:1"), now);
  assert.equal(first.effects.xp, 25, "25 difficulty, 4 marks => base 25");
  assert.equal(first.effects.awaitRating, true);
  assert.equal(first.effects.duplicate, undefined);
  assert.equal(first.state.questions["rv:1"].xp, 25);
  assert.equal(first.state.questions["rv:1"].rated, false);
  assert.equal(first.state.questions["rv:1"].ref, "AArv1");
  assert.equal(first.state.daily[localDayKey(new Date(now))].questions, 1);
  assert.equal(first.state.daily[localDayKey(new Date(now))].xp, 25);
  assert.equal(first.state.skills["analysis-and-approaches-hl/6f5122fb"].completed, 1);

  // Un-tick + re-tick: same questionKey, no second award.
  const duplicate = reduce(first.state, questionEvent("rv:1"), now + 1000);
  assert.equal(duplicate.effects.duplicate, true);
  assert.equal(duplicate.effects.xp, 0);
  assert.equal(duplicate.state.progression.totalXp, first.state.progression.totalXp);
  assert.equal(duplicate.state.daily[localDayKey(new Date(now))].questions, 1);
  assert.equal(duplicate.state.skills["analysis-and-approaches-hl/6f5122fb"].completed, 1);

  assert.throws(() => reduce(null, { type: "questionCompleted" }, now), /questionKey/);
});

test("rateQuestion pays the bonus exactly once", () => {
  const now = AT(2026, 11, 9);
  const completed = reduce(null, questionEvent("rv:1", { difficultyValue: 50 }), now);
  assert.equal(completed.effects.xp, 50);

  // firstTry 1.5x, dayStreak 1 => 1.1x  =>  round(50 * 1.65) = 83, minus the 50 already paid.
  const rated = reduce(completed.state, {
    type: "rateQuestion",
    questionKey: "rv:1",
    understood: true,
    firstTry: true
  }, now + 5000);
  assert.equal(rated.effects.xp, 33);
  assert.equal(rated.state.questions["rv:1"].xp, 83);
  assert.equal(rated.state.questions["rv:1"].rated, true);
  assert.equal(rated.state.questionStreak.current, 1);
  assert.equal(rated.state.questionStreak.best, 1);
  assert.equal(rated.state.daily[localDayKey(new Date(now))].xp, 83);

  const reRated = reduce(rated.state, {
    type: "rateQuestion",
    questionKey: "rv:1",
    understood: false,
    firstTry: false
  }, now + 9000);
  assert.equal(reRated.effects.xp, 0);
  assert.equal(reRated.effects.alreadyRated, true);
  assert.equal(reRated.state.questions["rv:1"].xp, 83, "no extra XP for re-rating");
  assert.equal(reRated.state.questions["rv:1"].understood, false, "answers are corrected");
  assert.equal(reRated.state.questionStreak.current, 1, "re-rating never touches the streak");

  assert.throws(() => reduce(null, { type: "rateQuestion", questionKey: "rv:missing" }, now), /Unknown question/);
});

test("rateQuestion never pays a negative bonus", () => {
  const now = AT(2026, 11, 9);
  const completed = reduce(null, questionEvent("rv:1", { difficultyValue: 85, maximumMark: 8 }), now);
  const rated = reduce(completed.state, {
    type: "rateQuestion",
    questionKey: "rv:1",
    understood: false,
    firstTry: false
  }, now + 1000);
  assert.equal(rated.effects.xp, 0);
  assert.equal(rated.state.questions["rv:1"].xp, completed.state.questions["rv:1"].xp);
});

test("level ups grant braincells, set lastLevelUp and flag the overlay on multiples of 5", () => {
  const now = AT(2026, 11, 9);
  const base = normalizeState({
    version: 2,
    progression: { totalXp: totalXpForLevel(4) + 140 },
    streak: { currentStreak: 20, lastStreakDate: localDayKey(new Date(now)), longestStreak: 20 },
    questionStreak: { current: 20, best: 20 },
    questions: {
      "rv:1": {
        pageKey: PAGE,
        difficultyValue: 100,
        maximumMark: 20,
        completedAt: new Date(now).toISOString(),
        rated: false,
        xp: 150
      }
    }
  });
  assert.equal(base.progression.level, 4);

  // base 150, multiplier capped at 3x => 450 total, 300 bonus: levels 4 -> 6.
  const rated = reduce(base, { type: "rateQuestion", questionKey: "rv:1", understood: true, firstTry: true }, now);
  assert.equal(rated.effects.xp, 300);
  assert.equal(rated.state.progression.level, 6);
  assert.deepEqual(rated.effects.levelUp, { from: 4, to: 6, levelsGained: 2, overlay: true });
  assert.equal(rated.state.economy.braincells, 2);
  assert.equal(rated.state.economy.lifetimeBraincells, 2);
  assert.equal(rated.state.levelUpPending, true);
  assert.equal(rated.state.lastLevelUp.from, 4);
  assert.equal(rated.state.lastLevelUp.to, 6);

  const cleared = reduce(rated.state, { type: "clearLevelUpPending" }, now);
  assert.equal(cleared.state.levelUpPending, false);
  assert.deepEqual(cleared.state.lastLevelUp, rated.state.lastLevelUp);
});

test("a level up that does not cross a multiple of 5 has no overlay", () => {
  const now = AT(2026, 11, 9);
  const base = normalizeState({ version: 2, progression: { totalXp: totalXpForLevel(2) + 110 } });
  assert.equal(base.progression.level, 2);
  const result = reduce(base, questionEvent("rv:x", { difficultyValue: 60, maximumMark: 4 }), now);
  assert.equal(result.state.progression.level, 3);
  assert.equal(result.effects.levelUp.overlay, false);
});

test("MAX_LEVEL is a hard ceiling with no braincell farming", () => {
  const now = AT(2026, 11, 9);
  const maxed = normalizeState({ version: 2, progression: { totalXp: 10_000_000 } });
  assert.equal(maxed.progression.level, 50);
  const result = reduce(maxed, questionEvent("rv:1", { difficultyValue: 100, maximumMark: 20 }), now);
  assert.equal(result.state.progression.level, 50);
  assert.equal(result.state.progression.progressPercent, 100);
  assert.equal(result.effects.levelUp, undefined);
  assert.equal(result.state.economy.braincells, 0);
});

test("question streak: shield consume, loss and endSession idempotency", () => {
  const now = AT(2026, 11, 9);
  const withStreak = normalizeState({
    version: 2,
    questionStreak: { current: 4, best: 6 },
    inventory: { questionStreakShields: 1 },
    questions: {
      "rv:1": { pageKey: PAGE, difficultyValue: 25, maximumMark: 4, rated: false, xp: 25 },
      "rv:2": { pageKey: PAGE, difficultyValue: 25, maximumMark: 4, rated: false, xp: 25 }
    }
  });

  const shielded = reduce(withStreak, {
    type: "rateQuestion",
    questionKey: "rv:1",
    understood: true,
    firstTry: false
  }, now);
  assert.equal(shielded.effects.shieldUsed, true);
  assert.equal(shielded.effects.questionStreakLost, undefined);
  assert.equal(shielded.state.questionStreak.current, 4, "streak survives");
  assert.equal(shielded.state.inventory.questionStreakShields, 0);
  assert.ok(shielded.state.questionStreak.protectedAt);

  const lost = reduce(shielded.state, {
    type: "rateQuestion",
    questionKey: "rv:2",
    understood: true,
    firstTry: false
  }, now + 1000);
  assert.equal(lost.effects.questionStreakLost, true);
  assert.equal(lost.effects.shieldUsed, undefined);
  assert.equal(lost.state.questionStreak.current, 0);
  assert.equal(lost.state.questionStreak.best, 6, "best is kept");

  const zeroStreak = reduce(lost.state, { type: "endSession", sessionId: "s1" }, now + 2000);
  assert.equal(zeroStreak.effects.questionStreakLost, undefined, "nothing to lose at 0");
  assert.equal(zeroStreak.state.lastEndedSessionId, "s1");

  // pagehide + beforeunload both fire: the second one must be a no-op.
  const session = normalizeState({
    version: 2,
    questionStreak: { current: 3, best: 3 },
    inventory: { questionStreakShields: 2 }
  });
  const ended = reduce(session, { type: "endSession", sessionId: "s2" }, now);
  assert.equal(ended.effects.shieldUsed, true);
  assert.equal(ended.state.inventory.questionStreakShields, 1);

  const endedAgain = reduce(ended.state, { type: "endSession", sessionId: "s2" }, now + 10);
  assert.equal(endedAgain.effects.duplicate, true);
  assert.equal(endedAgain.effects.shieldUsed, undefined);
  assert.equal(endedAgain.state.inventory.questionStreakShields, 1, "no double shield spend");
  assert.equal(endedAgain.state.questionStreak.current, 3);

  const nextSession = reduce(ended.state, { type: "endSession", sessionId: "s3" }, now + 20);
  assert.equal(nextSession.state.inventory.questionStreakShields, 0);
  assert.throws(() => reduce(null, { type: "endSession" }, now), /sessionId/);
});

test("daily streak follows calendar days, survives DST and resets on a gap", () => {
  // Europe/Bratislava spring forward is 2026-03-29; these are local-time instants.
  let state = reduce(null, questionEvent("rv:a"), AT(2026, 3, 28, 22)).state;
  assert.equal(state.streak.currentStreak, 1);
  assert.equal(state.streak.lastStreakDate, "2026-03-28");

  state = reduce(state, questionEvent("rv:b"), AT(2026, 3, 29, 1)).state;
  assert.equal(state.streak.currentStreak, 2, "23-hour DST day still counts as one day");

  state = reduce(state, questionEvent("rv:c"), AT(2026, 3, 29, 23)).state;
  assert.equal(state.streak.currentStreak, 2, "same day does not double count");

  state = reduce(state, questionEvent("rv:d"), AT(2026, 3, 30, 0)).state;
  assert.equal(state.streak.currentStreak, 3);
  assert.equal(state.streak.longestStreak, 3);

  // Autumn fall-back (25-hour day).
  let autumn = reduce(null, questionEvent("rv:e"), AT(2026, 10, 25, 23)).state;
  autumn = reduce(autumn, questionEvent("rv:f"), AT(2026, 10, 26, 2)).state;
  assert.equal(autumn.streak.currentStreak, 2);

  // Gap of two days resets to 1 but keeps the longest.
  state = reduce(state, questionEvent("rv:g"), AT(2026, 4, 2)).state;
  assert.equal(state.streak.currentStreak, 1);
  assert.equal(state.streak.longestStreak, 3);
  assert.equal(state.streak.lastStreakDate, "2026-04-02");
});

test("purchase refuses an insufficient balance and debits exactly once", () => {
  const now = AT(2026, 11, 9);
  const poor = normalizeState({ version: 2, economy: { braincells: QSS_COST - 1 } });
  assert.throws(() => reduce(poor, { type: "purchase", code: "QSS" }, now), /insufficient/);

  const rich = normalizeState({ version: 2, economy: { braincells: QSS_COST + 1, lifetimeBraincells: 10 } });
  const bought = reduce(rich, { type: "purchase", code: "QSS" }, now);
  assert.equal(bought.state.economy.braincells, 1);
  assert.equal(bought.state.economy.lifetimeBraincells, 10, "lifetime is not reduced by spending");
  assert.equal(bought.state.inventory.questionStreakShields, 1);
  assert.deepEqual(bought.effects.purchased, { code: "QSS", cost: QSS_COST });

  assert.throws(() => reduce(rich, { type: "purchase", code: "WAT" }, now), /Unknown item/);
});

test("setProfile and setSettings validate their input", () => {
  const now = AT(2026, 11, 9);
  const named = reduce(null, { type: "setProfile", name: `  ${"a".repeat(80)}  ` }, now);
  assert.equal(named.state.profile.name.length, 40);

  const cleared = reduce(named.state, { type: "setProfile", name: "   " }, now);
  assert.equal(cleared.state.profile.name, null);

  const titled = reduce(null, { type: "setProfile", titleOverride: "Mathlete" }, now);
  assert.equal(titled.state.profile.titleOverride, "Mathlete");

  assert.equal(reduce(null, { type: "setSettings", dailyGoal: 12 }, now).state.settings.dailyGoal, 12);
  assert.equal(reduce(null, { type: "setSettings", dailyGoal: 0 }, now).state.settings.dailyGoal, 1);
  assert.equal(reduce(null, { type: "setSettings", dailyGoal: 9999 }, now).state.settings.dailyGoal, 100);
  assert.throws(() => reduce(null, { type: "setSettings", dailyGoal: "lots" }, now), /dailyGoal/);
});

test("reset keeps profile and settings and wipes everything else", () => {
  const now = AT(2026, 11, 9);
  let state = reduce(null, { type: "setProfile", name: "Vsht" }, now).state;
  state = reduce(state, { type: "setSettings", dailyGoal: 9 }, now).state;
  state = reduce(state, questionEvent("rv:1"), now).state;
  state = reduce(state, { type: "addManualTime", minutes: 30 }, now).state;
  assert.ok(state.achievements.length > 0);

  const after = reduce(state, { type: "reset" }, now);
  assert.equal(after.effects.reset, true);
  assert.equal(after.state.profile.name, "Vsht");
  assert.equal(after.state.settings.dailyGoal, 9);
  assert.deepEqual(after.state.questions, {});
  assert.deepEqual(after.state.daily, {});
  assert.deepEqual(after.state.achievements, []);
  assert.equal(after.state.focusMilestones, 0);
  assert.equal(after.state.timeSpentMs, 0);
  assert.equal(after.state.progression.level, 1);
  assert.equal(after.state.economy.braincells, 0);
});

test("daily buckets are pruned to the last 60 days", () => {
  const daily = {};
  for (let i = 0; i < 70; i += 1) {
    const day = new Date(Date.UTC(2026, 0, 1) + i * 86400000);
    const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
    daily[key] = { questions: 1, xp: 1, timeMs: 1000 };
  }
  const now = AT(2026, 3, 12);
  const result = reduce({ version: 2, daily }, { type: "time", pageKey: PAGE, elapsedMs: 1000 }, now);
  const keys = Object.keys(result.state.daily).sort();
  assert.ok(keys.length <= 60, `expected <= 60 day buckets, got ${keys.length}`);
  assert.equal(keys.includes("2026-01-01"), false, "oldest buckets dropped");
  assert.equal(keys.includes(localDayKey(new Date(now))), true, "today is always kept");
});

test("a migrated v1 question is never re-awarded under its new key", () => {
  const now = AT(2026, 11, 9);
  const uuid = "9351ef6e-3aab-486e-a465-788bd877be72";
  const migrated = normalizeState({
    version: 1,
    questionDifficulty: {
      AA835: { rating: 4, understood: true, firstTry: true, xp: 80, ratedAt: "2026-10-02T09:00:00.000Z" },
      [uuid]: { rating: 2, understood: true, firstTry: false, xp: 40, ratedAt: "2026-10-03T09:00:00.000Z" }
    }
  });
  assert.deepEqual(Object.keys(migrated.questions).sort(), ["ref:AA835", `rv:${uuid}`]);

  // The ref-keyed record is now seen with its RV uuid: same question, no second award.
  const sameByRef = reduce(migrated, questionEvent(`rv:${uuid}2`, { ref: "AA835" }), now);
  assert.equal(sameByRef.effects.duplicate, true);
  assert.equal(sameByRef.effects.xp, 0);
  assert.equal(Object.keys(sameByRef.state.questions).length, 2);

  // Same uuid key: still a duplicate.
  const sameByKey = reduce(migrated, questionEvent(`rv:${uuid}`, { ref: "AA999" }), now);
  assert.equal(sameByKey.effects.duplicate, true);
  assert.equal(sameByKey.effects.xp, 0);

  // A genuinely new question still earns.
  const fresh = reduce(migrated, questionEvent("rv:other", { ref: "AA111" }), now);
  assert.equal(fresh.effects.duplicate, undefined);
  assert.ok(fresh.effects.xp > 0);
});

test("migration never overwrites an existing v2 record", () => {
  const uuid = "9351ef6e-3aab-486e-a465-788bd877be72";
  const state = normalizeState({
    version: 1,
    questions: {
      [`rv:${uuid}`]: { pageKey: PAGE, difficultyValue: 75, maximumMark: 6, rated: false, xp: 94 }
    },
    questionDifficulty: { [uuid]: { rating: 1, understood: false, firstTry: false, xp: 20 } }
  });
  assert.equal(state.questions[`rv:${uuid}`].xp, 94);
  assert.equal(state.questions[`rv:${uuid}`].difficultyValue, 75);
  assert.equal(state.questions[`rv:${uuid}`].rated, false);
});

// --- rvSync (RV account import) ------------------------------------------------

const SYNCED_AT = "2026-11-09T10:00:00.000Z";

const RV_SUBJECTS = {
  s1: {
    name: "Mathematics: Analysis & Approaches HL",
    shortName: "AA HL",
    slug: "analysis-and-approaches-hl",
    groupSlug: "ib-math"
  }
};

function rvSubtopics(extra = {}) {
  return {
    st1: {
      name: "Proofs",
      slug: "proofs",
      topicId: "t1",
      topicName: "Number & Algebra",
      subjectId: "s1",
      progressPercentage: null,
      ...extra
    }
  };
}

function rvCompleted(ids, at = "2026-11-08T09:00:00.000Z") {
  return ids.map((questionId) => ({
    questionId,
    subjectId: "s1",
    topicId: "t1",
    subtopicId: "st1",
    completedAt: at
  }));
}

function syncEvent(overrides = {}) {
  return {
    type: "rvSync",
    syncedAt: SYNCED_AT,
    subjects: RV_SUBJECTS,
    subtopics: rvSubtopics(),
    completed: rvCompleted(["q1", "q2"]),
    quizCompleted: 7,
    revisitQuestionIds: ["q2"],
    ...overrides
  };
}

const SKILL_KEY = "ib-math/analysis-and-approaches-hl/proofs";

test("rvSync imports questions without XP, daily buckets or streaks", () => {
  const now = AT(2026, 11, 9);
  const result = reduce(null, syncEvent(), now);
  const state = result.state;

  assert.deepEqual(result.effects.sync, {
    imported: 2,
    totalCompleted: 2,
    quizCompleted: 7,
    revisitCount: 1
  });
  assert.equal(result.effects.xp, 0);

  assert.deepEqual(Object.keys(state.questions).sort(), ["rv:q1", "rv:q2"]);
  assert.deepEqual(state.questions["rv:q1"], {
    ref: null,
    pageKey: "/ib-math/analysis-and-approaches-hl/questionbank/proofs",
    subjectSlug: "ib-math/analysis-and-approaches-hl",
    subtopicId: "st1",
    skillKey: SKILL_KEY,
    difficultyLevel: null,
    difficultyValue: null,
    maximumMark: null,
    calculatorAllowed: null,
    completedAt: "2026-11-08T09:00:00.000Z",
    rated: true,
    imported: true,
    understood: null,
    firstTry: null,
    xp: 0
  });

  // No XP, no daily activity, no streak movement.
  assert.equal(state.progression.totalXp, 0);
  assert.equal(state.progression.level, 1);
  assert.deepEqual(state.daily, {});
  assert.deepEqual(state.streak, { currentStreak: 0, lastStreakDate: null, longestStreak: 0 });
  assert.deepEqual(state.questionStreak, { current: 0, best: 0, protectedAt: null });
  assert.equal(state.economy.braincells, 0);

  assert.deepEqual(state.rvSync, {
    syncedAt: SYNCED_AT,
    questionbankCompleted: 2,
    quizCompleted: 7,
    revisitCount: 1,
    revisitQuestionIds: ["q2"]
  });

  const skill = state.skills[SKILL_KEY];
  assert.equal(skill.completed, 2);
  assert.equal(skill.total, null);
  assert.equal(skill.xp, 0);
  assert.equal(skill.subjectSlug, "ib-math/analysis-and-approaches-hl");
  assert.equal(skill.subjectName, "AA HL");
  assert.equal(skill.topicName, "Number & Algebra");
  assert.equal(skill.subtopicName, "Proofs");
  assert.equal(skill.lastPracticedAt, "2026-11-08T09:00:00.000Z");
});

test("rvSync uses the topic slug in the page key when it is known", () => {
  const now = AT(2026, 11, 9);
  const event = syncEvent({ subtopics: rvSubtopics({ topicSlug: "number-algebra" }) });
  const state = reduce(null, event, now).state;
  assert.equal(state.questions["rv:q1"].pageKey, PAGE);
});

test("rvSync is idempotent", () => {
  const now = AT(2026, 11, 9);
  const first = reduce(null, syncEvent(), now);
  const second = reduce(first.state, syncEvent(), now);

  assert.deepEqual(second.state, first.state);
  assert.equal(second.effects.sync.imported, 0);
  assert.equal(second.effects.sync.totalCompleted, 2);
  assert.deepEqual(second.effects.achievements, []);
  assert.equal(second.effects.xp, 0);
  assert.equal(second.state.skills[SKILL_KEY].completed, 2);
});

test("rvSync leaves a locally completed record alone", () => {
  const now = AT(2026, 11, 9);
  const local = reduce(null, questionEvent("rv:q1"), now);
  const before = local.state.questions["rv:q1"];
  assert.ok(before.xp > 0);

  const synced = reduce(local.state, syncEvent(), now);
  assert.deepEqual(synced.state.questions["rv:q1"], before);
  assert.equal(synced.state.questions["rv:q2"].imported, true);
  assert.equal(synced.effects.sync.imported, 1);
  assert.equal(synced.effects.sync.totalCompleted, 2);
  // The locally earned XP and daily bucket survive the import untouched.
  assert.equal(synced.state.progression.totalXp, local.state.progression.totalXp);
  assert.deepEqual(synced.state.daily, local.state.daily);
  assert.deepEqual(synced.state.streak, local.state.streak);
});

test("rvSync raises skill completion to the RV count and derives the total", () => {
  const now = AT(2026, 11, 9);
  const seeded = normalizeState({
    version: 2,
    skills: { [SKILL_KEY]: { completed: 5, total: null, xp: 120, lastPracticedAt: "2026-11-01T08:00:00.000Z" } }
  });

  // RV reports fewer completions than the local count: keep the local maximum.
  const lower = reduce(seeded, syncEvent(), now);
  assert.equal(lower.state.skills[SKILL_KEY].completed, 5);
  assert.equal(lower.state.skills[SKILL_KEY].xp, 120);
  assert.equal(lower.state.skills[SKILL_KEY].lastPracticedAt, "2026-11-08T09:00:00.000Z");

  // progress_percentage is a 0-1 fraction: 2 completed at 0.25 => 8 questions.
  const derived = reduce(null, syncEvent({ subtopics: rvSubtopics({ progressPercentage: 0.25 }) }), now);
  assert.equal(derived.state.skills[SKILL_KEY].total, 8);
  assert.equal(derived.state.skills[SKILL_KEY].totalSource, "rv-progress");
  assert.equal(derived.state.skills[SKILL_KEY].completed, 2);

  // The live reading for 1 of 16: 0.06 => 17 (never below the completed count).
  const single = reduce(
    null,
    syncEvent({ completed: rvCompleted(["q1"]), subtopics: rvSubtopics({ progressPercentage: 0.06 }) }),
    now
  );
  assert.equal(single.state.skills[SKILL_KEY].total, 17);

  // A value above 1 is read as a 0-100 percentage instead.
  const asPercent = reduce(null, syncEvent({ subtopics: rvSubtopics({ progressPercentage: 25 }) }), now);
  assert.equal(asPercent.state.skills[SKILL_KEY].total, 8);

  // 0 / missing / negative readings derive nothing at all.
  for (const percentage of [0, null, -5, "nope"]) {
    const none = reduce(null, syncEvent({ subtopics: rvSubtopics({ progressPercentage: percentage }) }), now);
    assert.equal(none.state.skills[SKILL_KEY].total, null, `pct ${percentage}`);
    assert.equal(none.state.skills[SKILL_KEY].totalSource, null, `pct ${percentage}`);
  }
});

test("rvSync never overwrites a page-sourced total but repairs legacy ones", () => {
  const now = AT(2026, 11, 9);
  const page = reduce(
    null,
    {
      type: "pageProgress",
      pageKey: PAGE,
      completed: 1,
      total: 16,
      skill: { key: SKILL_KEY, subjectSlug: "ib-math/analysis-and-approaches-hl", total: 16 }
    },
    now
  );
  assert.equal(page.state.skills[SKILL_KEY].total, 16);
  assert.equal(page.state.skills[SKILL_KEY].totalSource, "page");

  // A real page count survives any RV estimate, good or bad.
  const synced = reduce(page.state, syncEvent({ subtopics: rvSubtopics({ progressPercentage: 0.25 }) }), now);
  assert.equal(synced.state.skills[SKILL_KEY].total, 16);
  assert.equal(synced.state.skills[SKILL_KEY].totalSource, "page");

  const stillPage = reduce(page.state, syncEvent(), now);
  assert.equal(stillPage.state.skills[SKILL_KEY].total, 16);
  assert.equal(stillPage.state.skills[SKILL_KEY].totalSource, "page");

  // A bogus total written before provenance existed (totalSource null) is repaired.
  const bogus = normalizeState({
    version: 2,
    skills: { [SKILL_KEY]: { completed: 2, total: 6190 } }
  });
  assert.equal(bogus.skills[SKILL_KEY].totalSource, null);

  const repaired = reduce(bogus, syncEvent({ subtopics: rvSubtopics({ progressPercentage: 0.25 }) }), now);
  assert.equal(repaired.state.skills[SKILL_KEY].total, 8);
  assert.equal(repaired.state.skills[SKILL_KEY].totalSource, "rv-progress");

  // With no usable reading the bogus total is cleared rather than kept.
  const cleared = reduce(bogus, syncEvent(), now);
  assert.equal(cleared.state.skills[SKILL_KEY].total, null);
  assert.equal(cleared.state.skills[SKILL_KEY].totalSource, null);
});

test("pageProgress adopts the page's tick count as the skill completion floor", () => {
  const now = AT(2026, 11, 9);
  const progressEvent = (completed) => ({
    type: "pageProgress",
    pageKey: PAGE,
    completed,
    total: 30,
    skill: { key: SKILL_KEY, subjectSlug: "ib-math/analysis-and-approaches-hl", total: 30 }
  });

  // Server-side completions RV cannot attribute to a subtopic still count here.
  const seen = reduce(null, progressEvent(2), now);
  const skill = seen.state.skills[SKILL_KEY];
  assert.equal(skill.completed, 2);
  assert.equal(skill.total, 30);
  assert.equal(skill.totalSource, "page");
  // Counting only: no question records, no XP, no daily bucket, no streaks.
  assert.deepEqual(seen.state.questions, {});
  assert.equal(seen.effects.xp, 0);
  assert.equal(skill.xp, 0);
  assert.deepEqual(seen.state.daily, {});
  assert.deepEqual(seen.state.streak, { currentStreak: 0, lastStreakDate: null, longestStreak: 0 });
  assert.deepEqual(seen.state.questionStreak, { current: 0, best: 0, protectedAt: null });

  // It is a floor, never a decrease (a stale/partial page render cannot undo progress).
  const lower = reduce(seen.state, progressEvent(0), now);
  assert.equal(lower.state.skills[SKILL_KEY].completed, 2);

  const higher = reduce(lower.state, progressEvent(5), now);
  assert.equal(higher.state.skills[SKILL_KEY].completed, 5);

  // A later sync that knows fewer rows does not lower it either.
  const synced = reduce(higher.state, syncEvent(), now);
  assert.equal(synced.state.skills[SKILL_KEY].completed, 5);
  // The sync's catalogue names win for an existing skill.
  assert.equal(synced.state.skills[SKILL_KEY].subjectName, "AA HL");
  assert.equal(synced.state.skills[SKILL_KEY].topicName, "Number & Algebra");
  assert.equal(synced.state.skills[SKILL_KEY].subtopicName, "Proofs");
});

test("rvSync imports unlock question-count achievements", () => {
  const now = AT(2026, 11, 9);
  const ids = Array.from({ length: 10 }, (_, i) => `imported-${i}`);
  const result = reduce(null, syncEvent({ completed: rvCompleted(ids) }), now);
  const unlocked = result.effects.achievements.map((entry) => entry.id);
  assert.ok(unlocked.includes("questions-1"), `expected questions-1, got ${unlocked.join(",")}`);
  assert.ok(unlocked.includes("questions-10"), `expected questions-10, got ${unlocked.join(",")}`);
  assert.equal(result.effects.xp, 0);
  assert.equal(result.state.rvSync.questionbankCompleted, 10);
});

test("rvSync skips malformed rows and never throws", () => {
  const now = AT(2026, 11, 9);
  const event = syncEvent({
    subjects: null,
    subtopics: "nope",
    completed: [
      null,
      "nope",
      42,
      { subtopicId: "st1" },
      { questionId: "" },
      { questionId: "q9", subtopicId: "missing", completedAt: "not-a-date" },
      { questionId: "q9", subtopicId: "missing" }
    ],
    quizCompleted: "12",
    revisitQuestionIds: [null, 7, "", "q9", "q9"]
  });
  const result = reduce(null, event, now);

  assert.deepEqual(Object.keys(result.state.questions), ["rv:q9"]);
  const record = result.state.questions["rv:q9"];
  assert.equal(record.pageKey, null);
  assert.equal(record.subjectSlug, null);
  assert.equal(record.skillKey, null);
  assert.equal(record.completedAt, null);
  assert.equal(record.imported, true);
  assert.equal(record.xp, 0);
  assert.deepEqual(result.state.skills, {});
  assert.deepEqual(result.effects.sync, {
    imported: 1,
    totalCompleted: 1,
    quizCompleted: 12,
    revisitCount: 1
  });
  assert.deepEqual(result.state.rvSync.revisitQuestionIds, ["q9"]);

  // A completely empty payload is still a valid sync.
  const empty = reduce(null, { type: "rvSync" }, now);
  assert.deepEqual(empty.effects.sync, { imported: 0, totalCompleted: 0, quizCompleted: 0, revisitCount: 0 });
  assert.equal(empty.state.rvSync.syncedAt, new Date(now).toISOString());
});

test("rvSync caps the stored revisit list at 2000 ids", () => {
  const now = AT(2026, 11, 9);
  const ids = Array.from({ length: 2500 }, (_, i) => `revisit-${i}`);
  const result = reduce(null, syncEvent({ revisitQuestionIds: ids }), now);
  assert.equal(result.state.rvSync.revisitQuestionIds.length, REVISIT_ID_CAP);
  assert.equal(result.state.rvSync.revisitQuestionIds[0], "revisit-0");
  assert.equal(result.state.rvSync.revisitCount, 2500);
  assert.equal(result.effects.sync.revisitCount, 2500);

  // Normalizing the stored state keeps the cap and the truthful count.
  const round = normalizeState(result.state);
  assert.equal(round.rvSync.revisitQuestionIds.length, REVISIT_ID_CAP);
  assert.equal(round.rvSync.revisitCount, 2500);
});
