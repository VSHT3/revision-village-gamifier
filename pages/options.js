let currentState = null;
let saveInFlight = false;

function markDirty(event) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.dataset.dirty = "true";
}

function clearDirty(element) {
  if (element) delete element.dataset.dirty;
}

function isBusy(element) {
  if (!element) return false;
  return element === document.activeElement || element.dataset.dirty === "true";
}

function renderSummary(state) {
  const summary = document.getElementById("options-summary");
  if (!summary) return;

  const { escapeHtml, formatTime, getBraincells, getQuestionStreakShields, getLevelInfo } = window.RVPopupState;
  const levelInfo = getLevelInfo(state);
  const rows = [
    ["Level", `${levelInfo.level} · ${levelInfo.rank.name}`],
    ["Total Time", formatTime(state?.timeSpentSeconds ?? 0)],
    ["Questions", String(Object.keys(state?.questions ?? {}).length)],
    ["Achievements", String(state?.achievements?.length ?? 0)],
    ["Focus Milestones", String(window.RVPopupState.getFocusMilestones(state))],
    ["Visited Pages", String(Math.max(0, Math.floor(Number(state?.visitedPages) || 0)))],
    ["Braincells", `${getBraincells(state)} BC`],
    ["Qn Shields", String(getQuestionStreakShields(state))]
  ];

  summary.innerHTML = rows
    .map(([label, value]) => `
      <article class="options-summary__item">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
      </article>
    `)
    .join("");
}

function updateStatus(message, syncLabel) {
  const status = document.getElementById("options-status");
  const syncState = document.getElementById("options-sync-state");
  if (status) status.textContent = message;
  if (syncState && syncLabel) syncState.textContent = syncLabel;
}

function populateTitleSelect(state) {
  const select = document.getElementById("title-select");
  if (!select || isBusy(select)) return;

  const { escapeHtml, getAvailableTitles, getLevelInfo } = window.RVPopupState;
  const titles = getAvailableTitles(state).filter((entry) => entry.unlocked);
  const currentOverride = state?.profile?.titleOverride || "";
  const autoTitle = getLevelInfo(state).rank.name;

  select.innerHTML = `<option value="">${escapeHtml(autoTitle)} (auto)</option>` +
    titles
      .map((entry) => `<option value="${escapeHtml(entry.title)}"${entry.title === currentOverride ? " selected" : ""}>${escapeHtml(entry.title)} · ${escapeHtml(entry.source)}</option>`)
      .join("");
}

function render(state) {
  currentState = state;

  const { getProfileName, getLevelInfo, getActiveTitle, getDailyGoal } = window.RVPopupState;
  const profileName = getProfileName(state) || "";
  const nameInput = document.getElementById("profile-name");
  const goalInput = document.getElementById("daily-goal");
  const heroTitle = document.getElementById("options-hero-title");

  if (nameInput && !isBusy(nameInput)) nameInput.value = profileName;
  if (goalInput && !isBusy(goalInput)) goalInput.value = String(getDailyGoal(state));

  if (heroTitle) {
    const activeTitle = getActiveTitle(state, getLevelInfo(state));
    heroTitle.textContent = profileName ? `${profileName}, ${activeTitle}` : activeTitle;
  }

  populateTitleSelect(state);
  renderSummary(state);

  const syncState = document.getElementById("options-sync-state");
  if (syncState) syncState.textContent = state ? "Synced" : "Waiting";
}

async function saveProfile(event) {
  event.preventDefault();
  if (saveInFlight) return;

  const nameInput = document.getElementById("profile-name");
  const titleSelect = document.getElementById("title-select");
  if (!nameInput) return;

  saveInFlight = true;
  try {
    const { state } = await window.RVPopupState.dispatch({
      type: "setProfile",
      name: nameInput.value,
      titleOverride: titleSelect?.value || null
    });
    clearDirty(nameInput);
    clearDirty(titleSelect);
    render(state);
    updateStatus(
      state?.profile?.name
        ? `Saved display name: ${state.profile.name}`
        : "Saved. The display name is now cleared.",
      "Synced"
    );
  } finally {
    saveInFlight = false;
  }
}

