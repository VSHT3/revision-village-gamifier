const DAY_MS = 86400000;
const DAY_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(value) {
  return String(value).padStart(2, "0");
}

/**
 * "YYYY-MM-DD" for the local calendar day of `date`.
 * Uses local getFullYear/getMonth/getDate (never UTC/offset arithmetic), so it is
 * correct on DST transition days.
 */
export function localDayKey(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return null;
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

export function parseDayKey(key) {
  const match = DAY_KEY_PATTERN.exec(String(key ?? ""));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function isDayKey(key) {
  return parseDayKey(key) !== null;
}

/**
 * Calendar-day difference `bKey - aKey` (positive when bKey is later).
 * Computed in UTC from the parsed Y/M/D so a 23h or 25h local DST day still counts as 1.
 * Returns null when either key is not a valid "YYYY-MM-DD".
 */
export function dayDiff(aKey, bKey) {
  const a = parseDayKey(aKey);
  const b = parseDayKey(bKey);
  if (!a || !b) return null;
  const aMs = Date.UTC(a.year, a.month - 1, a.day);
  const bMs = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((bMs - aMs) / DAY_MS);
}

/** Shifts a day key by `days` calendar days. */
export function shiftDayKey(key, days) {
  const parts = parseDayKey(key);
  if (!parts) return null;
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) + days * DAY_MS);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}
