window.RVPopupViews = window.RVPopupViews || {};

const ACHIEVEMENT_GROUPS = [
  { id: "questions", label: "Questions", tier: "bronze" },
  { id: "hard", label: "Hard Questions", tier: "gold" },
  { id: "nocalc", label: "No Calculator", tier: "silver" },
  { id: "qstreak", label: "Question Streak", tier: "silver" },
  { id: "streak", label: "Daily Streak", tier: "gold" },
  { id: "goal", label: "Daily Goals", tier: "bronze" },
  { id: "skill", label: "Mastery", tier: "platinum" },
  { id: "level", label: "Levels", tier: "onyx" }
];

/**
 * Progress counters MUST use the same metrics the catalog's own unlock tests use
 * (src/core/achievements.js computeStats), otherwise a card can read N/N with a
 * full bar while still showing Locked.
 */
function getStats(state) {
  if (typeof window.RVCore?.computeStats === "function") {
    return window.RVCore.computeStats(state ?? {});
  }
  return null;
}

function getEntryProgress(stats, entry) {
  if (!stats) return null;
  switch (entry.id) {
    case "goal-1":
      return stats.goalDays;
    case "goal-7":
      return stats.goalStreak;
    default:
      break;
  }
  switch (entry.group || entry.type) {
    case "questions":
      return stats.questions;
    case "hard":
      return stats.hardCompleted;
    case "nocalc":
      return stats.noCalcCompleted;
    case "qstreak":
      return stats.questionStreakBest;
    case "streak":
      return stats.dayStreak;
    case "level":
      return stats.level;
    case "skill":
      return stats.skillCompleted ? 1 : 0;
    default:
      return null;
  }
}

window.RVPopupViews.achievements = function renderAchievementsView(state) {
  const {
    escapeHtml,
    formatDate,
    getAchievementCatalog,
    getUnlockedAchievementMap,
    getFocusMilestones,
    FOCUS_MILESTONE_SECONDS
  } = window.RVPopupState;

  const catalog = getAchievementCatalog();
  const unlocked = getUnlockedAchievementMap(state);
  const focusMilestones = getFocusMilestones(state);
  const focusMinutes = Math.round((FOCUS_MILESTONE_SECONDS / 60) * focusMilestones);
  const stats = getStats(state);

  const byGroup = new Map();
  for (const entry of catalog) {
    const groupId = entry.group || entry.type || "other";
    if (!byGroup.has(groupId)) byGroup.set(groupId, []);
    byGroup.get(groupId).push(entry);
  }

  const orderedGroups = [
    ...ACHIEVEMENT_GROUPS.filter((group) => byGroup.has(group.id)),
    ...[...byGroup.keys()]
      .filter((id) => !ACHIEVEMENT_GROUPS.some((group) => group.id === id))
      .map((id) => ({ id, label: id, tier: "bronze" }))
  ];

  const sections = orderedGroups.map((group) => {
    const entries = [...byGroup.get(group.id)].sort(
      (left, right) => (Number(left.threshold) || 0) - (Number(right.threshold) || 0)
    );

    const cards = entries.map((entry) => {
      const unlockedEntry = unlocked.get(entry.id);
      const threshold = Number(entry.threshold) || 0;
      const current = getEntryProgress(stats, entry);
      const hasProgress = current !== null && Number.isFinite(current);
      // Metric already meets the threshold but the unlock has not been recorded yet
      // (it lands on the next tracked event), so never claim "Locked" at N/N.
      const pending = !unlockedEntry && hasProgress && threshold > 0 && current >= threshold;
      const percent = unlockedEntry || pending
        ? 100
        : (threshold > 0 && hasProgress
          ? Math.max(0, Math.min(100, Math.round((current / threshold) * 100)))
          : 0);

      return `
        <article class="badge-card badge-card--${group.tier} ${unlockedEntry ? "badge-card--unlocked" : "badge-card--locked"}">
          <span class="badge-card__eyebrow">${escapeHtml(group.label)}</span>
          <span class="badge-card__title">${escapeHtml(entry.title ?? entry.id)}</span>
          <span class="badge-card__meta">${escapeHtml(entry.description ?? "")}</span>
          <div class="badge-card__status">
            <strong>${unlockedEntry ? "Unlocked" : (pending ? "Pending" : "Locked")}</strong>
            <span>${unlockedEntry
              ? escapeHtml(formatDate(unlockedEntry.unlockedAt))
              : (threshold > 0 && hasProgress ? `${current} / ${threshold}` : "—")}</span>
          </div>
          <div class="badge-card__progress" aria-hidden="true">
            <span style="width:${percent}%"></span>
          </div>
        </article>
      `;
    }).join("");

    return `
      <section class="section-stack" aria-label="${escapeHtml(group.label)} achievements">
        <p class="eyebrow">${escapeHtml(group.label)}</p>
        <div class="badge-list">${cards}</div>
      </section>
    `;
  }).join("");

  const unlockedCount = unlocked.size;
  const totalCount = catalog.length;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Progress</p>
        <h1>Achievements</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Achievements">
      <div class="stats">
        <article class="stat stat--highlight">
          <span class="label">Unlocked</span>
          <strong>${unlockedCount}${totalCount > 0 ? ` / ${totalCount}` : ""}</strong>
        </article>
        <article class="stat">
          <span class="label">Focus</span>
          <strong>${focusMilestones}</strong>
          <span class="stat__sub">${focusMinutes}m focused</span>
        </article>
      </div>

      <p class="status">Focus milestones are counted every ${Math.round(FOCUS_MILESTONE_SECONDS / 60)} minutes of tracked study and are not stored as badges.</p>

      ${totalCount === 0
        ? `<article class="badge-card">
            <span class="badge-card__title">Catalog unavailable</span>
            <span class="badge-card__meta">The shared core did not expose an achievement catalog.</span>
          </article>`
        : sections}
    </section>
  `;
};
