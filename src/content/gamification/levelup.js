import { attachGlassToastStyles } from "../ui/styles.js";
import { playExtensionSound } from "../utils/audio.js";

export function onLevelUp(prevLevel, newLevel, state) {
  pulseLevelBadge(state);
  playLevelUpSound();
  if (newLevel % 5 === 0) {
    showLevelUpOverlay(newLevel);
  }
}

export function pulseLevelBadge(state) {
  state.levelUpPending = true;
}

export function playLevelUpSound() {
  playExtensionSound("levelup.mp3", 0.55);
}

export function getLevelUpTier(level) {
  if (level >= 50) return {
    name: "Legendary", emoji: "👑",
    particleCount: 40, particleDist: [100, 200],
    colors: ["#fef08a", "#fbbf24", "#ffffff", "#f0abfc", "#c084fc", "#818cf8"],
    cardBg: "linear-gradient(160deg, rgba(60,0,80,0.96), rgba(139,92,246,0.88))",
    glow: "rgba(192,132,252,0.6)",
    border: "rgba(192,132,252,0.5)",
    numColor: "#f0abfc",
    numShadow: "0 0 60px rgba(192,132,252,0.8), 0 4px 20px rgba(0,0,0,0.5)",
    autoDismiss: 9000
  };
  if (level >= 30) return {
    name: "Elite", emoji: "💎",
    particleCount: 30, particleDist: [80, 160],
    colors: ["#7dd3fc", "#38bdf8", "#ffffff", "#bae6fd", "#fef08a"],
    cardBg: "linear-gradient(160deg, rgba(0,30,70,0.96), rgba(14,116,144,0.88))",
    glow: "rgba(56,189,248,0.5)",
    border: "rgba(56,189,248,0.4)",
    numColor: "#7dd3fc",
    numShadow: "0 0 50px rgba(56,189,248,0.7), 0 4px 16px rgba(0,0,0,0.5)",
    autoDismiss: 8000
  };
  if (level >= 15) return {
    name: "Advanced", emoji: "🔥",
    particleCount: 22, particleDist: [70, 130],
    colors: ["#fb923c", "#fbbf24", "#ffffff", "#fde68a", "#f97316"],
    cardBg: "linear-gradient(160deg, rgba(70,20,0,0.96), rgba(194,65,12,0.88))",
    glow: "rgba(251,146,60,0.5)",
    border: "rgba(251,146,60,0.4)",
    numColor: "#fdba74",
    numShadow: "0 0 44px rgba(251,146,60,0.65), 0 4px 16px rgba(0,0,0,0.4)",
    autoDismiss: 7000
  };
  return {
    name: "Milestone", emoji: "⭐",
    particleCount: 14, particleDist: [60, 110],
    colors: ["#fbbf24", "#fef08a", "#f59e0b", "#ffffff"],
    cardBg: "linear-gradient(160deg, rgba(60,30,0,0.96), rgba(161,98,7,0.88))",
    glow: "rgba(234,179,8,0.4)",
    border: "rgba(234,179,8,0.35)",
    numColor: "#fef08a",
    numShadow: "0 0 40px rgba(250,204,21,0.6), 0 4px 16px rgba(0,0,0,0.4)",
    autoDismiss: 6000
  };
}

export function showLevelUpOverlay(level) {
  if (document.getElementById("rv-levelup-overlay")) return;
  attachGlassToastStyles();

  const tier = getLevelUpTier(level);

  const particles = Array.from({ length: tier.particleCount }, (_, i) => {
    const angle = (i / tier.particleCount) * 360 + Math.random() * 15;
    const rad = (angle * Math.PI) / 180;
    const [minD, maxD] = tier.particleDist;
    const dist = minD + Math.random() * (maxD - minD);
    const tx = Math.round(Math.cos(rad) * dist);
    const ty = Math.round(-Math.abs(Math.sin(rad) * dist) - 30);
    const color = tier.colors[i % tier.colors.length];
    const size = (4 + Math.random() * 5) | 0;
    const dur = 700 + Math.floor(Math.random() * 500);
    const delay = Math.floor(Math.random() * 300);
    return `<div class="rv-levelup-overlay__particle" style="left:calc(50% + ${tx / 2}px);--tx:${tx}px;--ty:${ty}px;--dur:${dur}ms;--delay:${delay}ms;background:${color};width:${size}px;height:${size}px;"></div>`;
  }).join("");

  const overlay = document.createElement("div");
  overlay.id = "rv-levelup-overlay";
  overlay.innerHTML = `
    <div class="rv-levelup-overlay__card" style="
      background: linear-gradient(135deg, rgba(255,255,255,0.22), rgba(255,255,255,0.04)), ${tier.cardBg};
      box-shadow: 0 32px 72px ${tier.glow}, 0 0 0 1px ${tier.border}, inset 0 1px 0 rgba(255,255,255,0.28);
      border-color: ${tier.border};
    ">
      <div class="rv-levelup-overlay__shine"></div>
      <div class="rv-levelup-overlay__particles">${particles}</div>
      <p class="rv-levelup-overlay__eyebrow">${tier.emoji} ${tier.name} milestone</p>
      <span class="rv-levelup-overlay__level-num" style="color:${tier.numColor};text-shadow:${tier.numShadow}">${level}</span>
      <p class="rv-levelup-overlay__label">Level reached</p>
      <p class="rv-levelup-overlay__title">Keep pushing.</p>
      <button class="rv-levelup-overlay__dismiss" style="border-color:${tier.border};color:${tier.numColor}" type="button">Continue →</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const dismiss = () => {
    overlay.style.transition = "opacity 280ms ease";
    overlay.style.opacity = "0";
    setTimeout(() => overlay.remove(), 300);
  };

  overlay.querySelector(".rv-levelup-overlay__dismiss").addEventListener("click", dismiss);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) dismiss(); });

  const onKey = (e) => { if (e.key === "Escape") { window.removeEventListener("keydown", onKey); dismiss(); } };
  window.addEventListener("keydown", onKey);

  setTimeout(dismiss, tier.autoDismiss);
}
