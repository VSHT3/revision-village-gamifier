import test from "node:test";
import assert from "node:assert/strict";
import { STATE_VERSION, defaultState, localDayKey, normalizeState, xpForLevel } from "../../src/core/index.js";

function v1Blob() {
  return {
    version: 1,
    profile: { name: "  Vsht the Relentless Studier of Mathematics  " },
    visitedPages: 12,
    // v1 often had only seconds, and could poison it with a non-number.
    timeSpentSeconds: 600,
    achievements: [
      { id: "focus-300", type: "focus-milestone", title: "5-minute focus", unlockedAt: "2026-10-01T10:00:00.000Z" },
      { id: "focus-600", type: "focus-milestone", title: "10-minute focus", unlockedAt: "2026-10-01T10:05:00.000Z" },
      { id: "focus-900", type: "focus-milestone", title: "15-minute focus", unlockedAt: "2026-10-01T10:10:00.000Z" },
      { id: "focus-1200", type: "focus-milestone", title: "20-minute focus", unlockedAt: "2026-10-01T10:15:00.000Z" },
      { id: "focus-1500", type: "focus-milestone", title: "25-minute focus", unlockedAt: "2026-10-01T10:20:00.000Z" }
    ],
    ranks: [{ id: "bronze", reachedAt: "2026-10-01T10:00:00.000Z" }],
    skills: [],
    pageTime: { "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs": 1234567 },
    currentPagePath: "/ib-math/analysis-and-approaches-hl/questionbank",
    currentQuestionPagePath: "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs",
    pageQuestionProgress: {
      "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs": {
        completed: 3,
        total: 9,
        updatedAt: "2026-10-01T10:20:00.000Z"
      }
    },
    // v1 keys were bare: a questionId uuid, a questionRef, or `${leafPath}:${index}`.
    questionDifficulty: {
      "9351ef6e-3aab-486e-a465-788bd877be72": {
        rating: 3,
        understood: true,
        firstTry: false,
        xp: 60,
        ratedAt: "2026-10-01T10:12:00.000Z"
      },
      AA835: { rating: 4.5, understood: false, firstTry: true, xp: 135, ratedAt: "2026-10-02T09:00:00.000Z" },
      "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs:2": {
        rating: 2,
        understood: true,
        firstTry: true,
        xp: 40,
        ratedAt: "2026-10-03T09:00:00.000Z"
      }
    },
    progression: { level: 4, xp: 50, progressPercent: 31 },
    economy: { braincells: 7 },
    inventory: { questionStreakShields: 2 },
    streak: { currentStreak: 3, lastStreakDate: "Mon Nov 03 2026", longestStreak: 5 },
    questionStreak: { current: 4 }
  };
}

