window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.timeSpent = function renderTimeSpentView(state, { drillPath = null } = {}) {
  const {
    escapeHtml,
    getRollupTime,
    getChildren,
    hasChildren,
    getSectionTime,
    formatTime,
    formatSegment,
    formatSubjectName,
    getNormalizedPageTime
  } = window.RVPopupState;

  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const totalSeconds = getRollupTime(pageTime, drillPath);
  const children = getChildren(pageTime, drillPath);

  const segments = drillPath ? drillPath.split("/").filter(Boolean) : [];
  const isTopLevel = segments.length === 0;

  const backRoute = isTopLevel ? "main" : "time-spent";
  const backPath = isTopLevel ? null : segments.slice(0, -1).join("/") || null;

  const title = isTopLevel ? "Time Spent" : formatSegment(segments[segments.length - 1]);
  const eyebrow = isTopLevel
    ? "Time Tracking"
    : segments.slice(0, -1).map(formatSegment).join(" › ") || "Time Spent";

  const childItems = children.map((seg) => {
    const childPath = drillPath ? `${drillPath}/${seg}` : seg;
    const childSeconds = getRollupTime(pageTime, childPath);
    const label = isTopLevel ? formatSubjectName(seg) : formatSegment(seg);

    if (!hasChildren(pageTime, childPath)) {
      return `
        <article class="menu-item menu-item--static">
          <span>
            <strong>${escapeHtml(label)}</strong>
            <em>${formatTime(childSeconds)}</em>
          </span>
        </article>
      `;
    }

    return `
      <button class="menu-item" type="button" data-route="time-spent" data-path="${escapeHtml(childPath)}">
        <span>
          <strong>${escapeHtml(label)}</strong>
          <em>${formatTime(childSeconds)}</em>
        </span>
        <span class="menu-item__chevron">›</span>
      </button>
    `;
  }).join("");

  const specialSection = isTopLevel ? (() => {
    const qbSeconds = getSectionTime(pageTime, "questionbank");
    const peSeconds = getSectionTime(pageTime, "practice-exams");
    const fcSeconds = getSectionTime(pageTime, "flashcards");
    if (qbSeconds === 0 && peSeconds === 0 && fcSeconds === 0) return "";
    return `
      <p class="eyebrow">Section counters</p>
      <div class="stats">
        <article class="stat stat--highlight">
          <span class="label">Qn Bank</span>
          <strong>${formatTime(qbSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Practice</span>
          <strong>${formatTime(peSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Flashcards</span>
          <strong>${formatTime(fcSeconds)}</strong>
        </article>
      </div>
    `;
  })() : "";

  const emptyState = Object.keys(pageTime).length === 0
    ? `<article class="badge-card">
        <span class="badge-card__title">No data yet</span>
        <span class="badge-card__meta">Visit Revision Village pages to start tracking time.</span>
      </article>`
    : "";

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <h1>${escapeHtml(title)}</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Time spent breakdown">
      <div class="stats" aria-label="Time summary">
        <article class="stat stat--highlight stat--wide">
          <span class="label">Total time</span>
          <strong>${formatTime(totalSeconds)}</strong>
        </article>
      </div>

      ${!isTopLevel ? `
        <div class="subpage-header">
          <button class="back-button" type="button" data-route="${backRoute}" data-path="${escapeHtml(backPath ?? "")}">Back</button>
        </div>
      ` : ""}

      ${specialSection}

      ${children.length > 0 ? `<p class="eyebrow">By ${isTopLevel ? "subject" : "section"}</p>` : ""}

      <nav class="menu" aria-label="Time breakdown">
        ${childItems}
        ${emptyState}
      </nav>
    </section>
  `;
};
