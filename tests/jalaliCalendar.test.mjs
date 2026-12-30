import test from "node:test";
import assert from "node:assert/strict";
import {
  addGregorianDays,
  formatJalaliDate,
  getJalaliMonthCells,
  jalaliParts,
  shiftJalaliMonth,
} from "../src/jalaliCalendar.mjs";

test("Jalali month grid starts on Saturday and contains six stable weeks", () => {
  const cells = getJalaliMonthCells("2026-03-21");
  assert.equal(cells.length, 42);
  assert.equal(new Date(`${cells[0].dateKey}T00:00:00Z`).getUTCDay(), 6);
  assert.equal(cells.filter((cell) => cell.isCurrentMonth).length >= 29, true);
  assert.equal(cells.filter((cell) => cell.isCurrentMonth).length <= 31, true);
  assert.equal(cells.find((cell) => cell.isCurrentMonth).day, 1);
});

test("Jalali date conversion and formatting use the Persian calendar", () => {
  assert.deepEqual(jalaliParts("2026-03-21"), { year: 1405, month: 1, day: 1 });
  assert.match(formatJalaliDate("2026-03-21"), /فروردین/);
});

test("month navigation lands on the first day of adjacent Jalali months", () => {
  const next = shiftJalaliMonth("2026-03-21", 1);
  const previous = shiftJalaliMonth("2026-03-21", -1);
  assert.deepEqual(jalaliParts(next), { year: 1405, month: 2, day: 1 });
  assert.deepEqual(jalaliParts(previous), { year: 1404, month: 12, day: 1 });
});

test("Gregorian day arithmetic crosses month and year boundaries", () => {
  assert.equal(addGregorianDays("2026-12-31", 1), "2027-01-01");
});
