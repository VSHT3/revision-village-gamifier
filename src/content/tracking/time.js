import { ACHIEVEMENT_INTERVAL_SECONDS } from "../constants.js";
import { getLeafPath } from "../utils/url.js";
import { saveState } from "../state/storage.js";
import { getMilestoneCount, renderAchievementPanel } from "../gamification/achievements.js";

export { getMilestoneCount };

export async function updateTimeSpent(state, elapsedMs, { force = false } = {}) {
  if (elapsedMs <= 0) return;

  const previousMilestoneCount = getMilestoneCount(state);
  state.timeSpentMs = (state.timeSpentMs ?? state.timeSpentSeconds * 1000 ?? 0) + elapsedMs;
  state.timeSpentSeconds = Math.floor(state.timeSpentMs / 1000);

  const leafPath = getLeafPath();
  if (leafPath) {
    state.pageTime = state.pageTime ?? {};
    state.pageTime[leafPath] = (state.pageTime[leafPath] ?? 0) + elapsedMs;
  }
  const currentMilestoneCount = getMilestoneCount(state);

  if (currentMilestoneCount > previousMilestoneCount) {
    const unlocked = state.achievements ?? [];
    for (let milestoneIndex = previousMilestoneCount + 1; milestoneIndex <= currentMilestoneCount; milestoneIndex += 1) {
      const milestoneSeconds = milestoneIndex * ACHIEVEMENT_INTERVAL_SECONDS;
      const achievementId = `focus-${milestoneSeconds}`;
      if (!unlocked.some((achievement) => achievement.id === achievementId)) {
        unlocked.push({
          id: achievementId,
          type: "focus-milestone",
          title: `${milestoneSeconds / 60}-minute focus`,
          unlockedAt: new Date().toISOString()
        });
        renderAchievementPanel(milestoneSeconds);
      }
    }
    state.achievements = unlocked;
  }

  if (force || elapsedMs >= 1000 || state.timeSpentSeconds > 0) {
    const saved = await saveState(state);
    if (!saved) return false;
  }

  return true;
}
