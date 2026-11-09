window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.skills = function renderSkillsView(state) {
  const {
    escapeHtml,
    formatDate,
    getSkillGroups,
    getPracticeNextKey
  } = window.RVPopupState;

  const groups = getSkillGroups(state);
  const practiceNextKey = getPracticeNextKey(groups);

  const body = groups.length === 0
    ? `<article class="badge-card">
        <span class="badge-card__title">No skills tracked yet</span>
        <span class="badge-card__meta">Complete questions in a Revision Village questionbank subtopic and its mastery bar appears here.</span>
      </article>`
    : groups.map((group) => {
        const groupMeta = group.total > 0
          ? `${group.completed} / ${group.total} questions · ${group.xp} XP`
          : `${group.completed} completed · ${group.xp} XP`;

        const skillRows = group.skills.map((skill) => {
          const percent = skill.percent ?? 0;
          const countLabel = skill.total
            ? `${skill.completed} / ${skill.total}`
            : `${skill.completed} done`;
          const isNext = skill.key === practiceNextKey;

          return `
            <article class="skill-row${isNext ? " skill-row--next" : ""}">
              <div class="skill-row__head">
                <strong>${escapeHtml(skill.name)}</strong>
                <span>${escapeHtml(countLabel)}</span>
              </div>
              ${skill.topicName ? `<span class="skill-row__topic">${escapeHtml(skill.topicName)}</span>` : ""}
              <div class="skill-row__track" aria-hidden="true">
                <span class="skill-row__fill" style="width:${percent}%"></span>
              </div>
              <div class="skill-row__meta">
                <span>${skill.xp} XP${skill.percent === null ? "" : ` · ${skill.percent}%`}</span>
                <span>last ${escapeHtml(formatDate(skill.lastPracticedAt))}</span>
              </div>
              ${isNext ? `<span class="skill-row__hint">Practise next — weakest tracked subtopic</span>` : ""}
            </article>
          `;
        }).join("");

        return `
          <section class="skill-group" aria-label="${escapeHtml(group.subjectName)}">
            <div class="skill-group__head">
              <strong>${escapeHtml(group.subjectName)}</strong>
              <span>${escapeHtml(groupMeta)}</span>
            </div>
            ${skillRows}
          </section>
        `;
      }).join("");

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Mastery</p>
        <h1>Skills</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Skill mastery">
      <p class="lede">Subtopic mastery from the questions you have completed, weakest first.</p>
      <div class="section-stack">
        ${body}
      </div>
    </section>
  `;
};
