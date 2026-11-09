import { dayDiff } from "./dates.js";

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

export const ACHIEVEMENTS = [
  questionAchievement(1, "First blood", "Complete your first Revision Village question."),
  questionAchievement(10, "Warming up", "Complete 10 questions."),
  questionAchievement(50, "Half century", "Complete 50 questions."),
  questionAchievement(100, "Century", "Complete 100 questions."),
  questionAchievement(250, "Grinder", "Complete 250 questions."),
  questionAchievement(500, "Machine", "Complete 500 questions."),
  questionAchievement(1000, "Legend", "Complete 1000 questions."),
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

const BY_ID = new Map(ACHIEVEMENTS.map((entry) => [entry.id, entry]));

export function achievementById(id) {
  return BY_ID.get(id) ?? null;
}

/** Longest run of consecutive calendar days whose question count met the daily goal. */
function longestGoalStreak(daily, dailyGoal) {
  const days = Object.keys(daily)
    .filter((key) => (daily[key]?.questions ?? 0) >= dailyGoal)
    .sort();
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

export function computeStats(state) {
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

/**
 * Newly unlocked achievements for `state`. Already-unlocked ids (in
 * state.achievements) are never returned again, so each unlocks exactly once.
 */
export function evaluateAchievements(nextState, now = Date.now()) {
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
