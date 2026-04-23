window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.timeSpent = function renderTimeSpentView(state, { drillPath = null } = {}) {
  const { getRollupTime, getChildren, hasChildren, getSectionTime, formatTime, formatSegment, getNormalizedPageTime } = window.RVPopupState;
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});

  const totalSeconds = getRollupTime(pageTime, drillPath);
  const children = getChildren(pageTime, drillPath);

  const segments = drillPath ? drillPath.split("/") : [];
  const isTopLevel = segments.length === 0;

  const backRoute = isTopLevel ? "main" : "time-spent";
  const backPath = isTopLevel ? null : segments.slice(0, -1).join("/") || null;

  const title = isTopLevel
    ? "Time Spent"
    : formatSegment(segments[segments.length - 1]);

  const eyebrow = isTopLevel
    ? "Time Tracking"
    : segments.slice(0, -1).map(formatSegment).join(" › ") || "Time Spent";

  const childItems = children.map((seg) => {
    const childPath = drillPath ? drillPath + "/" + seg : seg;
    const childSeconds = getRollupTime(pageTime, childPath);
    const childHasChildren = hasChildren(pageTime, childPath);

    if (!childHasChildren) {
      return `
        <article class="menu-item menu-item--static">
          <span>
            <strong>${formatSegment(seg)}</strong>
            <em>${formatTime(childSeconds)}</em>
          </span>
        </article>
      `;
    }

    return `
      <button class="menu-item" type="button" data-route="time-spent" data-path="${childPath}">
        <span>
          <strong>${formatSegment(seg)}</strong>
          <em>${formatTime(childSeconds)}</em>
        </span>
        <span class="menu-item__chevron">›</span>
      </button>
    `;
  }).join("");

  const specialSection = isTopLevel ? (() => {
    const qbSeconds = getSectionTime(pageTime, "questionbank");
    const fcSeconds = getSectionTime(pageTime, "flashcards");
    if (qbSeconds === 0 && fcSeconds === 0) return "";
    return `
      <p class="eyebrow" style="margin-top:4px">Special Counters</p>
      <div class="stats">
        <article class="stat stat--highlight">
          <span class="label">Question Bank</span>
          <strong>${formatTime(qbSeconds)}</strong>
        </article>
        <article class="stat">
          <span class="label">Flashcards</span>
          <strong>${formatTime(fcSeconds)}</strong>
        </article>
      </div>
    `;
  })() : "";

  const emptyState = isTopLevel && Object.keys(pageTime).length === 0
    ? `<article class="badge-card">
        <span class="badge-card__title">No data yet</span>
        <span class="badge-card__meta">Visit Revision Village pages to start tracking.</span>
      </article>`
    : "";

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">${eyebrow}</p>
        <h1>${title}</h1>
      </div>
      <button class="back-button" type="button" data-route="main">Home</button>
    </header>

    <section class="view view--active" aria-label="Time spent breakdown">
      <div class="stats" aria-label="Time summary">
        <article class="stat stat--highlight">
          <span class="label">Total Time</span>
          <strong>${formatTime(totalSeconds)}</strong>
        </article>
      </div>

      ${!isTopLevel ? `
        <div class="subpage-header">
          <button class="back-button" type="button" data-route="${backRoute}" data-path="${backPath ?? ""}">Back</button>
        </div>
      ` : ""}

      ${specialSection}

      ${children.length > 0 ? `<p class="eyebrow" style="margin-top:4px">By ${isTopLevel ? "Subject" : "Section"}</p>` : ""}

      <nav class="menu" aria-label="Time breakdown">
        ${childItems}
        ${emptyState}
      </nav>
    </section>
  `;
};
