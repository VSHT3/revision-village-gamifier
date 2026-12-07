import { attachStyles, prefersReducedMotion } from "./styles.js";
import { escapeHtml } from "./html.js";
import { blockToasts, unblockToasts } from "./toast.js";
import { calcQuestionXP } from "../../core/xp.js";

const POPUP_ID = "rv-difficulty-popup";
const FOCUSABLE = 'button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])';

// FIFO queue of completed questions awaiting a rating. One popup is visible at a
// time; completions arriving while a popup is open are shown afterwards instead
// of being dropped.
let queue = [];
let active = null;

export function isRatingPopupActive() {
  return Boolean(active);
}

export function queueRatingPopup(entry) {
  if (!entry || !entry.questionKey) return;
  if (active?.questionKey === entry.questionKey) return;
  if (queue.some((pending) => pending.questionKey === entry.questionKey)) return;

  queue.push(entry);
  pump();
  updateQueueHint();
}

export function clearRatingPopups() {
  queue = [];
  if (active) {
    const current = active;
    active = null;
    current.destroy();
  }
  document.getElementById(POPUP_ID)?.remove();
}

function pump() {
  if (active || queue.length === 0) return;
  const entry = queue.shift();
  active = mountRatingPopup(entry, () => {
    active = null;
    pump();
    updateQueueHint();
  });
  if (!active) pump();
}

function updateQueueHint() {
  const hint = document.querySelector(`#${POPUP_ID} .rv-diff__queue`);
  if (!hint) return;
  hint.textContent = queue.length > 0
    ? `${queue.length} more question${queue.length === 1 ? "" : "s"} waiting`
    : "";
}

function difficultyClass(level) {
  if (level === "easy" || level === "medium" || level === "hard") return level;
  return "";
}

