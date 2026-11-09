// Plays a packaged sound. Never throws: the extension context can be invalidated
// (chrome.runtime.getURL throws "Extension context invalidated") and autoplay can
// be refused — neither may abort the caller.
export function playExtensionSound(fileName, volume = 0.55) {
  try {
    if (typeof chrome === "undefined" || typeof chrome.runtime?.getURL !== "function") return;

    const url = chrome.runtime.getURL(fileName);
    if (!url) return;

    const audio = new Audio(url);
    audio.volume = volume;
    const played = audio.play();
    if (played && typeof played.catch === "function") {
      played.catch(() => {
        // Chrome blocks extension audio when playback is not user-activated.
      });
    }
  } catch {
    // Extension context invalidated, or Audio unavailable.
  }
}
