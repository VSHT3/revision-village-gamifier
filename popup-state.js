const RV_STORAGE_KEY = "rv_gamifier_state";
const LEVEL_SEGMENTS = new Set(["sl", "hl"]);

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

function normalizeTrackedPath(path) {
  if (!path) return null;

  const segments = path
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/-(sl|hl)$/i, ""))
    .filter((segment) => segment && !LEVEL_SEGMENTS.has(segment.toLowerCase()));

  return segments.length > 0 ? segments.join("/") : null;
}

function getNormalizedPageTime(pageTime) {
  if (!pageTime) return {};

  const normalized = {};
  for (const [path, ms] of Object.entries(pageTime)) {
    const key = normalizeTrackedPath(path);
    if (!key) continue;
    normalized[key] = (normalized[key] ?? 0) + ms;
  }

  return normalized;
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

function hasChildren(pageTime, prefix) {
  if (!pageTime || !prefix) return false;
  const search = prefix + "/";
  return Object.keys(pageTime).some((key) => key.startsWith(search));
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
const SUBJECT_LABELS = {
  "ib-biology": "Bio",
  "ib-math": "Math",
  "ib-mathematics": "Math",
  "ib-chemistry": "Chem",
  "ib-physics": "Physics"
};
const LEVEL_TITLES = [
  { minLevel: 1, title: "Glassborn Novice" },
  { minLevel: 5, title: "Focus Scribe" },
  { minLevel: 10, title: "Question Raider" },
  { minLevel: 15, title: "Vault Runner" },
  { minLevel: 20, title: "Chronicle Keeper" },
  { minLevel: 25, title: "Momentum Baron" },
  { minLevel: 30, title: "Streak Warden" },
  { minLevel: 35, title: "Aether Scholar" },
  { minLevel: 40, title: "Mythic Solver" },
  { minLevel: 45, title: "Chronos Regent" },
  { minLevel: 50, title: "Revision Sovereign" }
];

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

function formatSubjectName(seg) {
  return SUBJECT_LABELS[seg] || formatSegment(seg.replace(/^ib-/, ""));
}

function getCurrentPageQuestionProgress(state) {
  const currentPath = normalizeTrackedPath(state?.currentQuestionPagePath || state?.currentPagePath);
  if (!currentPath) return null;

  const progress = state?.pageQuestionProgress?.[currentPath];
  if (!progress) return null;

  return {
    path: currentPath,
    completed: progress.completed ?? 0,
    total: progress.total ?? 0,
    updatedAt: progress.updatedAt ?? null
  };
}

function formatPathLabel(path) {
  if (!path) return "Current Page";

  const segments = path.split("/").filter(Boolean);
  const lastSegment = segments[segments.length - 1];
  if (!lastSegment) return "Current Page";

  if (segments.length === 1) return formatSubjectName(lastSegment);
  return formatSegment(lastSegment);
}

function getLevelInfo(state) {
  const level = Math.max(1, Math.min(50, Number(state?.progression?.level) || 1));
  const progressPercent = Math.max(0, Math.min(100, Number(state?.progression?.progressPercent) || 0));
  const nextLevel = Math.min(50, level + 1);

  let title = LEVEL_TITLES[0].title;
  for (const entry of LEVEL_TITLES) {
    if (level >= entry.minLevel) title = entry.title;
  }

  const nextTitleEntry = LEVEL_TITLES.find((entry) => entry.minLevel > level) || null;

  return {
    level,
    title,
    progressPercent,
    nextLevel,
    nextTitle: nextTitleEntry?.title || "Max Title Reached",
    nextTitleLevel: nextTitleEntry?.minLevel || null
  };
}

function getProfileName(state) {
  return state?.profile?.name?.trim() || null;
}

async function loadState() {
  const result = await chrome.storage.local.get(RV_STORAGE_KEY);
  return result[RV_STORAGE_KEY] ?? null;
}

async function saveState(state) {
  await chrome.storage.local.set({ [RV_STORAGE_KEY]: state });
}

window.RVPopupState = {
  RV_STORAGE_KEY,
  formatTime,
  getTimeAchievements,
  normalizeTrackedPath,
  getNormalizedPageTime,
  getRollupTime,
  getChildren,
  hasChildren,
  getSectionTime,
  formatSegment,
  formatSubjectName,
  getCurrentPageQuestionProgress,
  formatPathLabel,
  getLevelInfo,
  getProfileName,
  loadState,
  saveState
};
