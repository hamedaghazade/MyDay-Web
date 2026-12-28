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
