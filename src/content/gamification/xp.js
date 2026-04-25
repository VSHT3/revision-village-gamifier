import { MAX_LEVEL } from "../constants.js";
import { onLevelUp } from "./levelup.js";

export function xpForLevel(level) {
  // Each level needs 100 + (level-1)*20 XP. Level 1→2 = 100, Level 10→11 = 280, Level 49→50 = 1060.
  return 100 + (level - 1) * 20;
}

export function calcXP(difficulty, understood, firstTry, streak = 0) {
  let xp = Math.round(difficulty * 20);
  if (firstTry) xp = Math.round(xp * 1.5);
  if (!understood) xp = Math.floor(xp / 2);
  xp = Math.max(1, xp);
  const multiplier = 1 + streak * 0.1;
  return { base: xp, multiplier, total: Math.round(xp * multiplier) };
}

export function isMaxXP(difficulty, understood, firstTry) {
  return difficulty === 5 && understood && firstTry;
}

export async function awardXP(xp, state) {
  const progression = state.progression ?? { level: 1, xp: 0, progressPercent: 0 };
  let totalXP = (progression.xp ?? 0) + xp;
  let level = progression.level ?? 1;
  const previousLevel = level;

  while (level < MAX_LEVEL) {
    const needed = xpForLevel(level);
    if (totalXP < needed) break;
    totalXP -= needed;
    level += 1;
  }
  if (level >= MAX_LEVEL) totalXP = Math.min(totalXP, xpForLevel(MAX_LEVEL) - 1);

  state.progression = {
    level,
    xp: totalXP,
    progressPercent: Math.round((totalXP / xpForLevel(level)) * 100)
  };

  if (level > previousLevel) {
    onLevelUp(previousLevel, level, state);
  }
}

export async function saveDifficultyRating(questionKey, { rating, understood, firstTry, xp }, state, saveStateFn) {
  state.questionDifficulty = state.questionDifficulty ?? {};
  state.questionDifficulty[questionKey] = { rating, understood, firstTry, xp, ratedAt: new Date().toISOString() };
  await awardXP(xp, state);
  return saveStateFn(state);
}
