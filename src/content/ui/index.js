// Single entry point for every in-page surface the content script owns.
// Nothing here talks to chrome.storage, tracking/* or messaging — callers pass
// state in and get callbacks back.
import { attachStyles as attachStylesImpl, removeStyles } from "./styles.js";
import { renderBadge as renderBadgeImpl, removeBadge as removeBadgeImpl, pulseBadge } from "./badge.js";
import { queueToast, clearToasts } from "./toast.js";
import { queueRatingPopup as queueRatingPopupImpl, clearRatingPopups } from "./difficulty-popup.js";
import { showLevelUpOverlay, clearLevelUpOverlay } from "./levelup.js";
import { showWelcome as showWelcomeImpl, clearWelcome } from "./welcome/index.js";
import { playExtensionSound } from "../utils/audio.js";

export function attachStyles() {
  attachStylesImpl();
}

export function renderBadge() {
  renderBadgeImpl();
}

export function removeBadge() {
  removeBadgeImpl();
}

export function showWelcome(state, options = {}) {
  return showWelcomeImpl(state, options);
}

export function queueRatingPopup(entry) {
  queueRatingPopupImpl(entry);
}

function achievementToast(achievement) {
  queueToast({
    eyebrow: "Achievement unlocked",
    title: achievement.title || "Achievement unlocked",
    lede: achievement.description || "",
    accent: "violet",
    autoDismissMs: 4600
  });
}

function focusMilestoneToast(effects, state) {
  const minutes = Number(effects.focusMilestone?.minutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const blocks = Number(state?.focusMilestones) || 0;
  const metrics = [{ label: "Focus", value: `${minutes}m` }];
  if (blocks > 0) metrics.push({ label: "Blocks", value: String(blocks) });

  queueToast({
    eyebrow: "Focus milestone",
    title: `${minutes} minutes of focus`,
    lede: "Another block of real study time on Revision Village. Keep going.",
    metrics,
    accent: "amber",
    autoDismissMs: 4200
  });
}

function shieldToast(state) {
  const left = Number(state?.inventory?.questionStreakShields) || 0;
  queueToast({
    eyebrow: "Streak shield",
    title: "Question streak protected",
    lede: "A shield absorbed that miss — your question streak is still alive.",
    metrics: [
      { label: "Streak", value: String(Number(state?.questionStreak?.current) || 0) },
      { label: "Shields left", value: String(left) }
    ],
    accent: "teal",
    autoDismissMs: 4200
  });
}

function streakLostToast(state) {
  queueToast({
    eyebrow: "Question streak",
    title: "Streak reset",
    lede: "That one broke the run. Next first-try answer starts a new streak.",
    metrics: [{ label: "Best", value: String(Number(state?.questionStreak?.best) || 0) }],
    accent: "amber",
    autoDismissMs: 4200
  });
}

function levelUpToast(to) {
  queueToast({
    eyebrow: "Level up",
    title: `Level ${to} reached`,
    lede: "Your XP curve just ticked over. Braincells credited.",
    accent: "violet",
    autoDismissMs: 4200
  });
}

// One summary toast for a whole account sync. An import can unlock a dozen achievements
// at once, so individual achievement toasts are suppressed and only counted here.
function syncToast(effects) {
  const sync = effects.sync || {};
  const totalCompleted = Number(sync.totalCompleted) || 0;
  const revisitCount = Number(sync.revisitCount) || 0;
  const imported = Number(sync.imported) || 0;
  const quizCompleted = Number(sync.quizCompleted) || 0;
  const unlocked = Array.isArray(effects.achievements) ? effects.achievements.length : 0;

  const parts = [`${totalCompleted} question${totalCompleted === 1 ? "" : "s"} completed`];
  if (revisitCount > 0) parts.push(`${revisitCount} to revisit`);
  if (unlocked > 0) parts.push(`${unlocked} new achievement${unlocked === 1 ? "" : "s"}`);

  const metrics = [{ label: "Imported", value: String(imported) }];
  if (quizCompleted > 0) metrics.push({ label: "Quiz", value: String(quizCompleted) });
  if (revisitCount > 0) metrics.push({ label: "Revisit", value: String(revisitCount) });

  queueToast({
    eyebrow: "Account sync",
    title: "Synced with Revision Village",
    lede: `${parts.join(" · ")}.`,
    metrics,
    accent: "teal",
    autoDismissMs: 5200
  });
}

// Renders everything a reducer result asks for. Must never throw: a UI failure
// may not break the caller's persistence/bookkeeping path.
export function presentEffects(effects, state) {
  if (!effects) return;
  // A rating popup is queued right after this call; render on the next task so the
  // popup's toast gate is already active and toasts are not blurred behind it.
  if (effects.awaitRating) {
    setTimeout(() => renderEffects(effects, state), 0);
    return;
  }
  renderEffects(effects, state);
}

function renderEffects(effects, state) {
  // A sync reports its own summary; per-achievement toasts would bury the page.
  if (effects.sync) {
    try {
      syncToast(effects);
    } catch { /* toast rendering is best-effort */ }
    return;
  }

  try {
    const achievements = Array.isArray(effects.achievements) ? effects.achievements : [];
    for (const achievement of achievements) {
      if (achievement) achievementToast(achievement);
    }
  } catch { /* toast rendering is best-effort */ }

  try {
    if (effects.focusMilestone) focusMilestoneToast(effects, state);
  } catch { /* toast rendering is best-effort */ }

  try {
    if (effects.shieldUsed) shieldToast(state);
  } catch { /* toast rendering is best-effort */ }

  try {
    if (effects.questionStreakLost) {
      playExtensionSound("lost-streak.mp3", 0.5);
      streakLostToast(state);
    }
  } catch { /* audio/toast are best-effort */ }

  try {
    const levelUp = effects.levelUp;
    if (levelUp) {
      pulseBadge();
      playExtensionSound("levelup.mp3", 0.55);
      if (levelUp.overlay) {
        showLevelUpOverlay(levelUp.to, { from: levelUp.from });
      } else {
        levelUpToast(levelUp.to);
      }
    }
  } catch { /* overlay/audio are best-effort */ }
}

export function teardownUI() {
  clearRatingPopups();
  clearLevelUpOverlay();
  clearToasts();
  clearWelcome();
  removeBadgeImpl();
  removeStyles();
}
