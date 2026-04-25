export function updateStreak(state) {
  const today = new Date().toDateString();
  const lastDate = state.streak?.lastStreakDate;
  if (lastDate === today) return;
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  const current = lastDate === yesterday ? (state.streak?.currentStreak ?? 0) + 1 : 1;
  const longest = Math.max(current, state.streak?.longestStreak ?? 0);
  state.streak = { currentStreak: current, lastStreakDate: today, longestStreak: longest };
}