async function saveDailyGoal(event) {
  event.preventDefault();
  if (saveInFlight) return;

  const goalInput = document.getElementById("daily-goal");
  const goal = Number(goalInput?.value);
  if (!goalInput || !Number.isFinite(goal) || goal < 1 || goal > 100) {
    updateStatus("Enter a daily goal between 1 and 100 questions.", "Error");
    return;
  }

  saveInFlight = true;
  try {
    const { state } = await window.RVPopupState.dispatch({
      type: "setSettings",
      dailyGoal: Math.round(goal)
    });
    clearDirty(goalInput);
    render(state);
    updateStatus(`Daily goal set to ${state?.settings?.dailyGoal ?? Math.round(goal)} questions.`, "Synced");
  } finally {
    saveInFlight = false;
  }
}

async function addManualTime(event) {
  event.preventDefault();
  if (saveInFlight) return;

  const input = document.getElementById("manual-minutes");
  const minutes = Number(input?.value);
  if (!input || !Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
    updateStatus("Enter between 1 and 600 minutes.", "Error");
    return;
  }

  saveInFlight = true;
  try {
    const { state } = await window.RVPopupState.dispatch({
      type: "addManualTime",
      minutes: Math.round(minutes)
    });
    clearDirty(input);
    render(state);
    updateStatus(`Added ${Math.round(minutes)} minute${Math.round(minutes) === 1 ? "" : "s"} of tracked study time.`, "Synced");
  } finally {
    saveInFlight = false;
  }
}

async function resetProgress() {
  const confirmed = window.confirm(
    "Reset all tracked progress?\n\nThis clears XP, levels, braincells, shields, streaks, study time, " +
      "completed questions, skills and achievements. Your display name, title and daily goal are kept.\n\n" +
      "This cannot be undone."
  );
  if (!confirmed) return;

  const { state } = await window.RVPopupState.dispatch({ type: "reset" });
  render(state);
  updateStatus("Progress was reset. Profile and settings were kept.", "Synced");
}

function bindForm(id, handler, failureMessage) {
  const form = document.getElementById(id);
  if (!form) return;
  form.addEventListener("submit", (event) => {
    handler(event).catch((error) => {
      console.error(`Revision Village Gamifier ${id} failed:`, error);
      updateStatus(`${failureMessage} ${error?.message ?? ""}`.trim(), "Error");
    });
  });
}

async function initialize() {
  render(await window.RVPopupState.loadState());

  for (const id of ["profile-name", "title-select", "daily-goal", "manual-minutes"]) {
    const element = document.getElementById(id);
    if (!element) continue;
    element.addEventListener("input", markDirty);
    element.addEventListener("change", markDirty);
  }

  bindForm("options-form", saveProfile, "Unable to save the profile.");
  bindForm("goal-form", saveDailyGoal, "Unable to save the daily goal.");
  bindForm("time-adjust-form", addManualTime, "Unable to add manual study time.");

  const resetButton = document.getElementById("reset-progress");
  if (resetButton) {
    resetButton.addEventListener("click", () => {
      resetProgress().catch((error) => {
        console.error("Revision Village Gamifier reset failed:", error);
        updateStatus(`Unable to reset progress. ${error?.message ?? ""}`.trim(), "Error");
      });
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const stateChange = changes?.[window.RVPopupState.RV_STORAGE_KEY];
    if (!stateChange) return;
    render(window.RVPopupState.normalizeState(stateChange.newValue ?? null));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initialize().catch((error) => {
    console.error("Revision Village Gamifier options failed:", error);
    updateStatus("Unable to load extension settings.", "Error");
  });
});
