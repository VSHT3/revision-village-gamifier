window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.main = function renderMainView(state, opts) {
  const {
    escapeHtml,
    formatTime,
    getNormalizedPageTime,
    getSectionTime,
    getCurrentPageQuestionProgress,
    getLevelInfo,
    getProfileName,
    getBraincells,
    getQuestionStreakShields,
    getActiveTitle,
    getDailyProgress,
    getFocusMilestones,
    getRvSync
  } = window.RVPopupState;

  const isDisabled = opts?.isDisabled ?? false;
  const levelInfo = getLevelInfo(state);
  const profileName = getProfileName(state);
  const activeTitle = getActiveTitle(state, levelInfo);
  const braincells = getBraincells(state);
  const daily = getDailyProgress(state);
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const qbSeconds = getSectionTime(pageTime, "questionbank");
  const totalQuestions = Object.keys(state?.questions ?? {}).length;
  const focusMilestones = getFocusMilestones(state);
  const rvSync = getRvSync(state);

  const currentProgress = getCurrentPageQuestionProgress(state);
  const questionLabel = currentProgress ? `${currentProgress.completed} / ${currentProgress.total}` : "—";
  const questionMeta = currentProgress ? currentProgress.label : "No tracked page yet";

  const dayStreak = Math.max(0, Math.floor(Number(state?.streak?.currentStreak) || 0));
  const longestStreak = Math.max(0, Math.floor(Number(state?.streak?.longestStreak) || 0));
  const questionStreak = Math.max(0, Math.floor(Number(state?.questionStreak?.current) || 0));
  const bestQuestionStreak = Math.max(0, Math.floor(Number(state?.questionStreak?.best) || 0));
  const shields = getQuestionStreakShields(state);

  const questionStreakMult = questionStreak > 0
    ? `${(1 + questionStreak * 0.1).toFixed(1)}x XP`
    : "First-try answers build this streak";
  const questionStreakTitle = `${questionStreakMult}${shields > 0 ? ` · ${shields} shield${shields === 1 ? "" : "s"}` : ""}`;
  const dayStreakTitle = dayStreak > 0
    ? `+${(dayStreak * 0.05).toFixed(2)}x XP · best ${longestStreak}d`
    : "Complete a question each day to build this streak";

  const rankLine = levelInfo.rank.nextName
    ? `${levelInfo.levelsToNextRank} level${levelInfo.levelsToNextRank === 1 ? "" : "s"} to ${levelInfo.rank.nextName}`
    : "Top rank reached";

  const isFirstRun = !state || (totalQuestions === 0 && (state.timeSpentMs ?? 0) === 0 && (state.visitedPages ?? 0) === 0);

  const timeTile = levelInfo.level >= 5
    ? `<button class="stat stat--highlight stat--clickable" type="button" data-route="time-spent">
        <span class="label">Time ›</span>
        <strong id="time-spent">${formatTime(state?.timeSpentSeconds ?? 0)}</strong>
      </button>`
    : `<article class="stat stat--locked" title="Unlocks at Level 5">
        <span class="label">Time 🔒</span>
        <strong id="time-spent">${formatTime(state?.timeSpentSeconds ?? 0)}</strong>
      </article>`;

  return `
    <header class="topbar">
      <div>
        <h1>Progress Gamifier</h1>
        <p class="topbar__lede">Study time, streaks, ranks, skills and achievements for Revision Village.</p>
      </div>
      <span class="sync-pill${isDisabled ? " sync-pill--inactive" : ""}" id="sync-state" data-action="toggle-disabled" role="button" tabindex="0" title="${isDisabled ? "Click to enable tracking" : "Click to pause tracking"}"><span class="sync-pill__dot"></span>${isDisabled ? "Inactive" : (state ? "Active" : "Waiting")}</span>
    </header>

    <section class="view view--active" aria-label="Main menu">
      <section class="level-hero" aria-label="Progress overview">
        <div class="level-hero__halo"></div>
        <div class="level-hero__header">
          <h2 class="level-hero__title level-hero__title--${levelInfo.rankTier}">${profileName ? `<span class="level-hero__profile-prefix" id="hero-profile">${escapeHtml(profileName)},</span>` : ""}<span class="level-hero__title-name" id="hero-title">${escapeHtml(activeTitle)}</span></h2>
        </div>

        <div class="level-progress">
          <div class="level-progress__track" aria-hidden="true">
            <span class="level-progress__fill" data-target="${levelInfo.progressPercent}" style="width:0%"></span>
          </div>
          <div class="level-progress__meta">
            <span>${levelInfo.atMax ? "Max level" : `${levelInfo.xp} / ${levelInfo.xpForNextLevel} XP`}</span>
            <strong id="level-progress-pct">${levelInfo.progressPercent}%</strong>
          </div>
        </div>

        <div class="rank-strip" aria-label="Rank progress">
          <div class="rank-strip__head">
            <span class="rank-chip rank-chip--${levelInfo.rankTier}" id="rank-name">${escapeHtml(levelInfo.rank.name)}</span>
            <span class="rank-strip__next" id="rank-next-label">${escapeHtml(rankLine)}</span>
          </div>
          <div class="rank-strip__track" aria-hidden="true">
            <span class="rank-strip__fill" id="rank-progress-fill" style="width:${levelInfo.rankPercent}%"></span>
          </div>
        </div>

        <div class="level-hero__footer">
          <div class="level-chip level-chip--muted">
            <span class="level-chip__label">Braincells</span>
            <strong id="braincells-balance">${braincells} BC</strong>
          </div>
          <div class="level-badge">
            <span class="level-badge__label">Level</span>
            <strong class="level-badge__value" id="level-value">${levelInfo.level}</strong>
          </div>
        </div>
      </section>

      <section class="daily-goal" aria-label="Daily goal">
        <div class="daily-goal__ring" id="daily-ring" style="--ring-percent:${daily.percent}" role="img" aria-label="${daily.questions} of ${daily.goal} questions today">
          <span class="daily-goal__ring-value" id="daily-ring-value">${daily.questions}<small>/${daily.goal}</small></span>
        </div>
        <div class="daily-goal__body">
          <p class="eyebrow">Today</p>
          <strong id="daily-goal-text">${daily.met ? "Daily goal complete" : `${Math.max(0, daily.goal - daily.questions)} question${daily.goal - daily.questions === 1 ? "" : "s"} to go`}</strong>
          <p class="status" id="daily-goal-meta">${daily.xp} XP · ${formatTime(daily.timeSeconds)} today · <span id="daily-streak-count">${dayStreak}</span> day streak</p>
        </div>
      </section>

      <div class="stats" aria-label="Current stats">
        ${timeTile}
        <article class="stat">
          <span class="label">Badges</span>
          <strong id="achievement-count">${state?.achievements?.length ?? 0}</strong>
        </article>
        <article class="stat" id="streak-stat" title="${escapeHtml(dayStreakTitle)}">
          <span class="label">Day Streak</span>
          <strong id="streak-count">${dayStreak > 0 ? `${dayStreak}d` : "—"}</strong>
        </article>
        <article class="stat" id="question-streak-stat" title="${escapeHtml(questionStreakTitle)}">
          <span class="label">Qn Streak</span>
          <strong id="question-streak-count">${questionStreak > 0 ? questionStreak : "—"}</strong>
          <span class="stat__sub" id="question-streak-best">best ${bestQuestionStreak}</span>
        </article>
        <article class="stat">
          <span class="label">Questions</span>
          <strong id="question-total">${totalQuestions}</strong>
          <span class="stat__sub" id="focus-milestones">${focusMilestones} focus</span>
        </article>
        <article class="stat">
          <span class="label">Qn Bank</span>
          <strong id="questionbank-time">${formatTime(qbSeconds)}</strong>
        </article>
      </div>

      <article class="stat stat--wide">
        <span class="label">Last tracked page</span>
        <strong id="question-progress">${questionLabel}</strong>
        <span class="stat__sub" id="question-page-label">${escapeHtml(questionMeta)}</span>
      </article>

      <article class="rv-sync${rvSync.hasSynced ? "" : " rv-sync--empty"}" id="rv-sync-tile" aria-label="Revision Village sync">
        <div class="rv-sync__head">
          <span class="label">Revision Village sync</span>
          <span class="rv-sync__time" id="rv-sync-time">${escapeHtml(rvSync.hasSynced ? `synced ${rvSync.syncedLabel}` : "not synced")}</span>
        </div>
        ${rvSync.hasSynced
          ? `<div class="rv-sync__metrics" id="rv-sync-metrics">
              <div class="rv-sync__metric">
                <strong id="rv-sync-questionbank">${rvSync.questionbankCompleted}</strong>
                <span>Qn bank done</span>
              </div>
              <div class="rv-sync__metric">
                <strong id="rv-sync-quiz">${rvSync.quizCompleted}</strong>
                <span>Quiz done</span>
              </div>
              <div class="rv-sync__metric">
                <strong id="rv-sync-revisit">${rvSync.revisitCount}</strong>
                <span>Revisit backlog</span>
              </div>
            </div>`
          : `<p class="status" id="rv-sync-hint">Not synced yet — open a Revision Village page while logged in</p>`}
      </article>

      ${isFirstRun
        ? `<p class="status">Open a Revision Village questionbank page to start tracking time, questions and skills.</p>`
        : ""}

      <nav class="menu" aria-label="Main menu">
        <div class="menu-row">
          <button class="menu-item menu-item--compact" type="button" data-route="skills">
            <strong>Skills</strong>
            <span class="menu-item__chevron">›</span>
          </button>
          <button class="menu-item menu-item--compact" type="button" data-route="achievements">
            <strong>Achievements</strong>
            <span class="menu-item__chevron">›</span>
          </button>
        </div>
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
