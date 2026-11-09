import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_LEVEL,
  applyXP,
  calcQuestionXP,
  levelFromTotal,
  rankForLevel,
  totalXpForLevel,
  xpForLevel
} from "../../src/core/index.js";

test("xpForLevel keeps the v1 curve", () => {
  assert.equal(xpForLevel(1), 100);
  assert.equal(xpForLevel(10), 280);
  assert.equal(xpForLevel(49), 1060);
  assert.equal(xpForLevel(0), 100, "clamps below 1");
  assert.equal(xpForLevel("not a number"), 100);
});

test("levelFromTotal is the inverse of totalXpForLevel", () => {
  for (const level of [1, 2, 5, 17, 49, 50]) {
    assert.equal(levelFromTotal(totalXpForLevel(level)).level, level);
  }
  const mid = levelFromTotal(totalXpForLevel(4) + 40);
  assert.equal(mid.level, 4);
  assert.equal(mid.xp, 40);
  assert.equal(mid.progressPercent, Math.round((40 / xpForLevel(4)) * 100));
});

test("MAX_LEVEL caps level, xp and reports a full bar", () => {
  const capped = levelFromTotal(1e9);
  assert.equal(capped.level, MAX_LEVEL);
  assert.ok(capped.xp < xpForLevel(MAX_LEVEL));
  assert.equal(capped.progressPercent, 100);

  const { progression, levelsGained } = applyXP(capped, 5000);
  assert.equal(progression.level, MAX_LEVEL);
  assert.equal(levelsGained, 0);
  assert.equal(progression.progressPercent, 100);
});

test("applyXP reports levels gained and survives corrupt progression", () => {
  const fresh = applyXP({ level: 1, xp: 0, totalXp: 0 }, 100);
  assert.equal(fresh.levelsGained, 1);
  assert.equal(fresh.progression.level, 2);
  assert.equal(fresh.progression.xp, 0);

  const nan = applyXP({ level: Number.NaN, xp: "oops", totalXp: undefined }, 100);
  assert.equal(nan.progression.level, 2);
  assert.ok(Number.isFinite(nan.progression.totalXp));

  const big = applyXP({ level: 1, xp: 0, totalXp: 0 }, 1000);
  assert.ok(big.levelsGained > 1);
});

test("rankForLevel derives the rank ladder", () => {
  assert.deepEqual(rankForLevel(1), { id: "bronze", name: "Bronze", minLevel: 1, nextName: "Silver", nextMinLevel: 10 });
  assert.equal(rankForLevel(9).name, "Bronze");
  assert.equal(rankForLevel(10).name, "Silver");
  assert.equal(rankForLevel(29).name, "Gold");
  assert.equal(rankForLevel(40).name, "Diamond");
  const top = rankForLevel(50);
  assert.equal(top.name, "Grandmaster");
  assert.equal(top.nextName, null);
  assert.equal(top.nextMinLevel, null);
});

test("calcQuestionXP uses RV difficulty, marks and capped multipliers", () => {
  const plain = calcQuestionXP({ rvDifficulty: 25, maximumMark: 4 });
  assert.equal(plain.base, 25, "4-mark question is mark-neutral");
  assert.equal(plain.total, 25, "unknown understood/firstTry add no multiplier");
  assert.equal(plain.difficultySource, "rv");

  const marks = calcQuestionXP({ rvDifficulty: 80, maximumMark: 12 });
  assert.equal(marks.markFactor, 1.5);
  assert.equal(marks.base, 120);

  const firstTry = calcQuestionXP({ rvDifficulty: 50, maximumMark: 4, understood: true, firstTry: true });
  assert.equal(firstTry.total, 75);

  const notUnderstood = calcQuestionXP({ rvDifficulty: 50, maximumMark: 4, understood: false, firstTry: false });
  assert.equal(notUnderstood.total, 25);

  const streaks = calcQuestionXP({
    rvDifficulty: 50,
    maximumMark: 4,
    understood: true,
    firstTry: true,
    questionStreak: 10,
    dayStreak: 10
  });
  assert.equal(streaks.multiplier, 3, "combined multiplier is capped at 3x");
  assert.equal(streaks.capped, true);
  assert.equal(streaks.total, 150);
});

test("calcQuestionXP falls back to the self rating, then to a floor", () => {
  const selfRated = calcQuestionXP({ rvDifficulty: null, selfRating: 3, maximumMark: 4 });
  assert.equal(selfRated.base, 60);
  assert.equal(selfRated.difficultySource, "self");

  const nothing = calcQuestionXP({ rvDifficulty: null, selfRating: null });
  assert.equal(nothing.base, 20);
  assert.equal(nothing.difficultySource, "default");

  const garbage = calcQuestionXP({ rvDifficulty: "abc", maximumMark: Number.NaN, selfRating: undefined });
  assert.ok(Number.isFinite(garbage.total));
  assert.ok(garbage.total >= 1);
});
