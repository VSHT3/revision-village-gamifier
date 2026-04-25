import { MAX_LEVEL } from "../constants.js";
import { onLevelUp } from "./levelup.js";
import { playExtensionSound } from "../utils/audio.js";

export function xpForLevel(level) {
  // Each level needs 100 + (level-1)*20 XP. Level 1→2 = 100, Level 10→11 = 280, Level 49→50 = 1060.
  return 100 + (level - 1) * 20;
}

export function calcXP(difficulty, understood, firstTry, questionStreak = 0, dayStreak = 0) {
  let base = Math.round(difficulty * 20);
  if (firstTry) base = Math.round(base * 1.5);
  if (!understood) base = Math.floor(base / 2);
  base = Math.max(1, base);
  const dayStreakMult = 1 + dayStreak * 0.1;
  const questionStreakMult = 1 + questionStreak * 0.1;
  const total = Math.round(base * dayStreakMult * questionStreakMult);
  return { base, dayStreakMult, questionStreakMult, total, questionStreak, dayStreak };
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
    const levelsGained = level - previousLevel;
    state.economy = state.economy ?? { braincells: 0 };
    state.economy.braincells = Math.max(0, Number(state.economy.braincells) || 0) + levelsGained;
    onLevelUp(previousLevel, level, state);
  }
}

export async function saveDifficultyRating(questionKey, { rating, understood, firstTry, xp }, state, saveStateFn) {
  state.questionDifficulty = state.questionDifficulty ?? {};
  state.questionDifficulty[questionKey] = { rating, understood, firstTry, xp, ratedAt: new Date().toISOString() };

  state.questionStreak = state.questionStreak ?? { current: 0 };
  state.inventory = state.inventory ?? { questionStreakShields: 0 };
  if (firstTry) {
    state.questionStreak.current += 1;
  } else if ((state.questionStreak.current ?? 0) > 0 && (state.inventory.questionStreakShields ?? 0) > 0) {
    state.inventory.questionStreakShields -= 1;
    state.questionStreak.protectedAt = new Date().toISOString();
  } else {
    state.questionStreak.current = 0;
    playExtensionSound("lost streak.mp3", 0.5);
  }

  await awardXP(xp, state);
  return saveStateFn(state);
}
