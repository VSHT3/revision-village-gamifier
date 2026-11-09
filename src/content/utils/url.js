export function isRevisionVillagePage() {
  return /(^|\.)revisionvillage\.com$/i.test(window.location.hostname);
}

// Contract §4: pageKey = pathname, trailing slash removed, lower-cased. No sl/hl stripping.
export function normalizePath(pathname) {
  const raw = String(pathname ?? "/").split("?")[0].split("#")[0];
  const trimmed = raw.replace(/\/+$/, "").toLowerCase();
  return trimmed || "/";
}

export function prettifySlug(slug) {
  if (!slug) return null;
  return String(slug)
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ") || null;
}

// `key:value,key:value`. Values never contain a comma in RV markup, but a value may
// contain a colon, so only the first colon of an entry separates key from value.
export function parseAnalyticsAttrs(rawAttrs) {
  if (!rawAttrs) return {};

  return String(rawAttrs).split(",").reduce((accumulator, entry) => {
    const separator = entry.indexOf(":");
    if (separator < 0) return accumulator;
    const key = entry.slice(0, separator).trim();
    const value = entry.slice(separator + 1).trim();
    if (key && value) accumulator[key] = value;
    return accumulator;
  }, {});
}
