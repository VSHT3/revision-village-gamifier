window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.main = function renderMainView(state) {
  const timeSpent = window.RVPopupState.formatTime(state?.timeSpentSeconds ?? 0);
  const achievements = state?.achievements ?? [];
  const timeBadgeCount = window.RVPopupState.getTimeAchievements(state).length;
  const pageTime = state?.pageTime ?? {};
  const qbSeconds = window.RVPopupState.getSectionTime(pageTime, "questionbank");
  const fcSeconds = window.RVPopupState.getSectionTime(pageTime, "flashcards");

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Revision Village</p>
        <h1>Progress Gamifier</h1>
      </div>
      <span class="sync-pill" id="sync-state">${state ? "Synced" : "Waiting"}</span>
    </header>

    <section class="view view--active" aria-label="Main menu">
      <p class="lede">Track study time, streaks, ranks, skills, and achievements in one place.</p>

      <div class="stats" aria-label="Current stats">
        <article class="stat">
          <span class="label">Pages</span>
          <strong id="visited-pages">${state?.visitedPages ?? 0}</strong>
        </article>
        <article class="stat stat--highlight stat--clickable" data-route="time-spent" role="button" tabindex="0">
          <span class="label">Time ›</span>
          <strong id="time-spent">${timeSpent}</strong>
        </article>
        <article class="stat">
          <span class="label">Badges</span>
          <strong id="achievement-count">${achievements.length}</strong>
        </article>
        <article class="stat">
          <span class="label">Qn Bank</span>
          <strong>${window.RVPopupState.formatTime(qbSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Flashcards</span>
          <strong>${window.RVPopupState.formatTime(fcSeconds)}</strong>
        </article>
      </div>

      <nav class="menu" aria-label="Main menu">
        <button class="menu-item" type="button" data-route="achievements">
          <span>
            <strong>Achievements</strong>
            <em>${timeBadgeCount} time badge${timeBadgeCount === 1 ? "" : "s"} unlocked</em>
          </span>
        </button>
      </nav>

      <p class="status" id="status-message">
        ${state ? `Synced from Revision Village. Last seen: ${state.lastSeenAt ? new Date(state.lastSeenAt).toLocaleString() : "unknown"}.` : "No Revision Village activity has been recorded yet."}
      </p>
    </section>
  `;
};
