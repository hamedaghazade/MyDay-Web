import test from "node:test";
import assert from "node:assert/strict";
import { getIranHoliday, getJalaliWeekday, isIranWeekend } from "../src/iranHolidays.mjs";

test("fixed Iranian solar holidays are identified by Jalali date", () => {
  assert.equal(getIranHoliday("2026-03-21"), "نوروز");
  assert.equal(getIranHoliday("2026-04-01"), "روز جمهوری اسلامی");
  assert.equal(getIranHoliday("2026-04-02"), "روز طبیعت");
  assert.equal(getIranHoliday("2026-12-28"), null);
});

test("weekdays use the Android Saturday-first numbering", () => {
  assert.equal(getJalaliWeekday("2026-03-21"), 0);
  assert.equal(getJalaliWeekday("2026-03-27"), 6);
});

test("weekly days off follow the saved Android work-days preference", () => {
  assert.equal(isIranWeekend("2026-03-27", "SAT_TO_THU"), true);
  assert.equal(isIranWeekend("2026-03-26", "SAT_TO_THU"), false);
  assert.equal(isIranWeekend("2026-03-26", "SAT_TO_WED"), true);
});
