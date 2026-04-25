let currentState = null;
const ACHIEVEMENT_INTERVAL_SECONDS = 300;
const MANUAL_TIME_PATH = "manual/testing-session";

function getProfileInput() {
  return document.getElementById("profile-name");
}

function getManualMinutesInput() {
  return document.getElementById("manual-minutes");
}

function buildFocusAchievements(totalSeconds, existingAchievements) {
  const nonFocusAchievements = (existingAchievements ?? []).filter(
    (achievement) => achievement.type !== "focus-milestone"
  );
  const focusAchievementsById = new Map(
    (existingAchievements ?? [])
      .filter((achievement) => achievement.type === "focus-milestone")
      .map((achievement) => [achievement.id, achievement])
  );
  const milestoneCount = Math.floor((totalSeconds ?? 0) / ACHIEVEMENT_INTERVAL_SECONDS);

  for (let milestoneIndex = 1; milestoneIndex <= milestoneCount; milestoneIndex += 1) {
    const milestoneSeconds = milestoneIndex * ACHIEVEMENT_INTERVAL_SECONDS;
    const achievementId = `focus-${milestoneSeconds}`;
    if (!focusAchievementsById.has(achievementId)) {
      focusAchievementsById.set(achievementId, {
        id: achievementId,
        type: "focus-milestone",
        title: `${milestoneSeconds / 60}-minute focus`,
        unlockedAt: new Date().toISOString()
      });
    }
  }

  return [...nonFocusAchievements, ...focusAchievementsById.values()];
}

function renderSummary(state) {
  const summary = document.getElementById("options-summary");
  if (!summary) return;

  summary.innerHTML = `
    <article class="options-summary__item">
      <span>Total Time</span>
      <strong>${window.RVPopupState.formatTime(state?.timeSpentSeconds ?? 0)}</strong>
    </article>
    <article class="options-summary__item">
      <span>Achievements</span>
      <strong>${state?.achievements?.length ?? 0}</strong>
    </article>
    <article class="options-summary__item">
      <span>Visited Pages</span>
      <strong>${state?.visitedPages ?? 0}</strong>
    </article>
    <article class="options-summary__item">
      <span>Braincells</span>
      <strong>${window.RVPopupState.getBraincells(state)} BC</strong>
    </article>
    <article class="options-summary__item">
      <span>Qn Shields</span>
      <strong>${window.RVPopupState.getQuestionStreakShields(state)}</strong>
    </article>
  `;
}

function updateStatus(message, syncLabel) {
  const status = document.getElementById("options-status");
  const syncState = document.getElementById("options-sync-state");

  if (status) status.textContent = message;
  if (syncState) syncState.textContent = syncLabel;
}

function populateTitleSelect(state) {
  const select = document.getElementById("title-select");
  if (!select || select === document.activeElement) return;

  const allTitles = window.RVPopupState.getAllAvailableTitles(state);
  const currentOverride = state?.profile?.titleOverride || "";
  const levelInfo = window.RVPopupState.getLevelInfo(state);
  const defaultTitle = levelInfo.title;

  select.innerHTML = `<option value="">${defaultTitle} (auto)</option>` +
    allTitles
      .filter((t) => t.unlocked)
      .map((t) => `<option value="${t.title}" ${t.title === currentOverride ? "selected" : ""}>${t.title} · ${t.source}</option>`)
      .join("");
}

function render(state) {
  currentState = state;

  const profileName = window.RVPopupState.getProfileName(state) || "";
  const input = getProfileInput();
  const heroTitle = document.getElementById("options-hero-title");

  if (input && input !== document.activeElement) {
    input.value = profileName;
  }

  if (heroTitle) {
    const levelInfo = window.RVPopupState.getLevelInfo(state);
    const activeTitle = window.RVPopupState.getActiveTitle(state, levelInfo);
    heroTitle.textContent = profileName ? `${profileName}, ${activeTitle}` : activeTitle;
  }

  populateTitleSelect(state);
  renderSummary(state);

  updateStatus(
    profileName
      ? `Current display name: ${profileName}`
      : "Choose the name shown in the rank hero inside the extension.",
    state ? "Synced" : "Waiting"
  );
}

