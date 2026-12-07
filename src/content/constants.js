// Content-script-only constants. Shared/domain constants live in src/core/constants.js.
export const QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
export const COMPLETE_ICON_SELECTOR = '[data-testid="CheckCircleIcon"]';
export const NEXT_DATA_SELECTOR = "script#__NEXT_DATA__";

// RV's multiple-choice answer row carries no analytics hooks, so it is read structurally:
// single-letter buttons inside the question card, where RV adds an svg mark to the correct
// option (always, once an answer is chosen) and to the chosen one when it is wrong. The
// fill is only used to tell which of two marks is which, never to decide right/wrong.
export const ANSWER_LETTER_PATTERN = /^[A-H]$/;
export const ANSWER_CORRECT_FILL = "#12b76a";
// MUI Rating next to the Easy/Medium/Hard label: aria-label="1.5 Stars" (0-5, half steps).
export const DIFFICULTY_STARS_SELECTOR = '[role="img"][aria-label$=" Stars"]';
export const DIFFICULTY_POINTS_PER_STAR = 20;

export const SESSION_FLUSH_INTERVAL_MS = 15000;
export const MIN_FLUSH_MS = 1000;
export const ACTIVITY_EVENTS = ["keydown", "pointerdown", "scroll", "wheel"];

export const QUESTION_POLL_INTERVAL_MS = 2000;
export const QUESTION_SYNC_DEBOUNCE_MS = 180;
export const QUESTION_SYNC_MAX_WAIT_MS = 1500;

// sessionStorage flag written by the welcome screen's "Disable for this session".
export const SESSION_DISABLED_KEY = "rv_gamifier_session_disabled";
