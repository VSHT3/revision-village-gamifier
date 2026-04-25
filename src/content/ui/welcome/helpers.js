export function timeSince(iso) {
  if (!iso) return "First visit!";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m ago` : `${hrs}h ago`;
}

export function formatTimeWc(seconds) {
  if (!seconds) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function getTopSubject(state) {
  const pageTime = state.pageTime ?? {};
  let topPath = null, topMs = 0;
  for (const [path, ms] of Object.entries(pageTime)) {
    if (ms > topMs) { topMs = ms; topPath = path; }
  }
  if (!topPath || topMs < 10000) return null;
  const parts = topPath.split("/").filter(Boolean);
  const raw = parts[parts.length - 1] ?? parts[parts.length - 2] ?? topPath;
  const label = raw.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return { label, time: topMs };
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