function sliderColor(value) {
  const stops = [
    [0, [74, 222, 128]],
    [2.5, [251, 146, 60]],
    [5, [220, 38, 38]]
  ];
  const clamped = Math.max(0, Math.min(5, Number(value) || 0));
  let lower = stops[0];
  let upper = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (clamped >= stops[i][0] && clamped <= stops[i + 1][0]) {
      lower = stops[i];
      upper = stops[i + 1];
      break;
    }
  }
  const span = upper[0] - lower[0] || 1;
  const t = (clamped - lower[0]) / span;
  const channel = (index) => Math.round(lower[1][index] + (upper[1][index] - lower[1][index]) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

function buildChips(meta) {
  const chips = [];
  const level = difficultyClass(meta.difficultyLevel);
  const hasValue = meta.difficultyValue !== null && meta.difficultyValue !== undefined
    && Number.isFinite(Number(meta.difficultyValue));
  if (level) {
    const value = hasValue ? ` · ${Number(meta.difficultyValue)}` : "";
    chips.push(`<span class="rv-diff__chip rv-diff__chip--${level}">${escapeHtml(level)}${escapeHtml(value)}</span>`);
  } else if (hasValue) {
    chips.push(`<span class="rv-diff__chip">difficulty ${escapeHtml(Number(meta.difficultyValue))}</span>`);
  }
  const marks = Number(meta.maximumMark);
  if (Number.isFinite(marks) && marks > 0) {
    chips.push(`<span class="rv-diff__chip">${escapeHtml(marks)} mark${marks === 1 ? "" : "s"}</span>`);
  }
  if (meta.calculatorAllowed === true) {
    chips.push('<span class="rv-diff__chip">calculator</span>');
  } else if (meta.calculatorAllowed === false) {
    chips.push('<span class="rv-diff__chip">no calculator</span>');
  }
  if (meta.ref) {
    chips.push(`<span class="rv-diff__chip rv-diff__chip--ref">${escapeHtml(meta.ref)}</span>`);
  }
  return chips.join("");
}

function buildVerdict(answer) {
  const picked = answer.selected ? `you picked ${escapeHtml(answer.selected)}` : "";
  if (answer.correct) {
    return `
        <div class="rv-diff__verdict rv-diff__verdict--right">
          <span class="rv-diff__verdict-mark" aria-hidden="true">✓</span>
          <span><strong>Correct first try</strong>${picked ? ` · ${picked}` : ""}</span>
        </div>`;
  }
  const detail = [picked, answer.answer ? `the answer is ${escapeHtml(answer.answer)}` : ""]
    .filter(Boolean)
    .join(", ");
  return `
        <div class="rv-diff__verdict rv-diff__verdict--wrong">
          <span class="rv-diff__verdict-mark" aria-hidden="true">✕</span>
          <span><strong>Wrong answer</strong>${detail ? ` · ${detail}` : ""}</span>
        </div>`;
}

function mountRatingPopup(entry, onDone) {
  attachStyles();

  const meta = entry.meta ?? {};
  const state = entry.state ?? {};
  const reduced = prefersReducedMotion();
  const needsSelfRating = meta.difficultyValue === null || meta.difficultyValue === undefined;
  const questionStreak = Number(state.questionStreak?.current) || 0;
  const dayStreak = Number(state.streak?.currentStreak) || 0;
  const alreadyAwarded = Number(state.questions?.[entry.questionKey]?.xp) || 0;

  // RV's own marking of a multiple-choice answer ({ correct, selected, answer }) replaces
  // the "first try" question: the verdict is shown, not asked.
  const answer = entry.answer ?? null;
  const toggles = { firstTry: answer ? answer.correct === true : false, understood: false };
  let selfRating = 3;

  const titleId = "rv-diff-title";
  const sliderHtml = needsSelfRating
    ? `
      <div class="rv-diff__val-display">
        <span class="rv-diff__val">3</span>
        <span class="rv-diff__val-label">/ 5</span>
      </div>
      <div class="rv-diff__slider-row">
        <input class="rv-diff__slider" type="range" min="0" max="5" step="1" value="3"
          aria-label="How hard was this question, 0 easiest to 5 hardest" aria-valuetext="3 of 5" />
      </div>`
    : "";

  const popup = document.createElement("div");
  popup.id = POPUP_ID;
  popup.innerHTML = `
    <div class="rv-diff__card" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
      <div class="rv-diff__shine"></div>
      <div class="rv-diff__header">
        <div>
          <p class="rv-diff__eyebrow">Question complete</p>
          <h2 id="${titleId}">How did it go?</h2>
        </div>
        <button type="button" class="rv-diff__close" aria-label="Skip rating">×</button>
      </div>
      <div class="rv-diff__chips">${buildChips(meta)}</div>
      <p class="rv-diff__lede">${needsSelfRating
        ? "Revision Village did not publish a difficulty for this one — rate it yourself."
        : answer
          ? "Revision Village marked your answer — one tap and your XP is banked."
          : "Two quick taps and your XP is banked."}</p>
      ${sliderHtml}
      <div class="rv-diff__toggles">
        ${answer ? buildVerdict(answer) : `
        <button type="button" class="rv-diff__toggle" data-key="firstTry" aria-pressed="false">
          <span class="rv-diff__toggle-dot"></span><span>Got it first try?</span>
        </button>`}
        <button type="button" class="rv-diff__toggle" data-key="understood" aria-pressed="false">
          <span class="rv-diff__toggle-dot"></span><span>Understood it?</span>
        </button>
      </div>
      <div class="rv-diff__xp-preview">
        <div class="rv-diff__xp-row">
          <span class="rv-diff__xp-label">You earn</span>
          <span class="rv-diff__xp-val">+0</span>
          <span class="rv-diff__xp-label">XP</span>
        </div>
        <div class="rv-diff__xp-formula"></div>
      </div>
      <div class="rv-diff__actions">
        <button type="button" class="rv-diff__skip">Skip</button>
        <button type="button" class="rv-diff__submit">Save &amp; earn XP</button>
      </div>
      <p class="rv-diff__queue"></p>
    </div>
  `;

  const card = popup.querySelector(".rv-diff__card");
  const slider = popup.querySelector(".rv-diff__slider");
  const valDisplay = popup.querySelector(".rv-diff__val");
  const xpVal = popup.querySelector(".rv-diff__xp-val");
  const xpFormula = popup.querySelector(".rv-diff__xp-formula");
  const toggleButtons = [...popup.querySelectorAll(".rv-diff__toggle")];

  const previousFocus = document.activeElement;
  let finished = false;
  let exitTimer = null;
  let enterFrame = null;
  let popTimer = null;

  const computeTotal = () => {
    try {
      const result = calcQuestionXP({
        rvDifficulty: needsSelfRating ? null : Number(meta.difficultyValue),
        maximumMark: Number.isFinite(Number(meta.maximumMark)) ? Number(meta.maximumMark) : null,
        selfRating: needsSelfRating ? selfRating : null,
        understood: toggles.understood,
        firstTry: toggles.firstTry,
        questionStreak,
        dayStreak
      });
      const total = Number(result?.total);
      return Number.isFinite(total) ? total : null;
    } catch {
      return null;
    }
  };

  let lastShown = null;
  const updatePreview = () => {
    const total = computeTotal();
    if (total === null) {
      if (xpVal) xpVal.textContent = "+?";
      if (xpFormula) xpFormula.textContent = "";
      return;
    }
    const gain = Math.max(0, Math.round(total - alreadyAwarded));
    if (xpVal) {
      xpVal.textContent = `+${gain}`;
      if (!reduced && lastShown !== null && lastShown !== gain) {
        if (popTimer !== null) window.clearTimeout(popTimer);
        xpVal.classList.remove("rv-diff__xp-pop");
        void xpVal.offsetWidth;
        xpVal.classList.add("rv-diff__xp-pop");
        popTimer = window.setTimeout(() => xpVal.classList.remove("rv-diff__xp-pop"), 340);
      }
    }
    lastShown = gain;
    if (xpFormula) {
      xpFormula.textContent = alreadyAwarded > 0
        ? `${Math.round(total)} XP total · ${Math.round(alreadyAwarded)} already banked`
        : `${Math.round(total)} XP total for this question`;
    }
  };

  const updateSliderVisuals = () => {
    if (!slider) return;
    const value = Number(slider.value);
    const color = sliderColor(value);
    slider.style.setProperty("--rv-diff-fill", color);
    slider.style.setProperty("--rv-diff-pct", `${(value / 5) * 100}%`);
    slider.setAttribute("aria-valuetext", `${value} of 5`);
    if (valDisplay) {
      valDisplay.textContent = String(value);
      valDisplay.style.color = color;
    }
  };

  const focusables = () => [...card.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.disabled && el.getClientRects().length > 0
  );

  const finish = (callback) => {
    if (finished) return;
    finished = true;

    // Persist first, animate after: a navigation during the exit animation must
    // not swallow the rating.
    try {
      if (typeof callback === "function") callback();
    } catch {
      // A failing caller must not leave the popup mounted.
    }

    window.removeEventListener("keydown", onWindowKey, true);
    window.removeEventListener("keyup", onWindowKey, true);
    window.removeEventListener("keypress", onWindowKey, true);
    if (popTimer !== null) window.clearTimeout(popTimer);
    if (enterFrame !== null) window.cancelAnimationFrame(enterFrame);

    popup.classList.remove("rv-diff--enter");
    popup.classList.add("rv-diff--exit");
    exitTimer = window.setTimeout(() => popup.remove(), reduced ? 0 : 300);

    unblockToasts();
    if (previousFocus && typeof previousFocus.focus === "function" && previousFocus.isConnected) {
      try { previousFocus.focus({ preventScroll: true }); } catch { /* focus may be refused */ }
    }
    onDone();
  };

  const submit = () => finish(() => {
    if (typeof entry.onSubmit === "function") {
      entry.onSubmit({
        understood: toggles.understood,
        firstTry: toggles.firstTry,
        ...(needsSelfRating ? { selfRating } : {})
      });
    }
  });

  const skip = () => finish(entry.onSkip);

  function onWindowKey(event) {
    if (finished) return;
    if (event.type === "keydown" && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      skip();
      return;
    }
    if (popup.contains(event.target)) {
      if (event.type === "keydown" && event.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const current = document.activeElement;
        if (event.shiftKey && (current === first || current === card)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!event.shiftKey && current === last) {
          event.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
      return;
    }
    // Focus escaped the dialog (e.g. the site's completion toggle beneath):
    // swallow activation keys so the page cannot be re-triggered behind us.
    if (event.key === " " || event.key === "Spacebar" || event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      const items = focusables();
      (items[0] ?? card).focus({ preventScroll: true });
    }
  }

  toggleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.key;
      toggles[key] = !toggles[key];
      button.classList.toggle("rv-diff__toggle--on", toggles[key]);
      button.setAttribute("aria-pressed", String(toggles[key]));
      updatePreview();
    });
  });

  if (slider) {
    slider.addEventListener("input", () => {
      selfRating = Number(slider.value);
      updateSliderVisuals();
      updatePreview();
    });
  }

  popup.querySelector(".rv-diff__submit").addEventListener("click", submit);
  popup.querySelector(".rv-diff__skip").addEventListener("click", skip);
  popup.querySelector(".rv-diff__close").addEventListener("click", skip);
  window.addEventListener("keydown", onWindowKey, true);
  window.addEventListener("keyup", onWindowKey, true);
  window.addEventListener("keypress", onWindowKey, true);

  updateSliderVisuals();
  updatePreview();

  blockToasts();
  document.documentElement.appendChild(popup);
  enterFrame = window.requestAnimationFrame(() => {
    enterFrame = null;
    popup.classList.add("rv-diff--enter");
    (slider ?? toggleButtons[0] ?? card).focus({ preventScroll: true });
  });

  return {
    questionKey: entry.questionKey,
    destroy: () => {
      if (!finished) {
        finished = true;
        window.removeEventListener("keydown", onWindowKey, true);
        window.removeEventListener("keyup", onWindowKey, true);
        window.removeEventListener("keypress", onWindowKey, true);
        unblockToasts();
      }
      if (popTimer !== null) window.clearTimeout(popTimer);
      if (enterFrame !== null) window.cancelAnimationFrame(enterFrame);
      if (exitTimer !== null) window.clearTimeout(exitTimer);
      popup.remove();
    }
  };
}
