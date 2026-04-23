window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.main = function renderMainView(state) {
  const {
    formatTime,
    getTimeAchievements,
    getNormalizedPageTime,
    getSectionTime,
    getCurrentPageQuestionProgress,
    formatPathLabel,
    getLevelInfo,
    getProfileName
  } = window.RVPopupState;
  const timeSpent = formatTime(state?.timeSpentSeconds ?? 0);
  const achievements = state?.achievements ?? [];
  const timeBadgeCount = getTimeAchievements(state).length;
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const qbSeconds = getSectionTime(pageTime, "questionbank");
  const fcSeconds = getSectionTime(pageTime, "flashcards");
  const levelInfo = getLevelInfo(state);
  const profileName = getProfileName(state);
  const currentQuestionProgress = getCurrentPageQuestionProgress(state);
  const questionLabel = currentQuestionProgress
    ? `${currentQuestionProgress.completed} / ${currentQuestionProgress.total}`
    : "0 / 0";
  const questionMeta = currentQuestionProgress
    ? formatPathLabel(currentQuestionProgress.path)
    : "No current page tracked";
  const heroTitle = profileName
    ? `${profileName}, ${levelInfo.title}`
    : levelInfo.title;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Revision Village</p>
        <h1>Progress Gamifier</h1>
      </div>
      <span class="sync-pill" id="sync-state">${state ? "Synced" : "Waiting"}</span>
    </header>

    <section class="view view--active" aria-label="Main menu">
      <section class="level-hero" aria-label="Progress overview">
        <div class="level-hero__halo"></div>
        <div class="level-hero__header">
          <div>
            <p class="eyebrow">Current Rank</p>
            <h2>${heroTitle}</h2>
          </div>
          <div class="level-badge">
            <span class="level-badge__label">Level</span>
            <strong class="level-badge__value">${levelInfo.level}</strong>
          </div>
        </div>

        <div class="level-progress">
          <div class="level-progress__track" aria-hidden="true">
            <span class="level-progress__fill" style="width:${levelInfo.progressPercent}%"></span>
          </div>
          <div class="level-progress__meta">
            <span>Progression logic pending</span>
            <strong>${levelInfo.progressPercent}%</strong>
          </div>
        </div>

        <div class="level-hero__footer">
          <div class="level-chip level-chip--muted">
            <span class="level-chip__label">Next Title</span>
            <strong>${levelInfo.nextTitleLevel ? `Lvl ${levelInfo.nextTitleLevel} · ${levelInfo.nextTitle}` : levelInfo.nextTitle}</strong>
          </div>
        </div>
      </section>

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
          <strong>${formatTime(qbSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Flashcards</span>
          <strong>${formatTime(fcSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Questions</span>
          <strong id="question-progress">${questionLabel}</strong>
        </article>
      </div>

      <p class="status" id="question-page-label">Current page: ${questionMeta}</p>

      <nav class="menu" aria-label="Main menu">
        <button class="menu-item" type="button" data-route="achievements">
          <span>
            <strong>Achievements</strong>
            <em>${timeBadgeCount} time badge${timeBadgeCount === 1 ? "" : "s"} unlocked</em>
          </span>
        </button>
        <button class="menu-item" type="button" data-action="open-options">
          <span>
            <strong>Settings</strong>
            <em>${profileName ? `Name set to ${profileName}` : "Choose your display name"} · Opens a full settings page</em>
          </span>
          <span class="menu-item__chevron">↗</span>
        </button>
      </nav>

      <p class="status" id="status-message">
        ${state ? `Synced from Revision Village. Last seen: ${state.lastSeenAt ? new Date(state.lastSeenAt).toLocaleString() : "unknown"}.` : "No Revision Village activity has been recorded yet."}
      </p>
    </section>
  `;
};
