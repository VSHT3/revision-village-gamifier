export function isInvalidatedError(error) {
  const message = String(error?.message ?? error ?? "").toLowerCase();
  return (
    message.includes("extension context invalidated") ||
    message.includes("context invalidated") ||
    message.includes("receiving end does not exist") ||
    message.includes("message port closed")
  );
}

// Stops the live tracking instance (set by src/content/index.js) without throwing.
export function stopTrackingOnContextLoss() {
  try {
    if (typeof window.__rvGamifierStopTracking === "function") {
      window.__rvGamifierStopTracking();
    }
  } catch (error) {
    console.warn("RV Gamifier: teardown after context loss failed", error);
  }
}
