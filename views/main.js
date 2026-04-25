window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.main = function renderMainView(state, opts) {
  const {
    formatTime,
    getNormalizedPageTime,
    getSectionTime,
    getCurrentPageQuestionProgress,
    formatPathLabel,
    getLevelInfo,
    getProfileName,
    getBraincells,
    getQuestionStreakShields,
    getActiveTitle,
    getTitleTier
  } = window.RVPopupState;
  const isDisabled = opts?.isDisabled ?? false;
  const timeSpent = formatTime(state?.timeSpentSeconds ?? 0);
  const achievements = state?.achievements ?? [];
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const qbSeconds = getSectionTime(pageTime, "questionbank");
  const fcSeconds = getSectionTime(pageTime, "flashcards");
  const levelInfo = getLevelInfo(state);
  const profileName = getProfileName(state);
  const braincells = getBraincells(state);
  const currentQuestionProgress = getCurrentPageQuestionProgress(state);
  const questionLabel = currentQuestionProgress
    ? `${currentQuestionProgress.completed} / ${currentQuestionProgress.total}`
    : "—";
  const questionMeta = currentQuestionProgress
    ? formatPathLabel(currentQuestionProgress.path)
    : "No current page tracked";
  const activeTitle = getActiveTitle(state, levelInfo);
  const titleTier = getTitleTier(activeTitle);
  const currentStreak = state?.streak?.currentStreak ?? 0;
  const streakLabel = currentStreak > 0 ? `${currentStreak}d` : "—";
  const questionStreak = state?.questionStreak?.current ?? 0;
  const questionStreakLabel = questionStreak > 0 ? `${questionStreak}` : "—";
  const questionStreakShields = getQuestionStreakShields(state);
  const questionStreakMult = questionStreak > 0 ? `${(1 + questionStreak * 0.1).toFixed(1)}x XP` : "First try = streak";
  const questionStreakTitle = `${questionStreakMult}${questionStreakShields > 0 ? ` · ${questionStreakShields} shield${questionStreakShields === 1 ? "" : "s"}` : ""}`;

  return `
    <header class="topbar">
      <div>
        <h1>Progress Gamifier</h1>
        <p class="topbar__lede">Track study time, streaks, ranks, skills, and achievements in one place.</p>
      </div>
      <span class="sync-pill${isDisabled ? " sync-pill--inactive" : ""}" id="sync-state" data-action="toggle-disabled" title="${isDisabled ? "Click to enable" : "Click to disable"}"><span class="sync-pill__dot"></span>${isDisabled ? "Inactive" : (state ? "Active" : "Waiting")}</span>
    </header>

    <section class="view view--active" aria-label="Main menu">
      <section class="level-hero" aria-label="Progress overview">
        <div class="level-hero__halo"></div>
        <div class="level-hero__header">
          <h2 class="level-hero__title level-hero__title--${titleTier}">${profileName ? `<span class="level-hero__profile-prefix">${profileName},</span>` : ""}<span class="level-hero__title-name">${activeTitle}</span></h2>
        </div>

        <div class="level-progress">
          <div class="level-progress__track" aria-hidden="true">
            <span class="level-progress__fill" data-target="${levelInfo.progressPercent}" style="width:0%"></span>
          </div>
          <div class="level-progress__meta">
            <strong>${levelInfo.progressPercent}%</strong>
          </div>
        </div>

        <div class="level-hero__footer">
          <div class="level-chip level-chip--muted">
            <span class="level-chip__label">Braincells</span>
            <strong id="braincells-balance">${braincells} BC</strong>
          </div>
          <div class="level-badge">
            <span class="level-badge__label">Level</span>
            <strong class="level-badge__value">${levelInfo.level}</strong>
          </div>
        </div>
      </section>

      <div class="stats" aria-label="Current stats">
        ${levelInfo.level >= 5
          ? `<article class="stat stat--highlight stat--clickable" data-route="time-spent" role="button" tabindex="0">
          <span class="label">Time ›</span>
          <strong id="time-spent">${timeSpent}</strong>
        </article>`
          : `<article class="stat stat--locked" title="Unlocks at Level 5">
          <span class="label">Time 🔒</span>
          <strong id="time-spent">${timeSpent}</strong>
        </article>`
        }
        <article class="stat">
          <span class="label">Badges</span>
          <strong id="achievement-count">${achievements.length}</strong>
        </article>
        <article class="stat" title="${currentStreak > 0 ? `+${(currentStreak * 0.1).toFixed(1)}x XP multiplier` : "Complete questions daily to build streak"}">
          <span class="label">Streak</span>
          <strong id="streak-count">${streakLabel}</strong>
        </article>
        <article class="stat" id="question-streak-stat" title="${questionStreakTitle}">
          <span class="label">Qn Streak</span>
          <strong id="question-streak-count">${questionStreakLabel}</strong>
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
          </span>
        </button>
        <div class="menu-row">
          <button class="menu-item menu-item--compact" type="button" data-action="open-shop">
            <strong>Shop</strong>
            <span class="menu-item__chevron">↗</span>
          </button>
          <button class="menu-item menu-item--compact" type="button" data-action="open-options">
            <strong>Settings</strong>
            <span class="menu-item__chevron">↗</span>
          </button>
        </div>
      </nav>
    </section>
  `;
};
