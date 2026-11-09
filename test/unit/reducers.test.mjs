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
