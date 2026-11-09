// Content-script-only constants. Shared/domain constants live in src/core/constants.js.
export const QUESTION_TOGGLE_SELECTOR = '[data-analytics-name="toggleQuestionCompletion"]';
export const COMPLETE_ICON_SELECTOR = '[data-testid="CheckCircleIcon"]';
export const NEXT_DATA_SELECTOR = "script#__NEXT_DATA__";

export const SESSION_FLUSH_INTERVAL_MS = 15000;
export const MIN_FLUSH_MS = 1000;
export const ACTIVITY_EVENTS = ["keydown", "pointerdown", "scroll", "wheel"];

export const QUESTION_POLL_INTERVAL_MS = 2000;
export const QUESTION_SYNC_DEBOUNCE_MS = 180;
export const QUESTION_SYNC_MAX_WAIT_MS = 1500;

// sessionStorage flag written by the welcome screen's "Disable for this session".
export const SESSION_DISABLED_KEY = "rv_gamifier_session_disabled";
