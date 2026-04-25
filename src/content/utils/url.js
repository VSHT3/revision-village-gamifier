import { LEVEL_SEGMENTS } from "../constants.js";

export function isRevisionVillagePage() {
  return /(^|\.)revisionvillage\.com$/i.test(window.location.hostname);
}

export function getLeafPath() {
  const segments = window.location.pathname
    .split("/")
    .filter(Boolean)
    .filter((segment) => segment && !LEVEL_SEGMENTS.has(segment.toLowerCase()));
  return segments.join("/") || null;
}

export function parseAnalyticsAttrs(rawAttrs) {
  if (!rawAttrs) return {};

  return rawAttrs.split(",").reduce((accumulator, entry) => {
    const [rawKey, ...rawValue] = entry.split(":");
    const key = rawKey?.trim();
    const value = rawValue.join(":").trim();
    if (key && value) accumulator[key] = value;
    return accumulator;
  }, {});
}
