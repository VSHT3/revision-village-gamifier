import { RV_STORAGE_KEY } from "../constants.js";
import { normalizeState, syncStateInPlace } from "./schema.js";
import { stopTrackingOnContextLoss } from "../utils/errors.js";

export async function loadState() {
  const result = await chrome.storage.local.get(RV_STORAGE_KEY);
  return normalizeState(result[RV_STORAGE_KEY]);
}

export async function saveState(state) {
  try {
    const latest = await loadState();
    const nextState = normalizeState({
      ...latest,
      ...state,
      profile: {
        ...(state.profile ?? {}),
        ...(latest.profile ?? {})
      },
      pageTime: {
        ...(latest.pageTime ?? {}),
        ...(state.pageTime ?? {})
      },
      pageQuestionProgress: {
        ...(latest.pageQuestionProgress ?? {}),
        ...(state.pageQuestionProgress ?? {})
      },
      questionDifficulty: {
        ...(latest.questionDifficulty ?? {}),
        ...(state.questionDifficulty ?? {})
      },
      economy: {
        ...(latest.economy ?? {}),
        ...(state.economy ?? {})
      },
      inventory: {
        ...(latest.inventory ?? {}),
        ...(state.inventory ?? {})
      },
      streak: {
        ...{ currentStreak: 0, lastStreakDate: null, longestStreak: 0 },
        ...(latest.streak ?? {}),
        ...(state.streak ?? {})
      }
    });

    syncStateInPlace(state, nextState);
    await chrome.storage.local.set({ [RV_STORAGE_KEY]: nextState });
    return true;
  } catch (error) {
    stopTrackingOnContextLoss();
    return false;
  }
}
