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
  const subjects = getChildren(pageTime)
    .map((segment) => ({
      segment,
      label: formatSubjectName(segment),
      seconds: getRollupTime(pageTime, segment)
    }))
    .filter((subject) => subject.seconds > 0)
    .sort((left, right) => right.seconds - left.seconds);

  const subjectButtons = subjects.length > 0
    ? subjects.map((subject) => `
        <button class="menu-item" type="button" data-route="chronos-subject" data-path="${subject.segment}">
          <span>
            <strong>${subject.label}</strong>
            <em>${formatTime(subject.seconds)} tracked</em>
          </span>
          <span class="menu-item__chevron">›</span>
        </button>
      `).join("")
    : `<p class="status">No subject time recorded yet.</p>`;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Achievements</p>
        <h1>Chronos Lord</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Chronos Lord menu">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="achievements">Back</button>
      </div>

      <p class="lede">Select a track to view time-based achievement progress.</p>

      <nav class="menu" aria-label="Chronos Lord tracks">
        <button class="menu-item" type="button" data-route="chronos-overall">
          <span>
            <strong>Overall</strong>
            <em>Total time across all of Revision Village</em>
          </span>
          <span class="menu-item__chevron">›</span>
        </button>
        <button class="menu-item" type="button" data-route="chronos-questionbank">
          <span>
            <strong>Question Bank</strong>
            <em>Focused practice session time</em>
          </span>
          <span class="menu-item__chevron">›</span>
        </button>
        ${subjectButtons}
      </nav>
    </section>
  `;
};

window.RVPopupViews.chronosOverall = function renderChronosOverallView(state) {
  const { formatTime, getNormalizedPageTime, getRollupTime } = window.RVPopupState;
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const totalSeconds = getRollupTime(pageTime);

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Chronos Lord</p>
        <h1>Overall</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Overall time achievements">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="chronos-lord">Back</button>
        <span class="sync-pill">${formatTime(totalSeconds)}</span>
      </div>
      <p class="lede">Total study time tracked across all of Revision Village.</p>
      <div class="badge-list">
        ${renderMilestoneCards(totalSeconds, CHRONOS_OVERALL_MILESTONES, formatTime)}
      </div>
    </section>
  `;
};

window.RVPopupViews.chronosQuestionbank = function renderChronosQuestionbankView(state) {
  const { formatTime, getNormalizedPageTime, getSectionTime } = window.RVPopupState;
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const questionBankSeconds = getSectionTime(pageTime, "questionbank");

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Chronos Lord</p>
        <h1>Question Bank</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Question Bank achievements">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="chronos-lord">Back</button>
        <span class="sync-pill">${formatTime(questionBankSeconds)}</span>
      </div>
      <p class="lede">Time spent in focused Question Bank practice sessions.</p>
      <div class="badge-list">
        ${renderMilestoneCards(questionBankSeconds, CHRONOS_QUESTION_BANK_MILESTONES, formatTime)}
      </div>
    </section>
  `;
};

window.RVPopupViews.chronosSubject = function renderChronosSubjectView(state, options) {
  const { formatTime, getNormalizedPageTime, getRollupTime, formatSubjectName } = window.RVPopupState;
  const segment = options?.drillPath || "";
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const subjectSeconds = getRollupTime(pageTime, segment);
  const label = segment ? formatSubjectName(segment) : "Subject";

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Chronos Lord</p>
        <h1>${label}</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="${label} achievements">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="chronos-lord">Back</button>
        <span class="sync-pill">${formatTime(subjectSeconds)}</span>
      </div>
      <p class="lede">Time dedicated to ${label} across Revision Village.</p>
      <div class="badge-list">
        ${renderMilestoneCards(subjectSeconds, CHRONOS_SUBJECT_MILESTONES, formatTime)}
      </div>
    </section>
  `;
};