async function loadLatestState() {
  const latestState = await window.RVPopupState.loadState();
  return latestState ? { ...latestState } : {};
}

async function saveProfileName(event) {
  event.preventDefault();

  const input = getProfileInput();
  const titleSelect = document.getElementById("title-select");
  if (!input) return;

  const nextState = await loadLatestState();
  nextState.profile = { ...(nextState.profile || {}) };
  nextState.profile.name = input.value.trim() || null;
  nextState.profile.titleOverride = titleSelect?.value || null;

  await window.RVPopupState.saveState(nextState);
  render(nextState);
  updateStatus(
    nextState.profile.name
      ? `Saved display name: ${nextState.profile.name}`
      : "Saved. The display name is now cleared.",
    "Synced"
  );
}

async function addManualTime(event) {
  event.preventDefault();

  const input = getManualMinutesInput();
  const minutes = Number(input?.value);
  if (!input || !Number.isFinite(minutes) || minutes <= 0) {
    updateStatus("Enter a positive number of minutes to add.", "Error");
    return;
  }

  const nextState = await loadLatestState();
  const addedMs = Math.round(minutes * 60 * 1000);
  const nextSeconds = Math.floor(((nextState.timeSpentMs ?? 0) + addedMs) / 1000);
  const targetPath = nextState.currentQuestionPagePath || nextState.currentPagePath || MANUAL_TIME_PATH;

  nextState.timeSpentMs = (nextState.timeSpentMs ?? 0) + addedMs;
  nextState.timeSpentSeconds = nextSeconds;
  nextState.pageTime = { ...(nextState.pageTime || {}) };
  nextState.pageTime[targetPath] = (nextState.pageTime[targetPath] ?? 0) + addedMs;
  nextState.achievements = buildFocusAchievements(nextSeconds, nextState.achievements);

  await window.RVPopupState.saveState(nextState);
  render(nextState);
  updateStatus(
    `Added ${minutes} minute${minutes === 1 ? "" : "s"} of tracked study time.`,
    "Synced"
  );
}

async function resetTrackedProgress() {
  const shouldReset = window.confirm(
    "Reset achievements and all tracked time stats? This cannot be undone."
  );
  if (!shouldReset) return;

  const nextState = await loadLatestState();
  nextState.timeSpentMs = 0;
  nextState.timeSpentSeconds = 0;
  nextState.achievements = [];
  nextState.pageTime = {};
  nextState.currentPagePath = null;
  nextState.currentQuestionPagePath = null;
  nextState.pageQuestionProgress = {};
  nextState.questionDifficulty = {};
  nextState.progression = { level: 1, xp: 0, progressPercent: 0 };
  nextState.economy = { braincells: 0 };
  nextState.inventory = { questionStreakShields: 0 };

  await window.RVPopupState.saveState(nextState);
  render(nextState);
  updateStatus("Tracked achievements and time stats were reset.", "Synced");
}

async function initialize() {
  const state = await window.RVPopupState.loadState();
  render(state);

  const form = document.getElementById("options-form");
  if (form) {
    form.addEventListener("submit", (event) => {
      saveProfileName(event).catch((error) => {
        console.error("Revision Village Gamifier options save failed:", error);
        updateStatus("Unable to save the display name.", "Error");
      });
    });
  }

  const timeAdjustForm = document.getElementById("time-adjust-form");
  if (timeAdjustForm) {
    timeAdjustForm.addEventListener("submit", (event) => {
      addManualTime(event).catch((error) => {
        console.error("Revision Village Gamifier manual time update failed:", error);
        updateStatus("Unable to add manual study time.", "Error");
      });
    });
  }

  const resetButton = document.getElementById("reset-progress");
  if (resetButton) {
    resetButton.addEventListener("click", () => {
      resetTrackedProgress().catch((error) => {
        console.error("Revision Village Gamifier reset failed:", error);
        updateStatus("Unable to reset tracked progress.", "Error");
      });
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (!changes?.rv_gamifier_state) return;

    render(changes.rv_gamifier_state.newValue ?? null);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier options failed:", error);
    updateStatus("Unable to load extension settings.", "Error");
  });
});
