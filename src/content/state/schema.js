export function defaultState() {
  return {
    version: 1,
    profile: {
      name: null
    },
    visitedPages: 0,
    timeSpentMs: 0,
    timeSpentSeconds: 0,
    achievements: [],
    ranks: [],
    skills: [],
    pageTime: {},
    currentPagePath: null,
    currentQuestionPagePath: null,
    pageQuestionProgress: {},
    questionDifficulty: {},
    progression: { level: 1, xp: 0, progressPercent: 0 },
    streak: { currentStreak: 0, lastStreakDate: null, longestStreak: 0 }
  };
}

export function normalizeState(snapshot) {
  const base = defaultState();
  const source = snapshot ?? {};

  return {
    ...base,
    ...source,
    profile: {
      ...base.profile,
      ...(source.profile ?? {})
    },
    achievements: [...(source.achievements ?? [])],
    ranks: [...(source.ranks ?? [])],
    skills: [...(source.skills ?? [])],
    pageTime: { ...(source.pageTime ?? {}) },
    pageQuestionProgress: { ...(source.pageQuestionProgress ?? {}) },
    questionDifficulty: { ...(source.questionDifficulty ?? {}) },
    streak: { ...{ currentStreak: 0, lastStreakDate: null, longestStreak: 0 }, ...(source.streak ?? {}) }
  };
}

export function syncStateInPlace(target, snapshot) {
  const nextState = normalizeState(snapshot);

  for (const key of Object.keys(target)) {
    delete target[key];
  }

  Object.assign(target, nextState);
  return target;
}
