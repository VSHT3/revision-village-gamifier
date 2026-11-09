import { attachStyles } from "./styles.js";
import { escapeHtml } from "./html.js";

// Serial toast queue. At most one toast is visible; toasts raised while a modal
// surface (rating popup / level-up overlay) is open are held, never mounted
// behind it, and are flushed when the modal closes.
let queue = [];
let active = null;
let blockCount = 0;
let seq = 0;

export function blockToasts() {
  blockCount += 1;
}

export function unblockToasts() {
  blockCount = Math.max(0, blockCount - 1);
  pump();
}

export function queueToast(spec) {
  if (!spec) return;
  queue.push(spec);
  pump();
}

export function clearToasts() {
  queue = [];
  if (active) {
    const current = active;
    active = null;
    current.destroy();
  }
}

function pump() {
  if (active || blockCount > 0 || queue.length === 0) return;
  const spec = queue.shift();
  active = mountToast(spec, () => {
    active = null;
    pump();
  });
  if (!active) pump();
}

function buildToast({ eyebrow, title, lede, metrics = [], accent = "teal" }) {
  seq += 1;

  const panel = document.createElement("div");
  panel.id = `rv-glass-toast-${seq}`;
  panel.className = `rv-glass-toast rv-glass-toast--${escapeHtml(accent)}`;

  const metricsHtml = metrics
    .map(
      (metric) => `
        <div class="rv-glass-toast__metric">
          <span>${escapeHtml(metric.label)}</span>
          <strong>${escapeHtml(metric.value)}</strong>
        </div>`
    )
    .join("");

  // The live region is appended empty; its text is filled on the next frame so
  // assistive tech sees a content change rather than pre-populated markup.
  panel.innerHTML = `
    <div class="rv-glass-toast__card" role="status" aria-live="polite">
      <div class="rv-glass-toast__shine"></div>
      <div class="rv-glass-toast__header">
        <div>
          <p class="rv-glass-toast__eyebrow">${escapeHtml(eyebrow)}</p>
          <h2></h2>
        </div>
        <button type="button" aria-label="Dismiss" class="rv-glass-toast__close">×</button>
      </div>
      <p class="rv-glass-toast__lede"></p>
      <div class="rv-glass-toast__grid">${metricsHtml}</div>
    </div>
  `;

  return { panel, title: title ?? "", lede: lede ?? "" };
}

function mountToast(spec, onDone) {
  attachStyles();

  const { panel, title, lede } = buildToast(spec);
  const autoDismissMs = Number(spec.autoDismissMs) > 0 ? Number(spec.autoDismissMs) : 4200;

  let removalTimer = null;
  let autoDismissTimer = null;
  let fillFrame = null;
  let finished = false;

  const cleanup = () => {
    if (autoDismissTimer !== null) window.clearTimeout(autoDismissTimer);
    if (removalTimer !== null) window.clearTimeout(removalTimer);
    if (fillFrame !== null) window.cancelAnimationFrame(fillFrame);
    autoDismissTimer = null;
    removalTimer = null;
    fillFrame = null;
    window.removeEventListener("keydown", onKeyDown);
    panel.removeEventListener("animationend", onAnimationEnd);
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    cleanup();
    panel.remove();
    onDone();
  };

  const dismiss = () => {
    if (finished || panel.classList.contains("rv-glass-toast--exit")) return;
    panel.classList.remove("rv-glass-toast--enter");
    panel.classList.add("rv-glass-toast--exit");
    if (autoDismissTimer !== null) window.clearTimeout(autoDismissTimer);
    removalTimer = window.setTimeout(finish, 340);
  };

  function onKeyDown(event) {
    if (event.key === "Escape") dismiss();
  }

  function onAnimationEnd(event) {
    if (event.animationName === "rv-glass-toast-exit") finish();
  }

  panel.querySelector(".rv-glass-toast__close")?.addEventListener("click", dismiss);
  panel.addEventListener("animationend", onAnimationEnd);
  window.addEventListener("keydown", onKeyDown);

  panel.classList.add("rv-glass-toast--enter");
  document.documentElement.appendChild(panel);

  fillFrame = window.requestAnimationFrame(() => {
    fillFrame = null;
    const heading = panel.querySelector(".rv-glass-toast__card h2");
    const ledeEl = panel.querySelector(".rv-glass-toast__lede");
    if (heading) heading.textContent = title;
    if (ledeEl) ledeEl.textContent = lede;
  });

  autoDismissTimer = window.setTimeout(dismiss, autoDismissMs);

  return {
    dismiss,
    destroy: () => {
      if (finished) return;
      finished = true;
      cleanup();
      panel.remove();
    }
  };
}
