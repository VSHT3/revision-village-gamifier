import { MAX_LEVEL, MAX_XP_MULTIPLIER } from "./constants.js";

const RANKS = [
  { id: "bronze", name: "Bronze", minLevel: 1 },
  { id: "silver", name: "Silver", minLevel: 10 },
  { id: "gold", name: "Gold", minLevel: 20 },
  { id: "platinum", name: "Platinum", minLevel: 30 },
  { id: "diamond", name: "Diamond", minLevel: 40 },
  { id: "grandmaster", name: "Grandmaster", minLevel: 50 }
];

export { RANKS };

function finite(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/** XP required to go from `level` to `level + 1`. L1→2 = 100, L49→50 = 1060. */
export function xpForLevel(level) {
  const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
  return 100 + (safe - 1) * 20;
}

/** Total XP required to reach `level` from zero. */
export function totalXpForLevel(level) {
  const safe = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(level, 1))));
  let total = 0;
  for (let current = 1; current < safe; current += 1) total += xpForLevel(current);
  return total;
}

/**
 * Derives { level, xp, progressPercent, totalXp } from a lifetime XP total.
 * At MAX_LEVEL the remaining XP is capped one point below the next-level cost
 * and progressPercent is reported as 100 (the bar is full, not stuck).
 */
export function levelFromTotal(totalXpInput) {
  const totalXp = Math.max(0, Math.round(finite(totalXpInput, 0)));
  let level = 1;
  let remaining = totalXp;
  while (level < MAX_LEVEL) {
    const needed = xpForLevel(level);
    if (remaining < needed) break;
    remaining -= needed;
    level += 1;
  }
  if (level >= MAX_LEVEL) {
    level = MAX_LEVEL;
    remaining = Math.min(remaining, xpForLevel(MAX_LEVEL) - 1);
    return { level, xp: remaining, progressPercent: 100, totalXp };
  }
  const needed = xpForLevel(level);
  const progressPercent = Math.max(0, Math.min(100, Math.round((remaining / needed) * 100)));
  return { level, xp: remaining, progressPercent, totalXp };
}

/**
 * Adds `xp` to a progression object. Pure: returns a new progression plus the
 * number of whole levels gained (0 when capped at MAX_LEVEL).
 */
export function applyXP(progression, xp) {
  const source = progression ?? {};
  const previousLevel = Math.min(MAX_LEVEL, Math.max(1, Math.floor(finite(source.level, 1))));
  const storedTotal = finite(source.totalXp, NaN);
  const baseTotal = Number.isFinite(storedTotal) && storedTotal >= 0
    ? Math.round(storedTotal)
    : totalXpForLevel(previousLevel) + Math.max(0, Math.round(finite(source.xp, 0)));
  const gained = Math.max(0, Math.round(finite(xp, 0)));
  const next = levelFromTotal(baseTotal + gained);
  return { progression: next, levelsGained: Math.max(0, next.level - previousLevel) };
}

export function rankForLevel(level) {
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

/**
 * XP for one question.
 *
 * base = round(difficultyPoints * markFactor), then clamped to >= 1.
 *   difficultyPoints — Revision Village publishes `difficulty.value` on a 0-100 scale
 *     (easy 25-45, medium 50-70, hard 75-85), which already sits on the same scale the
 *     v1 self-rating produced (rating 0-5 * 20), so it is used directly. When RV has no
 *     difficulty (null) the student's self rating 0-5 is scaled by 20; with neither,
 *     a conservative 20 points is used.
 *   markFactor = clamp(0.75 + maximumMark / 16, 0.75, 1.5) — a 4-mark question (the RV
 *     median) is neutral (1.0), a 1-mark question 0.81, a 12+ mark question caps at 1.5.
 *     Unknown maximumMark => 1.0.
 *
 * multipliers (applied to base, product capped at MAX_XP_MULTIPLIER):
 *   firstTry === true      -> 1.5
 *   understood === false   -> 0.5 (halves)
 *   questionStreak         -> 1 + 0.1 * streak
 *   dayStreak              -> 1 + 0.1 * streak
 * Unknown (null) understood/firstTry are neutral, so a bare completion scores `base`.
 */
export function calcQuestionXP({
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
  const markFactor = Number.isFinite(mark) && mark > 0
    ? Math.min(1.5, Math.max(0.75, 0.75 + mark / 16))
    : 1;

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
