import { RV_STORAGE_KEY, normalizeState, reduce } from "../core/index.js";

// Single writer: every mutation of rv_gamifier_state happens here, one at a time.
let queue = Promise.resolve();

function enqueue(work) {
  const run = queue.then(work, work);
  // Keep the chain alive even when a step rejects.
  queue = run.then(() => undefined, () => undefined);
  return run;
}

async function readState() {
  const stored = await chrome.storage.local.get(RV_STORAGE_KEY);
  return stored?.[RV_STORAGE_KEY] ?? null;
}

async function applyEvent(event) {
  const raw = await readState();
  const { state, effects } = reduce(raw, event, Date.now());
  await chrome.storage.local.set({ [RV_STORAGE_KEY]: state });
  return { ok: true, state, effects };
}

function handleDispatch(event) {
  return enqueue(async () => {
    try {
      return await applyEvent(event);
    } catch (error) {
      return { ok: false, error: error?.message ? String(error.message) : "Dispatch failed" };
    }
  });
}

async function migrateStoredState() {
  const raw = await readState();
  const state = normalizeState(raw);
  await chrome.storage.local.set({ [RV_STORAGE_KEY]: state });
}

function openPanelOnActionClick() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.warn("RV Gamifier: setPanelBehavior failed", error));
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id !== chrome.runtime.id) return false;
  if (!message || message.type !== "rv:dispatch") return false;

  handleDispatch(message.event).then(sendResponse, (error) => {
    sendResponse({ ok: false, error: error?.message ? String(error.message) : "Dispatch failed" });
  });
  return true;
});

// Session ports: a content script keeps a port open for the life of its page session.
// Same-tab navigation tears the port down before an endSession message can land, so the
// disconnect itself is what ends the session.
const SESSION_PORT_NAME = "rv:session";
const sessionPorts = new WeakMap();

chrome.runtime.onConnect.addListener((port) => {
  if (port?.name !== SESSION_PORT_NAME) return;
  if (port.sender?.id !== chrome.runtime.id) {
    port.disconnect();
    return;
  }

  sessionPorts.set(port, { sessionId: null, detached: false });

  port.onMessage.addListener((message) => {
    const entry = sessionPorts.get(port);
    if (!entry || !message || typeof message !== "object") return;
    if (message.type === "start") {
      const sessionId = typeof message.sessionId === "string" ? message.sessionId.trim() : "";
      // A later start replaces the previous session on this port.
      entry.sessionId = sessionId || null;
      entry.detached = false;
      return;
    }
    if (message.type === "detach") {
      entry.detached = true;
    }
  });

  port.onDisconnect.addListener(() => {
    const entry = sessionPorts.get(port);
    sessionPorts.delete(port);
    void chrome.runtime.lastError;
    if (!entry || entry.detached || !entry.sessionId) return;

    handleDispatch({ type: "endSession", sessionId: entry.sessionId }).then((result) => {
      if (!result?.ok) console.warn("RV Gamifier: endSession on disconnect failed", result?.error);
    }, (error) => {
      console.warn("RV Gamifier: endSession on disconnect failed", error);
    });
  });
});

chrome.runtime.onInstalled.addListener(() => {
  openPanelOnActionClick();
  enqueue(() => migrateStoredState()).catch((error) => {
    console.warn("RV Gamifier: state migration failed", error);
  });
});

chrome.runtime.onStartup?.addListener(() => {
  openPanelOnActionClick();
});

openPanelOnActionClick();
