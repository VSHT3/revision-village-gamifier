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

function xpForLevel(level) {
  return 100 + (level - 1) * 20;
}

function getLevelInfo(state) {
  const level = Math.max(1, Math.min(50, Number(state?.progression?.level) || 1));
  const xp = Number(state?.progression?.xp) || 0;
  const progressPercent = Math.max(0, Math.min(100, Math.round((xp / xpForLevel(level)) * 100)));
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

function getBraincells(state) {
  return Math.max(0, Number(state?.economy?.braincells) || 0);
}

function getQuestionStreakShields(state) {
  return Math.max(0, Number(state?.inventory?.questionStreakShields) || 0);
}

const CHRONOS_OVERALL_TITLES = [
  { title: "Hour Forger", seconds: 3600 },
  { title: "Day Tamer", seconds: 10800 },
  { title: "Epoch Keeper", seconds: 21600 },
  { title: "Platinum Continuum", seconds: 43200 },
  { title: "Onyx Ascendant", seconds: 86400 }
];

const CHRONOS_QUESTION_BANK_TITLES = [
  { title: "Bank Initiate", seconds: 1800 },
  { title: "Past Paper Hunter", seconds: 7200 },
  { title: "Markscheme Tyrant", seconds: 18000 },
  { title: "Platinum Examiner", seconds: 36000 },
  { title: "Onyx Invigilator", seconds: 72000 }
];

const CHRONOS_SUBJECT_TITLES = [
  { title: "Subject Scout", seconds: 1800 },
  { title: "Subject Keeper", seconds: 7200 },
  { title: "Chronos Lord", seconds: 18000 },
  { title: "Platinum Savant", seconds: 36000 },
  { title: "Onyx Oracle", seconds: 72000 }
];

const TITLE_TIERS = {
  // Level titles
  "Glassborn Novice": "glass",
  "Focus Scribe": "bronze",
  "Question Raider": "silver",
  "Vault Runner": "silver",
  "Chronicle Keeper": "gold",
  "Momentum Baron": "gold",
  "Streak Warden": "gold",
  "Aether Scholar": "platinum",
  "Mythic Solver": "platinum",
  "Chronos Regent": "onyx",
  "Revision Sovereign": "onyx",
  // Overall time titles
  "Hour Forger": "bronze",
  "Day Tamer": "silver",
  "Epoch Keeper": "gold",
  "Platinum Continuum": "platinum",
  "Onyx Ascendant": "onyx",
  // QB titles
  "Bank Initiate": "bronze",
  "Past Paper Hunter": "silver",
  "Markscheme Tyrant": "gold",
  "Platinum Examiner": "platinum",
  "Onyx Invigilator": "onyx",
  // Subject titles
  "Subject Scout": "bronze",
  "Subject Keeper": "silver",
  "Chronos Lord": "gold",
  "Platinum Savant": "platinum",
  "Onyx Oracle": "onyx"
};

function getTitleTier(title) {
  return TITLE_TIERS[title] || "bronze";
}

function getAllAvailableTitles(state) {
  const titles = [];
  const level = Math.max(1, Math.min(50, Number(state?.progression?.level) || 1));

  // Level-based titles — only unlocked if level reached
  for (const entry of LEVEL_TITLES) {
    titles.push({
      title: entry.title,
      source: `Level ${entry.minLevel}+`,
      unlocked: level >= entry.minLevel,
      tier: getTitleTier(entry.title)
    });
  }

  // Time-based titles — check actual time to determine unlock
  const pageTime = getNormalizedPageTime(state?.pageTime ?? {});
  const totalSeconds = getRollupTime(pageTime);
  const questionBankSeconds = getSectionTime(pageTime, "questionbank");

  for (const milestone of CHRONOS_OVERALL_TITLES) {
    titles.push({ title: milestone.title, source: "Overall time", unlocked: totalSeconds >= milestone.seconds, tier: getTitleTier(milestone.title) });
  }
  for (const milestone of CHRONOS_QUESTION_BANK_TITLES) {
    titles.push({ title: milestone.title, source: "Question Bank", unlocked: questionBankSeconds >= milestone.seconds, tier: getTitleTier(milestone.title) });
  }

  const children = getChildren(pageTime);
  for (const segment of children) {
    const subjectSeconds = getRollupTime(pageTime, segment);
    const label = formatSubjectName(segment);
    for (const milestone of CHRONOS_SUBJECT_TITLES) {
      if (subjectSeconds >= milestone.seconds) {
        if (!titles.find((t) => t.title === milestone.title)) {
          titles.push({ title: milestone.title, source: label, unlocked: true, tier: getTitleTier(milestone.title) });
        }
      }
    }
  }

  return titles;
}

function getActiveTitle(state, levelInfo) {
  const override = state?.profile?.titleOverride;
  if (override) {
    const allTitles = getAllAvailableTitles(state);
    const found = allTitles.find((t) => t.title === override && t.unlocked);
    if (found) return override;
  }
  return levelInfo ? levelInfo.title : LEVEL_TITLES[0].title;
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
  getBraincells,
  getQuestionStreakShields,
  getTitleTier,
  getAllAvailableTitles,
  getActiveTitle,
  loadState,
  saveState
};
