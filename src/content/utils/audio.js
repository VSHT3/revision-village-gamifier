export function playExtensionSound(fileName, volume = 0.55) {
  if (typeof chrome === "undefined" || !chrome.runtime?.getURL) return;

  const audio = new Audio(chrome.runtime.getURL(fileName));
  audio.volume = volume;
  audio.play().catch(() => {
    // Chrome can block extension audio when playback is not user-activated.
  });
}
