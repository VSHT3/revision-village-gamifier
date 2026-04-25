import { ACHIEVEMENT_INTERVAL_SECONDS } from "../constants.js";
import { buildGlassToast, mountGlassToast } from "../ui/toast.js";
import { isDifficultyPopupActive } from "../ui/difficulty-popup.js";

let achievementToastQueue = [];
let achievementToastActive = false;

export function getMilestoneCount(state) {
  return Math.floor((state.timeSpentSeconds ?? 0) / ACHIEVEMENT_INTERVAL_SECONDS);
}

export function renderAchievementPanel(milestoneSeconds) {
  achievementToastQueue.push(milestoneSeconds);
  pumpAchievementToastQueue();
}

export function pumpAchievementToastQueue() {
  if (achievementToastActive || isDifficultyPopupActive() || achievementToastQueue.length === 0) return;

  const milestoneSeconds = achievementToastQueue.shift();
  const milestoneMinutes = milestoneSeconds / 60;
  const panel = buildGlassToast({
    id: `rv-achievement-panel-${milestoneSeconds}`,
    eyebrow: "Achievement unlocked",
    title: "Focus milestone unlocked",
    lede: `You just spent ${milestoneMinutes} minutes on Revision Village. Keep the streak going.`,
    metrics: [
      { label: "Focus", value: `${milestoneMinutes}m` },
      { label: "Reward", value: "+1" },
      { label: "Tier", value: "Bronze" }
    ],
    accent: "amber"
  });

  if (!panel) return;
  achievementToastActive = true;
  mountGlassToast(panel, {
    autoDismissMs: 4200,
    onDismiss: () => {
      achievementToastActive = false;
      pumpAchievementToastQueue();
    }
  });
}
