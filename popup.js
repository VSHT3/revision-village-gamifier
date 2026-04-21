const ROUTE_VIEW_MAP = {
  main: "main",
  achievements: "achievements",
  "time-spent": "timeSpent"
};

let currentRoute = "main";
let currentDrillPath = null;
let currentState = null;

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

  app.querySelectorAll("[data-route]").forEach((button) => {
    button.addEventListener("click", () => {
      const path = button.dataset.path || null;
      render(button.dataset.route || "main", path);
    });
  });
}

async function initialize() {
  currentState = await window.RVPopupState.loadState();
  render("main", null);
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
