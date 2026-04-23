const ROUTE_VIEW_MAP = {
  main: "main",
  achievements: "achievements",
  "chronos-lord": "chronosLord",
  "time-spent": "timeSpent"
};

let currentRoute = "main";
let currentDrillPath = null;
let currentState = null;
let hasStorageSubscription = false;

function getRenderer(route) {
  const viewKey = ROUTE_VIEW_MAP[route] || "main";
  return window.RVPopupViews?.[viewKey] || window.RVPopupViews?.main;
}

function render(route = currentRoute, drillPath = currentDrillPath) {
  currentRoute = route;
  currentDrillPath = drillPath;
  const app = document.getElementById("app");
  const renderer = getRenderer(route);

  if (!app || typeof renderer !== "function") return;

  app.innerHTML = renderer(currentState, { drillPath });
}

function updateMainViewLive() {
  if (currentRoute !== "main") return false;

  const questionValue = document.getElementById("question-progress");
  const questionLabel = document.getElementById("question-page-label");
  if (!questionValue || !questionLabel) return false;

  const questionProgress = window.RVPopupState.getCurrentPageQuestionProgress(currentState);
  questionValue.textContent = questionProgress
    ? `${questionProgress.completed} / ${questionProgress.total}`
    : "0 / 0";
  questionLabel.textContent = `Current page: ${
    questionProgress
      ? window.RVPopupState.formatPathLabel(questionProgress.path)
      : "No current page tracked"
  }`;

  return true;
}

async function initialize() {
  currentState = await window.RVPopupState.loadState();
  render("main", null);

  const app = document.getElementById("app");
  if (app && !app.dataset.routeBindingReady) {
    app.addEventListener("click", (event) => {
      const target = event.target instanceof Element
        ? event.target.closest("[data-route], [data-action]")
        : null;
      if (!target) return;

      if (target.dataset.action === "open-options") {
        event.preventDefault();
        chrome.runtime.openOptionsPage();
        return;
      }

      event.preventDefault();
      const path = target.dataset.path || null;
      render(target.dataset.route || "main", path);
    });
    app.dataset.routeBindingReady = "true";
  }

  if (!hasStorageSubscription) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "local") return;
      if (!changes?.rv_gamifier_state) return;

      currentState = changes.rv_gamifier_state.newValue ?? null;
      render(currentRoute, currentDrillPath);
    });
    hasStorageSubscription = true;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier popup failed:", error);
    const app = document.getElementById("app");
    if (app) {
      app.innerHTML = `
        <section class="view view--active">
          <header class="topbar">
            <div>
              <p class="eyebrow">Revision Village</p>
              <h1>Progress Gamifier</h1>
            </div>
          </header>
          <p class="status">Unable to load extension state.</p>
        </section>
      `;
    }
  });
});
