export function isInvalidatedError(error) {
  const message = String(error?.message ?? error).toLowerCase();
  return message.includes("extension context invalidated") || message.includes("context invalidated");
}

export function stopTrackingOnContextLoss() {
  if (typeof window.__rvGamifierStopTracking === "function") {
    window.__rvGamifierStopTracking();
  }
}
