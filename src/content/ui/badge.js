export function renderBadge() {
  if (document.getElementById("rv-gamifier-badge")) return;

  const badge = document.createElement("div");
  badge.id = "rv-gamifier-badge";
  badge.textContent = "RV Gamifier active";
  badge.style.position = "fixed";
  badge.style.bottom = "16px";
  badge.style.right = "16px";
  badge.style.zIndex = "2147483647";
  badge.style.padding = "10px 12px";
  badge.style.borderRadius = "999px";
  badge.style.background = "rgba(17, 24, 39, 0.94)";
  badge.style.color = "#fff";
  badge.style.fontFamily = "system-ui, sans-serif";
  badge.style.fontSize = "12px";
  badge.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.18)";
  badge.style.pointerEvents = "none";
  document.documentElement.appendChild(badge);
}
