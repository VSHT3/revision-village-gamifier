const RV_STORAGE_KEY = "rv_gamifier_state";

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

function getTimeAchievements(state) {
  return (state?.achievements ?? []).filter((a) => a.type === "focus-milestone");
}

function getRollupTime(pageTime, prefix) {
  if (!pageTime) return 0;
  const search = prefix ? prefix + "/" : "";
  let total = 0;
  for (const [key, ms] of Object.entries(pageTime)) {
    if (!prefix || key === prefix || key.startsWith(search)) total += ms;
  }
  return Math.floor(total / 1000);
}

function getChildren(pageTime, prefix) {
  if (!pageTime) return [];
  const search = prefix ? prefix + "/" : "";
  const results = new Set();
  for (const key of Object.keys(pageTime)) {
    if (prefix && key !== prefix && !key.startsWith(search)) continue;
    const rest = key.slice(search.length);
    const next = rest.split("/")[0];
    if (next) results.add(next);
  }
  return [...results].sort();
}

function getSectionTime(pageTime, sectionName) {
  if (!pageTime) return 0;
  const needle = "/" + sectionName + "/";
  let total = 0;
  for (const [key, ms] of Object.entries(pageTime)) {
    if (("/" + key + "/").includes(needle)) total += ms;
  }
  return Math.floor(total / 1000);
}

const SEGMENT_ACRONYMS = new Set(["ib", "sl", "hl", "aa", "ai", "dp", "myp"]);

function formatSegment(seg) {
  return seg
    .split("-")
    .map((word) =>
      SEGMENT_ACRONYMS.has(word.toLowerCase())
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");
}

async function loadState() {
  const result = await chrome.storage.local.get(RV_STORAGE_KEY);
  return result[RV_STORAGE_KEY] ?? null;
}

window.RVPopupState = {
  formatTime,
  getTimeAchievements,
  getRollupTime,
  getChildren,
  getSectionTime,
  formatSegment,
  loadState
};
