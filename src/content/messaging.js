import { RV_STORAGE_KEY, RV_DISABLED_KEY } from "../core/constants.js";
import { isInvalidatedError, stopTrackingOnContextLoss } from "./utils/errors.js";

// Single writer (contract §1): the content script never writes rv_gamifier_state.
// Every mutation goes to the background service worker as an event.
export async function dispatch(event) {
  try {
    const response = await chrome.runtime.sendMessage({ type: "rv:dispatch", event });
    if (!response) return { ok: false, error: "no response" };
    if (!response.ok) {
      console.warn("RV Gamifier: event rejected", event?.type, response.error);
    }
    return response;
  } catch (error) {
    if (isInvalidatedError(error)) {
      stopTrackingOnContextLoss();
      return { ok: false, error: "extension context invalidated" };
    }
    // Transient failure: log and keep tracking (audit M1).
    console.warn("RV Gamifier: dispatch failed", event?.type, error);
    return { ok: false, error: String(error?.message ?? error) };
  }
}

export async function readState() {
  try {
    const result = await chrome.storage.local.get(RV_STORAGE_KEY);
    return result?.[RV_STORAGE_KEY] ?? null;
  } catch (error) {
    if (isInvalidatedError(error)) stopTrackingOnContextLoss();
    else console.warn("RV Gamifier: state read failed", error);
    return null;
  }
}

export async function readDisabledFlag() {
  try {
    const result = await chrome.storage.local.get(RV_DISABLED_KEY);
    return result?.[RV_DISABLED_KEY] === true;
  } catch (error) {
    if (!isInvalidatedError(error)) console.warn("RV Gamifier: disabled-flag read failed", error);
    return true;
  }
}

const SESSION_PORT_NAME = "rv:session";
const PORT_RECONNECT_MS = 1000;

// Long-lived port whose disconnect is the page's "session ended" signal: the background
// dispatches `endSession { sessionId }` when it drops, which survives same-tab navigation
// (a fire-and-forget sendMessage from pagehide does not). A deliberate stop that must not
// break the streak sends `detach` first.
export function openSessionPort(sessionId) {
  let port = null;
  let closed = false;
  let lastConnectAt = 0;
  let retryTimer = null;

  function contextAlive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch (error) {
      return false;
    }
  }

  function connect() {
    if (closed) return;
    if (!contextAlive()) {
      closed = true;
      stopTrackingOnContextLoss();
      return;
    }

    const wait = PORT_RECONNECT_MS - (Date.now() - lastConnectAt);
    if (wait > 0) {
      if (retryTimer === null) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          connect();
        }, wait);
      }
      return;
    }

    lastConnectAt = Date.now();
    try {
      const opened = chrome.runtime.connect({ name: SESSION_PORT_NAME });
      port = opened;
      opened.onDisconnect.addListener(() => {
        if (port === opened) port = null;
        // The service worker was restarted while this page is still tracking:
        // reconnect with the SAME sessionId so the session is not split.
        connect();
      });
      opened.postMessage({ type: "start", sessionId });
    } catch (error) {
      port = null;
      if (isInvalidatedError(error)) {
        closed = true;
        stopTrackingOnContextLoss();
        return;
      }
      console.warn("RV Gamifier: session port failed", error);
    }
  }

  function disconnect() {
    closed = true;
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    const open = port;
    port = null;
    if (!open) return null;
    return open;
  }

  connect();

  return {
    // Deliberate stop (disable, session disable, context loss): no streak break.
    detach() {
      const open = disconnect();
      if (!open) return;
      try {
        open.postMessage({ type: "detach" });
      } catch (error) {
        /* port already dead */
      }
      try {
        open.disconnect();
      } catch (error) {
        /* port already dead */
      }
    },
    close() {
      const open = disconnect();
      if (!open) return;
      try {
        open.disconnect();
      } catch (error) {
        /* port already dead */
      }
    }
  };
}
