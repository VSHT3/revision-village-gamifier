import { attachGlassToastStyles } from "./styles.js";

export function buildGlassToast({ id, eyebrow, title, lede, metrics, accent = "teal" }) {
  if (document.getElementById(id)) return null;

  const panel = document.createElement("div");
  panel.id = id;
  panel.className = `rv-glass-toast rv-glass-toast--${accent}`;

  const metricsHtml = metrics
    .map(
      (metric) => `
        <div class="rv-glass-toast__metric">
          <span>${metric.label}</span>
          <strong>${metric.value}</strong>
        </div>`
    )
    .join("");

  panel.innerHTML = `
    <div class="rv-glass-toast__card" role="status" aria-live="polite" aria-label="${title}">
      <div class="rv-glass-toast__shine"></div>
      <div class="rv-glass-toast__header">
        <div>
          <p class="rv-glass-toast__eyebrow">${eyebrow}</p>
          <h2>${title}</h2>
        </div>
        <button type="button" aria-label="Dismiss" class="rv-glass-toast__close">×</button>
      </div>
      <p class="rv-glass-toast__lede">${lede}</p>
      <div class="rv-glass-toast__grid">${metricsHtml}</div>
    </div>
  `;

  return panel;
}

export function mountGlassToast(panel, { autoDismissMs = 3800, onDismiss = null } = {}) {
  attachGlassToastStyles();
  panel.classList.add("rv-glass-toast--enter");

  const closeButton = panel.querySelector(".rv-glass-toast__close");
  const card = panel.querySelector(".rv-glass-toast__card");
  let removalTimer = null;
  let autoDismissTimer = null;
  let dismissed = false;

  const cleanup = () => {
    if (autoDismissTimer) window.clearTimeout(autoDismissTimer);
    if (removalTimer) window.clearTimeout(removalTimer);
    window.removeEventListener("keydown", onKeyDown);
  };

  const removePanel = () => {
    if (dismissed) return;
    dismissed = true;
    cleanup();
    panel.remove();
    if (typeof onDismiss === "function") onDismiss();
  };

  const dismiss = () => {
    if (dismissed || panel.classList.contains("rv-glass-toast--exit")) return;
    panel.classList.remove("rv-glass-toast--enter");
    panel.classList.add("rv-glass-toast--exit");
    if (autoDismissTimer) window.clearTimeout(autoDismissTimer);
    removalTimer = window.setTimeout(removePanel, 340);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") dismiss();
  };

  if (closeButton) closeButton.addEventListener("click", dismiss);
  window.addEventListener("keydown", onKeyDown);
  autoDismissTimer = window.setTimeout(dismiss, autoDismissMs);
  panel.addEventListener("animationend", (event) => {
    if (event.animationName === "rv-glass-toast-exit") {
      removePanel();
    }
  });

  document.documentElement.appendChild(panel);
  return { dismiss, card };
}
