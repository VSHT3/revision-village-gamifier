import test from "node:test";
import assert from "node:assert/strict";
import { dayDiff, isDayKey, localDayKey, shiftDayKey } from "../../src/core/index.js";

test("localDayKey formats the local calendar day", () => {
  const key = localDayKey(new Date(2026, 2, 29, 2, 30));
  assert.equal(key, "2026-03-29");
  assert.equal(localDayKey(new Date(2026, 0, 1, 0, 0)), "2026-01-01");
  assert.equal(localDayKey(new Date("nonsense")), null);
});

test("dayDiff counts calendar days across DST transitions", () => {
  // Europe spring-forward (23h local day) and autumn fall-back (25h local day).
  assert.equal(dayDiff("2026-03-28", "2026-03-29"), 1);
  assert.equal(dayDiff("2026-03-29", "2026-03-30"), 1);
  assert.equal(dayDiff("2026-10-24", "2026-10-25"), 1);
  assert.equal(dayDiff("2026-10-25", "2026-10-26"), 1);
  // US spring-forward.
  assert.equal(dayDiff("2026-03-07", "2026-03-08"), 1);
  assert.equal(dayDiff("2026-01-01", "2026-01-01"), 0);
  assert.equal(dayDiff("2026-01-05", "2026-01-01"), -4);
  assert.equal(dayDiff("2025-12-31", "2026-01-01"), 1);
  assert.equal(dayDiff("2024-02-28", "2024-03-01"), 2, "leap year");
  assert.equal(dayDiff("nope", "2026-01-01"), null);
});

test("isDayKey and shiftDayKey", () => {
  assert.equal(isDayKey("2026-11-09"), true);
  assert.equal(isDayKey("2026-13-09"), false);
  assert.equal(isDayKey("20261109"), false);
  assert.equal(shiftDayKey("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDayKey("2026-12-31", 1), "2027-01-01");
});
