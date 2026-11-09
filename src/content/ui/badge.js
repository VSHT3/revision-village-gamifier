import { attachStyles } from "./styles.js";

const BADGE_ID = "rv-gamifier-badge";
const PULSE_CLASS = "rv-levelup-badge-pulse";

let pulseTimer = null;

export function renderBadge() {
  if (document.getElementById(BADGE_ID)) return;
  attachStyles();

  const badge = document.createElement("div");
  badge.id = BADGE_ID;
  badge.textContent = "RV Gamifier active";
  document.documentElement.appendChild(badge);
}

export function removeBadge() {
  if (pulseTimer !== null) {
    window.clearTimeout(pulseTimer);
    pulseTimer = null;
  }
  document.getElementById(BADGE_ID)?.remove();
}

export function pulseBadge() {
  const badge = document.getElementById(BADGE_ID);
  if (!badge) return;

  if (pulseTimer !== null) window.clearTimeout(pulseTimer);
  badge.classList.remove(PULSE_CLASS);
  // Force a reflow so the animation restarts on repeated level-ups.
  void badge.offsetWidth;
  badge.classList.add(PULSE_CLASS);
  pulseTimer = window.setTimeout(() => {
    pulseTimer = null;
    document.getElementById(BADGE_ID)?.classList.remove(PULSE_CLASS);
  }, 900);
}
