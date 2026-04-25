import { QUESTION_TOGGLE_SELECTOR } from "../constants.js";
import { getLeafPath, parseAnalyticsAttrs } from "../utils/url.js";
import { saveState } from "../state/storage.js";
import { updateStreak } from "./streak.js";

let pendingDifficultyTimer = null;

export function getQuestionCompletionSnapshot() {
  const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
  const questions = new Map();

  for (const button of buttons) {
    const analyticsSource = button.closest(QUESTION_TOGGLE_SELECTOR) || button;
    const analytics = parseAnalyticsAttrs(analyticsSource.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef;
    if (!questionKey) continue;

    const existing = questions.get(questionKey) || {
      questionId: analytics.questionId || null,
      questionRef: analytics.questionRef || null,
      completed: false
    };

    const completionHost = button.closest("button, [role='button'], .MuiStack-root") || button;
    const isComplete = Boolean(completionHost.querySelector('[data-testid="CheckCircleIcon"]'));
    if (isComplete) existing.completed = true;
    questions.set(questionKey, existing);
  }

  const total = questions.size;
  const completed = [...questions.values()].filter((question) => question.completed).length;

  return { total, completed };
}

export function getDetailedQuestionSnapshot() {
  const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
  const result = new Map();

  buttons.forEach((button, index) => {
    const analytics = parseAnalyticsAttrs(button.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef || `${getLeafPath()}:${index}`;
    const completionHost = button.closest("button, [role='button'], .MuiStack-root") || button;
    const completed = Boolean(completionHost.querySelector('[data-testid="CheckCircleIcon"]'));
    result.set(questionKey, { completed, index });
  });

  return result;
}

export async function syncQuestionProgress(state) {
  const currentPath = getLeafPath();
  state.currentPagePath = currentPath;
  state.pageQuestionProgress = state.pageQuestionProgress ?? {};

  if (!currentPath) return saveState(state);

  const snapshot = getQuestionCompletionSnapshot();
  if (snapshot.total === 0) {
    state.currentQuestionPagePath = null;
    return saveState(state);
  }

  const prevCompleted = state.pageQuestionProgress[currentPath]?.completed ?? 0;
  state.pageQuestionProgress[currentPath] = {
    completed: snapshot.completed,
    total: snapshot.total,
    updatedAt: new Date().toISOString()
  };
  state.currentQuestionPagePath = currentPath;

  if (snapshot.completed > 0 && prevCompleted === 0) {
    updateStreak(state);
  }

  return saveState(state);
}

export function attachToggleClickListeners(state, getStopped, showDifficultyPopup) {
  const onClick = (event) => {
    if (getStopped()) return;
    const target = event.target instanceof Element
      ? event.target.closest(QUESTION_TOGGLE_SELECTOR)
      : null;
    if (!target) return;

    const buttons = [...document.querySelectorAll(QUESTION_TOGGLE_SELECTOR)];
    const buttonIndex = buttons.indexOf(target);
    const analytics = parseAnalyticsAttrs(target.getAttribute("data-analytics-attrs"));
    const questionKey = analytics.questionId || analytics.questionRef || `${getLeafPath()}:${buttonIndex}`;

    const beforeMap = getDetailedQuestionSnapshot();

    if (pendingDifficultyTimer) window.clearTimeout(pendingDifficultyTimer);
    pendingDifficultyTimer = window.setTimeout(() => {
      const afterMap = getDetailedQuestionSnapshot();
      const before = beforeMap.get(questionKey);
      const after = afterMap.get(questionKey);
      if (before && after && !before.completed && after.completed) {
        showDifficultyPopup(questionKey, state);
      }
    }, 220);
  };

  document.documentElement.addEventListener("click", onClick, true);
  return () => {
    if (pendingDifficultyTimer) window.clearTimeout(pendingDifficultyTimer);
    document.documentElement.removeEventListener("click", onClick, true);
  };
}
