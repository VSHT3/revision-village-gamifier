import { attachGlassToastStyles } from "./styles.js";
import { calcXP, isMaxXP } from "../gamification/xp.js";

let difficultyPopupActive = false;

export function isDifficultyPopupActive() {
  return difficultyPopupActive;
}

export function buildDifficultyPopup() {
  const popup = document.createElement("div");
  popup.id = "rv-difficulty-popup";

  popup.innerHTML = `
    <div class="rv-diff__card">
      <div class="rv-diff__shine"></div>
      <div class="rv-diff__header">
        <div>
          <p class="rv-diff__eyebrow">Question complete</p>
          <h2>How difficult was it?</h2>
        </div>
        <button type="button" class="rv-diff__close" aria-label="Skip">×</button>
      </div>
      <p class="rv-diff__lede">Rate difficulty to track weak spots and earn XP.</p>
      <div class="rv-diff__val-display">
        <span class="rv-diff__val">2.5</span>
        <span class="rv-diff__val-label">/ 5</span>
      </div>
      <div class="rv-diff__slider-row">
        <input class="rv-diff__slider" type="range" min="0" max="5" step="0.5" value="2.5" />
      </div>
      <div class="rv-diff__toggles">
        <button type="button" class="rv-diff__toggle" data-key="understood" data-on="false">
          <span class="rv-diff__toggle-dot"></span>
          <span class="rv-diff__toggle-label">I understood how to solve it</span>
        </button>
        <button type="button" class="rv-diff__toggle" data-key="firsttry" data-on="false">
          <span class="rv-diff__toggle-dot"></span>
          <span class="rv-diff__toggle-label">First attempt</span>
        </button>
      </div>
      <div class="rv-diff__xp-preview">
        <div class="rv-diff__xp-row">
          <span class="rv-diff__xp-label">+</span><span class="rv-diff__xp-val">25</span><span class="rv-diff__xp-label"> XP</span>
        </div>
        <div class="rv-diff__xp-formula"></div>
      </div>
      <div class="rv-diff__actions">
        <button type="button" class="rv-diff__skip">Skip</button>
        <button type="button" class="rv-diff__submit">Save &amp; earn XP</button>
      </div>
    </div>
  `;

  return popup;
}

export function mountDifficultyPopup(popup, { onSubmit, onSkip, questionStreak = 0, dayStreak = 0, onAfterDismiss = null }) {
  attachGlassToastStyles();
  difficultyPopupActive = true;

  const slider = popup.querySelector(".rv-diff__slider");
  const valDisplay = popup.querySelector(".rv-diff__val");
  const xpDisplay = popup.querySelector(".rv-diff__xp-val");
  const submitBtn = popup.querySelector(".rv-diff__submit");
  const skipBtn = popup.querySelector(".rv-diff__skip");
  const closeBtn = popup.querySelector(".rv-diff__close");
  const toggleBtns = [...popup.querySelectorAll(".rv-diff__toggle")];
  let dismissed = false;

  const getToggleState = (key) => {
    const btn = popup.querySelector(`.rv-diff__toggle[data-key="${key}"]`);
    return btn?.dataset.on === "true";
  };

  const shakeEl = popup.querySelector(".rv-diff__card");

  // difficulty color: 0=light green, 2.5=orange, 5=dark red
  const difficultyColor = (d) => {
    const t = d / 5;
    if (t <= 0.5) {
      // green #4ade80 → orange #f97316
      const u = t * 2;
      const r = Math.round(74  + (249 - 74)  * u);
      const g = Math.round(222 + (115 - 222) * u);
      const b = Math.round(128 + (22  - 128) * u);
      return `rgb(${r},${g},${b})`;
    } else {
      // orange #f97316 → dark red #991b1b
      const u = (t - 0.5) * 2;
      const r = Math.round(249 + (153 - 249) * u);
      const g = Math.round(115 + (27  - 115) * u);
      const b = Math.round(22  + (27  - 22)  * u);
      return `rgb(${r},${g},${b})`;
    }
  };

  const updateXPPreview = () => {
    const difficulty = Number(slider.value);
    const understood = getToggleState("understood");
    const firstTry = getToggleState("firsttry");
    const { base, dayStreakMult, questionStreakMult, total } = calcXP(difficulty, understood, firstTry, questionStreak, dayStreak);
    const max = isMaxXP(difficulty, understood, firstTry);

    xpDisplay.textContent = total;
    const fontSize = 18 + Math.min(total, 150) / 150 * 22;
    xpDisplay.style.fontSize = `${fontSize.toFixed(1)}px`;

    const formulaEl = popup.querySelector(".rv-diff__xp-formula");
    if (formulaEl) {
      formulaEl.textContent = `${base} x ${dayStreakMult.toFixed(1)} (days) x ${questionStreakMult.toFixed(1)} (questions) = ${total} XP`;
    }

    xpDisplay.classList.remove("rv-diff__xp-pop");
    void xpDisplay.offsetWidth;
    xpDisplay.classList.add("rv-diff__xp-pop");

    const fillColor = difficultyColor(difficulty);
    valDisplay.style.color = fillColor;
    slider.style.setProperty("--rv-diff-fill", fillColor);
    slider.style.setProperty("--rv-diff-pct", `${(difficulty / 5) * 100}%`);

    if (max) {
      shakeEl.classList.remove("rv-diff__shaking");
      void shakeEl.offsetWidth;
      shakeEl.classList.add("rv-diff__shaking");
    } else {
      shakeEl.classList.remove("rv-diff__shaking");
    }
  };

  toggleBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.on !== "true";
      btn.dataset.on = String(next);
      btn.classList.toggle("rv-diff__toggle--on", next);
      updateXPPreview();
    });
  });

  const dismiss = (callback) => {
    if (dismissed) return;
    dismissed = true;
    popup.classList.remove("rv-diff--enter");
    popup.classList.add("rv-diff--exit");
    window.removeEventListener("keydown", onKeyDown);
    window.setTimeout(() => {
      popup.remove();
      difficultyPopupActive = false;
      if (typeof onAfterDismiss === "function") onAfterDismiss();
      if (typeof callback === "function") callback();
    }, 300);
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") dismiss(onSkip);
  };

  slider.addEventListener("input", () => {
    valDisplay.textContent = slider.value;
    updateXPPreview();
  });

  submitBtn.addEventListener("click", () => {
    const rating = Number(slider.value);
    const understood = getToggleState("understood");
    const firstTry = getToggleState("firsttry");
    const { total: xp } = calcXP(rating, understood, firstTry, questionStreak, dayStreak);
    dismiss(() => onSubmit({ rating, understood, firstTry, xp }));
  });

  skipBtn.addEventListener("click", () => dismiss(onSkip));
  closeBtn.addEventListener("click", () => dismiss(onSkip));
  window.addEventListener("keydown", onKeyDown);

  updateXPPreview();
  document.documentElement.appendChild(popup);
  requestAnimationFrame(() => popup.classList.add("rv-diff--enter"));
}

export function showDifficultyPopup(questionKey, state, { saveDifficultyRating, onAfterDismiss = null }) {
  if (difficultyPopupActive) return;
  const popup = buildDifficultyPopup();
  mountDifficultyPopup(popup, {
    onSubmit: async (payload) => {
      await saveDifficultyRating(questionKey, payload, state);
    },
    onSkip: () => {},
    questionStreak: state.questionStreak?.current ?? 0,
    dayStreak: state.streak?.currentStreak ?? 0,
    onAfterDismiss
  });
}
