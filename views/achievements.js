window.RVPopupViews = window.RVPopupViews || {};

window.RVPopupViews.achievements = function renderAchievementsView(state) {
  const timeBadgeCount = window.RVPopupState.getTimeAchievements(state).length;

  return `
    <header class="topbar">
      <div>
        <p class="eyebrow">Subpage</p>
        <h1>Achievements</h1>
      </div>
      <span class="sync-pill" id="sync-state">${state ? "Synced" : "Waiting"}</span>
    </header>

    <section class="view view--active" aria-label="Achievements menu">
      <div class="subpage-header">
        <button class="back-button" type="button" data-route="main">Back</button>
      </div>

      <p class="lede">Choose a category to inspect the badges behind your progress.</p>

      <nav class="menu" aria-label="Achievement categories">
        <button class="menu-item" type="button" data-route="time-spent">
          <span>
            <strong>Time Spent</strong>
            <em>${timeBadgeCount} time badge${timeBadgeCount === 1 ? "" : "s"} collected</em>
          </span>
        </button>
      </nav>
    </section>
  `;
};
