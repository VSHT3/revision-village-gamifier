window.RVPopupViews = window.RVPopupViews || {};

const CHRONOS_OVERALL_MILESTONES = [
  { title: "Hour Forger", seconds: 3600, flavor: "Spend 1 hour across Revision Village." },
  { title: "Day Tamer", seconds: 10800, flavor: "Reach 3 hours of total tracked focus." },
  { title: "Epoch Keeper", seconds: 21600, flavor: "Reach 6 hours of total tracked focus." },
  { title: "Platinum Continuum", seconds: 43200, flavor: "Reach 12 hours of total tracked focus." },
  { title: "Onyx Ascendant", seconds: 86400, flavor: "Reach 24 hours across the entire platform." }
];

const CHRONOS_QUESTION_BANK_MILESTONES = [
  { title: "Bank Initiate", seconds: 1800, flavor: "Spend 30 minutes in Question Bank." },
  { title: "Past Paper Hunter", seconds: 7200, flavor: "Spend 2 hours in Question Bank." },
  { title: "Markscheme Tyrant", seconds: 18000, flavor: "Spend 5 hours in Question Bank." },
  { title: "Platinum Examiner", seconds: 36000, flavor: "Spend 10 hours in Question Bank." },
  { title: "Onyx Invigilator", seconds: 72000, flavor: "Spend 20 hours dominating Question Bank." }
];

const CHRONOS_SUBJECT_MILESTONES = [
  { title: "Subject Scout", seconds: 1800, flavor: "Spend 30 minutes in this subject." },
  { title: "Subject Keeper", seconds: 7200, flavor: "Spend 2 hours in this subject." },
  { title: "Chronos Lord", seconds: 18000, flavor: "Spend 5 hours in this subject." },
  { title: "Platinum Savant", seconds: 36000, flavor: "Spend 10 hours in this subject." },
  { title: "Onyx Oracle", seconds: 72000, flavor: "Spend 20 hours mastering this subject." }
];

const CHRONOS_TIERS = [
  { name: "Bronze", className: "bronze" },
  { name: "Silver", className: "silver" },
  { name: "Gold", className: "gold" },
  { name: "Platinum", className: "platinum" },
  { name: "Onyx", className: "onyx" }
];

function renderMilestoneCards(totalSeconds, milestones, formatTime) {
  return milestones.map((milestone, index) => {
    const tier = CHRONOS_TIERS[index] || CHRONOS_TIERS[CHRONOS_TIERS.length - 1];
    const unlocked = totalSeconds >= milestone.seconds;
    const progress = Math.max(0, Math.min(100, Math.round((totalSeconds / milestone.seconds) * 100)));

    return `
      <article class="badge-card badge-card--${tier.className} ${unlocked ? "badge-card--unlocked" : "badge-card--locked"}">
        <span class="badge-card__eyebrow">${tier.name} Tier</span>
        <span class="badge-card__title">${milestone.title}</span>
        <span class="badge-card__meta">${milestone.flavor}</span>
        <div class="badge-card__status">
          <strong>${unlocked ? "Achieved" : "Locked"}</strong>
          <span>${formatTime(totalSeconds)} / ${formatTime(milestone.seconds)}</span>
        </div>
        <div class="badge-card__progress" aria-hidden="true">
          <span style="width:${progress}%"></span>
        </div>
      </article>
    `;
  }).join("");
}

window.RVPopupViews.achievements = function renderAchievementsView(state) {
  const totalAchievements = state?.achievements?.length ?? 0;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Subpage</p>
        <h1>Achievements</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Achievements menu">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="main">Back</button>
      </div>

      <p class="lede">Choose an achievement track to inspect progress and upcoming unlocks.</p>

      <nav class="menu" aria-label="Achievement categories">
        <button class="menu-item" type="button" data-route="chronos-lord">
          <span>
            <strong>Chronos Lord</strong>
            <em>Time mastery across overall study, Question Bank, and subjects</em>
          </span>
          <span class="menu-item__chevron">›</span>
        </button>
      </nav>

      <p class="status">${totalAchievements} stored achievement${totalAchievements === 1 ? "" : "s"} unlocked so far.</p>
    </section>
  `;
};

window.RVPopupViews.chronosLord = function renderChronosLordView(state) {
  const {
    formatTime,
    getNormalizedPageTime,
    getRollupTime,
    getSectionTime,
    getChildren,
    formatSubjectName
  } = window.RVPopupState;

  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const totalSeconds = getRollupTime(pageTime);
  const questionBankSeconds = getSectionTime(pageTime, "questionbank");
  const subjects = getChildren(pageTime)
    .map((segment) => ({
      segment,
      label: formatSubjectName(segment),
      seconds: getRollupTime(pageTime, segment)
    }))
    .filter((subject) => subject.seconds > 0)
    .sort((left, right) => right.seconds - left.seconds);

  const subjectSections = subjects.length > 0
    ? subjects.map((subject) => `
        <section class="section-stack" aria-label="${subject.label} achievements">
          <div class="subpage-header">
            <div>
              <p class="eyebrow">Subject Time</p>
              <h2>${subject.label}</h2>
            </div>
            <span class="sync-pill">${formatTime(subject.seconds)}</span>
          </div>
          <div class="badge-list">
            ${renderMilestoneCards(subject.seconds, CHRONOS_SUBJECT_MILESTONES, formatTime)}
          </div>
        </section>
      `).join("")
    : `
      <article class="badge-card">
        <span class="badge-card__title">No subject time yet</span>
        <span class="badge-card__meta">Visit a Revision Village subject page to start this track.</span>
      </article>
    `;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Achievements</p>
        <h1>Chronos Lord</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Chronos Lord achievements">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="achievements">Back</button>
      </div>

      <p class="lede">Time-based achievements track total study, Question Bank focus, and subject dedication.</p>

      <section class="section-stack" aria-label="Overall time achievements">
        <div class="subpage-header">
          <div>
            <p class="eyebrow">Overall Time</p>
            <h2>Across Revision Village</h2>
          </div>
          <span class="sync-pill">${formatTime(totalSeconds)}</span>
        </div>
        <div class="badge-list">
          ${renderMilestoneCards(totalSeconds, CHRONOS_OVERALL_MILESTONES, formatTime)}
        </div>
      </section>

      <section class="section-stack" aria-label="Question Bank achievements">
        <div class="subpage-header">
          <div>
            <p class="eyebrow">Question Bank</p>
            <h2>Focused Practice</h2>
          </div>
          <span class="sync-pill">${formatTime(questionBankSeconds)}</span>
        </div>
        <div class="badge-list">
          ${renderMilestoneCards(questionBankSeconds, CHRONOS_QUESTION_BANK_MILESTONES, formatTime)}
        </div>
      </section>

      ${subjectSections}
    </section>
  `;
};
