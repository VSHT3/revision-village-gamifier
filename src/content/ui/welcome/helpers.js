export function timeSince(iso) {
  if (!iso) return "First visit!";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "First visit!";
  const diff = Date.now() - then;
  if (diff < 0) return "Just now";
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    const rem = mins % 60;
    return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
  }
  const days = Math.floor(hrs / 24);
  return days === 1 ? "Yesterday" : `${days}d ago`;
}

export function formatTimeWc(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!total) return "0m";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function getTopSubject(state) {
  const pageTime = state?.pageTime ?? {};
  let topPath = null;
  let topMs = 0;
  for (const [path, ms] of Object.entries(pageTime)) {
    const value = Number(ms) || 0;
    if (value > topMs) {
      topMs = value;
      topPath = path;
    }
  }
  if (!topPath || topMs < 10000) return null;
  const parts = topPath.split("/").filter(Boolean);
  const raw = parts[parts.length - 1] ?? parts[parts.length - 2] ?? topPath;
  const label = raw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return { label, time: topMs };
}

export function greetingFor(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}

// Orbit radius for the six stat bubbles, derived from the card's layout size so they
// never clip out of the circle or off a short viewport. `.rv-wc__orbit` in styles.js
// draws the same circle (inset = bubbleRadius + gutter).
export function orbitRadius(cardRect, bubbleRadius = 60, gutter = 10) {
  const diameter = Math.min(cardRect.width, cardRect.height);
  return Math.max(0, diameter / 2 - bubbleRadius - gutter);
}

export const WC_DEER = `                      ____
                 ____ \\__ \\
                 \\__ \\__/ / __
                 __/ ____ \\ \\ \\    ____
                / __ \\__ \\ \\/ / __ \\__ \\
           ____ \\ \\ \\__/ / __ \\/ / __/ / __
      ____ \\__ \\ \\/ ____ \\/ / __/ / __ \\ \\ \\
      \\__ \\__/ / __ \\__ \\__/ / __ \\ \\ \\ \\/
      __/ ____ \\ \\ \\__/ ____ \\ \\ \\ \\/ / __
     / __ \\__ \\ \\/ ____ \\__ \\ \\/ / __ \\/ /
     \\ \\ \\__/ / __ \\__ \\__/ / __ \\ \\ \\__/
      \\/ ____ \\/ / __/ ____ \\ \\ \\ \\/ ____
         \\__ \\__/ / __ \\__ \\ \\/ / __ \\__ \\
         __/ ____ \\ \\ \\__/ / __ \\/ / __/ / __
        / __ \\__ \\ \\/ ____ \\/ / __/ / __ \\/ /
        \\/ / __/ / __ \\__ \\__/ / __ \\/ / __/
        __/ / __ \\ \\ \\__/ ____ \\ \\ \\__/ / __
       / __ \\ \\ \\ \\/ ____ \\__ \\ \\/ ____ \\/ /
       \\ \\ \\ \\/ / __ \\__ \\__/ / __ \\__ \\__/
        \\/ / __ \\/ / __/ ____ \\ \\ \\__/
           \\ \\ \\__/ / __ \\__ \\ \\/
            \\/      \\ \\ \\__/ / __
                     \\/ ____ \\/ /
                        \\__ \\__/
                        __/`;
