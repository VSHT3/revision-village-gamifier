import test from "node:test";
import assert from "node:assert/strict";
import { ACHIEVEMENTS, computeStats, evaluateAchievements, normalizeState, reduce } from "../../src/core/index.js";

const PAGE = "/ib-math/analysis-and-approaches-hl/questionbank/number-algebra/proofs";
const AT = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0, 0).getTime();

function completion(key, meta = {}) {
  return {
    type: "questionCompleted",
    questionKey: key,
    pageKey: PAGE,
    meta: { difficultyValue: 25, maximumMark: 4, ...meta }
  };
}

test("catalog ids are unique, stable and fully described", () => {
  const ids = ACHIEVEMENTS.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of ACHIEVEMENTS) {
    assert.equal(typeof entry.title, "string");
    assert.ok(entry.title.length > 0);
    assert.ok(entry.description.length > 0);
    assert.equal(typeof entry.type, "string");
    assert.equal(typeof entry.test, "function");
  }
  for (const id of [
    "questions-1", "questions-10", "questions-50", "questions-100", "questions-250",
    "questions-500", "questions-1000", "streak-3", "streak-7", "streak-14", "streak-30",
    "streak-100", "qstreak-5", "qstreak-10", "qstreak-25", "hard-10", "hard-50",
    "nocalc-25", "nocalc-100", "level-5", "level-10", "level-20", "level-30", "level-40",
    "level-50", "skill-complete", "goal-1", "goal-7"
  ]) {
    assert.ok(ids.includes(id), `missing achievement ${id}`);
  }
  assert.equal(ACHIEVEMENTS.find((entry) => entry.id === "questions-1").title, "First blood");
  assert.equal(ids.some((id) => id.startsWith("focus-")), false, "focus milestones are a counter");
});

test("each achievement unlocks at most once", () => {
  let state = null;
  const first = reduce(state, completion("rv:1"), AT(2026, 11, 9));
  assert.deepEqual(first.effects.achievements.map((a) => a.id), ["questions-1"]);
  state = first.state;

  const second = reduce(state, completion("rv:2"), AT(2026, 11, 9, 13));
  assert.deepEqual(second.effects.achievements, [], "no repeat of questions-1");
  assert.equal(second.state.achievements.filter((a) => a.id === "questions-1").length, 1);

  // A direct re-evaluation of the same state yields nothing new either.
  assert.deepEqual(evaluateAchievements(second.state, Date.now()), []);
});

test("hard, no-calculator and question-streak achievements use the right counters", () => {
  const state = normalizeState({
    version: 2,
    questionStreak: { current: 0, best: 5 },
    questions: Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [
        `rv:${i}`,
        { pageKey: PAGE, difficultyLevel: "hard", calculatorAllowed: false, rated: true, xp: 1 }
      ])
    )
  });
  const stats = computeStats(state);
  assert.equal(stats.questions, 25);
  assert.equal(stats.hardCompleted, 25);
  assert.equal(stats.noCalcCompleted, 25);
  assert.equal(stats.questionStreakBest, 5);

  const unlocked = evaluateAchievements(state, Date.now()).map((a) => a.id).sort();
  assert.deepEqual(unlocked, ["hard-10", "nocalc-25", "qstreak-5", "questions-1", "questions-10"].sort());
});

test("skill-complete needs a known total that is reached", () => {
  const partial = normalizeState({ version: 2, skills: { "aa-hl/proofs": { completed: 3, total: 9 } } });
  assert.equal(computeStats(partial).skillCompleted, false);

  const unknownTotal = normalizeState({ version: 2, skills: { "aa-hl/proofs": { completed: 9, total: null } } });
  assert.equal(computeStats(unknownTotal).skillCompleted, false);

  const done = normalizeState({ version: 2, skills: { "aa-hl/proofs": { completed: 9, total: 9 } } });
  assert.equal(computeStats(done).skillCompleted, true);
  assert.ok(evaluateAchievements(done, Date.now()).some((a) => a.id === "skill-complete"));
});

test("daily goal achievements count met days and consecutive met days", () => {
  const daily = {};
  for (let day = 1; day <= 7; day += 1) {
    daily[`2026-11-0${day}`] = { questions: 5, xp: 10, timeMs: 1000 };
  }
  const week = normalizeState({ version: 2, settings: { dailyGoal: 5 }, daily });
  const stats = computeStats(week);
  assert.equal(stats.goalDays, 7);
  assert.equal(stats.goalStreak, 7);
  const ids = evaluateAchievements(week, Date.now()).map((a) => a.id);
  assert.ok(ids.includes("goal-1"));
  assert.ok(ids.includes("goal-7"));

  delete daily["2026-11-04"];
  const broken = normalizeState({ version: 2, settings: { dailyGoal: 5 }, daily });
  const brokenStats = computeStats(broken);
  assert.equal(brokenStats.goalDays, 6);
  assert.equal(brokenStats.goalStreak, 3);
  const brokenIds = evaluateAchievements(broken, Date.now()).map((a) => a.id);
  assert.ok(brokenIds.includes("goal-1"));
  assert.equal(brokenIds.includes("goal-7"), false);

  const harderGoal = normalizeState({ version: 2, settings: { dailyGoal: 20 }, daily });
  assert.equal(computeStats(harderGoal).goalDays, 0);
});

test("unlocked entries carry the public shape only", () => {
  const result = reduce(null, completion("rv:1"), AT(2026, 11, 9));
  const entry = result.state.achievements[0];
  assert.deepEqual(Object.keys(entry).sort(), ["description", "id", "title", "type", "unlockedAt"]);
  assert.equal(entry.unlockedAt, new Date(AT(2026, 11, 9)).toISOString());
});
