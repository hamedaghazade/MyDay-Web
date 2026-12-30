import test from "node:test";
import assert from "node:assert/strict";
import { matchesRecurrence } from "../src/recurrence.mjs";

test("fixed daily recurrence stops after the configured occurrence count", () => {
  const rule = { dateKey: "2026-12-01", recurrence: "DAILY", recurrenceMode: "FIXED", recurrenceInterval: 1, recurrenceMaxCount: 3 };
  assert.equal(matchesRecurrence(rule, "2026-12-01"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-02"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-03"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-04"), false);
});

test("fixed recurrence count and end date are both enforced", () => {
  const rule = { dateKey: "2026-12-01", recurrence: "DAILY", recurrenceMode: "FIXED", recurrenceInterval: 1, recurrenceMaxCount: 5, recurrenceEndDateKey: "2026-12-03" };
  assert.equal(matchesRecurrence(rule, "2026-12-03"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-04"), false);
});

test("fixed recurrence count is independent of completed occurrence counter", () => {
  const rule = { dateKey: "2026-12-01", recurrence: "DAILY", recurrenceMode: "FIXED", recurrenceInterval: 1, recurrenceMaxCount: 3, recurrenceCompletedCount: 3 };
  assert.equal(matchesRecurrence(rule, "2026-12-03"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-04"), false);
});

test("interval recurrence counts scheduled occurrences rather than calendar days", () => {
  const rule = { dateKey: "2026-12-01", recurrence: "INTERVAL_DAYS", recurrenceMode: "FIXED", recurrenceInterval: 2, recurrenceMaxCount: 3 };
  assert.equal(matchesRecurrence(rule, "2026-12-03"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-05"), true);
  assert.equal(matchesRecurrence(rule, "2026-12-07"), false);
});

test("custom weekday occurrence limits are counted without scanning every calendar day", () => {
  const rule = { dateKey: "2000-01-01", recurrence: "CUSTOM_DAYS", recurrenceMode: "FIXED", recurrenceWeekDays: [1, 3], recurrenceMaxCount: 3 };
  assert.equal(matchesRecurrence(rule, "2000-01-04"), true);
  assert.equal(matchesRecurrence(rule, "2000-01-09"), false);
  assert.equal(matchesRecurrence(rule, "2026-12-30"), false);
});

test("interval-week occurrence limits count selected days only in active weeks", () => {
  const rule = { dateKey: "2000-01-01", recurrence: "INTERVAL_WEEKS", recurrenceMode: "FIXED", recurrenceInterval: 2, recurrenceWeekDays: [0, 2], recurrenceMaxCount: 3 };
  assert.equal(matchesRecurrence(rule, "2000-01-15"), true);
  assert.equal(matchesRecurrence(rule, "2000-01-17"), false);
  assert.equal(matchesRecurrence(rule, "2026-12-30"), false);
});

test("workday recurrence limits respect the configured Iranian work week", () => {
  const rule = { dateKey: "2000-01-07", recurrence: "WEEKDAYS", recurrenceMode: "FIXED", recurrenceMaxCount: 3 };
  assert.equal(matchesRecurrence(rule, "2000-01-09", "SAT_TO_THU"), true);
  assert.equal(matchesRecurrence(rule, "2000-01-10", "SAT_TO_THU"), false);
  assert.equal(matchesRecurrence(rule, "2000-01-09", "SAT_TO_WED"), true);
  assert.equal(matchesRecurrence(rule, "2000-01-13", "SAT_TO_WED"), false);
});