test("normalizeState migrates a realistic v1 blob without losing data", () => {
  const state = normalizeState(v1Blob());

  assert.equal(state.version, STATE_VERSION);
  assert.equal(state.profile.name.length, 40, "name trimmed and capped at 40");
  assert.equal(state.profile.titleOverride, null);
  assert.equal(state.settings.dailyGoal, 5);
  assert.equal(state.visitedPages, 12);

  assert.equal(state.timeSpentMs, 600000, "seconds promoted to ms");
  assert.equal(state.timeSpentSeconds, 600);

  assert.equal(state.focusMilestones, 5, "focus achievements became the counter");
  assert.deepEqual(state.achievements, [], "focus milestones are not achievements in v2");
  assert.equal("ranks" in state, false, "v1 ranks dropped (ranks derive from level)");
  assert.equal("questionDifficulty" in state, false);
  assert.equal("currentPagePath" in state, false);

  assert.equal(state.progression.level, 4);
  assert.equal(state.progression.xp, 50);
  assert.equal(state.progression.progressPercent, Math.round((50 / xpForLevel(4)) * 100));
  assert.ok(state.progression.totalXp > 0);

  assert.equal(state.economy.braincells, 7);
  assert.equal(state.economy.lifetimeBraincells, 7, "lifetime seeded from the balance");
  assert.equal(state.inventory.questionStreakShields, 2);

  assert.equal(state.streak.currentStreak, 3);
  assert.equal(state.streak.longestStreak, 5);
  assert.equal(state.streak.lastStreakDate, localDayKey(new Date("Mon Nov 03 2026")));

  assert.equal(state.questionStreak.current, 4);
  assert.equal(state.questionStreak.best, 4);

  const migrated = state.questions["rv:9351ef6e-3aab-486e-a465-788bd877be72"];
  assert.equal(migrated.rated, true);
  assert.equal(migrated.xp, 60, "awarded XP preserved");
  assert.equal(migrated.understood, true);
  assert.equal(migrated.firstTry, false);
  assert.equal(migrated.difficultyValue, null, "v1 self rating is not RV difficulty");
  assert.equal(migrated.completedAt, "2026-10-01T10:12:00.000Z");
  assert.equal("9351ef6e-3aab-486e-a465-788bd877be72" in state.questions, false, "bare uuid key remapped");

  const byRef = state.questions["ref:AA835"];
  assert.equal(byRef.xp, 135);
  assert.equal(byRef.ref, "AA835", "ref-shaped key is also stored as the ref");
  assert.equal("AA835" in state.questions, false);

  const positional = state.questions[
    "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs:2"
  ];
  assert.equal(positional.xp, 40, "positional keys are left as-is");
  assert.equal(positional.pageKey, "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs");

  assert.deepEqual(state.skills, {}, "v1 skills array becomes a map");
  assert.equal(
    state.pageTime["/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs"],
    1234567
  );
  assert.equal(
    state.pageQuestionProgress["/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs"].completed,
    3
  );
  assert.deepEqual(state.daily, {});
  assert.equal(state.levelUpPending, false);
  assert.equal(state.lastEndedSessionId, null);
});

test("normalizeState is idempotent", () => {
  const once = normalizeState(v1Blob());
  const twice = normalizeState(once);
  assert.deepEqual(twice, once);
});

test("normalizeState coerces junk into finite numbers and correct types", () => {
  const state = normalizeState({
    version: 2,
    timeSpentSeconds: "banana",
    timeSpentMs: Number.NaN,
    visitedPages: -4,
    focusMilestones: "3",
    achievements: "not an array",
    progression: { level: "x", xp: Number.POSITIVE_INFINITY },
    economy: { braincells: null, lifetimeBraincells: "12" },
    inventory: { questionStreakShields: -1 },
    daily: { "not-a-day": { questions: 1 }, "2026-11-09": { questions: "2", xp: null, timeMs: Number.NaN } },
    pageTime: { "/p": "oops" },
    questions: { "rv:1": { xp: "abc", difficultyLevel: "HARD", calculatorAllowed: "yes", maximumMark: "6" } },
    skills: { "s/1": { completed: "4", total: "0" } },
    lastLevelUp: "nope"
  });

  assert.equal(state.timeSpentMs, 0);
  assert.equal(state.timeSpentSeconds, 0);
  assert.equal(state.visitedPages, 0);
  assert.equal(state.focusMilestones, 3);
  assert.deepEqual(state.achievements, []);
  assert.equal(state.progression.level, 1);
  assert.ok(Number.isFinite(state.progression.totalXp));
  assert.equal(state.economy.braincells, 0);
  assert.equal(state.economy.lifetimeBraincells, 12);
  assert.equal(state.inventory.questionStreakShields, 0);
  assert.equal("not-a-day" in state.daily, false);
  assert.deepEqual(state.daily["2026-11-09"], { questions: 2, xp: 0, timeMs: 0 });
  assert.equal(state.pageTime["/p"], 0);
  assert.equal(state.questions["rv:1"].xp, 0);
  assert.equal(state.questions["rv:1"].difficultyLevel, "hard");
  assert.equal(state.questions["rv:1"].calculatorAllowed, null);
  assert.equal(state.questions["rv:1"].maximumMark, 6);
  assert.equal(state.skills["s/1"].completed, 4);
  assert.equal(state.skills["s/1"].total, null, "a zero total means unknown");
  assert.equal(state.lastLevelUp, null);
});

test("normalizeState(undefined) equals defaultState", () => {
  assert.deepEqual(normalizeState(undefined), defaultState());
  assert.deepEqual(normalizeState(null), defaultState());
  assert.deepEqual(normalizeState("garbage"), defaultState());
});
