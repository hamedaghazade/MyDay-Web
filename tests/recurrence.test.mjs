import test from "node:test";
import assert from "node:assert/strict";
import { matchesRecurrence, nextOccurrenceDateKey } from "../dist/recurrence.js";

test("daily and interval recurrence use Gregorian date keys",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"INTERVAL_DAYS",recurrenceInterval:2};
 assert.equal(matchesRecurrence(rule,"2026-12-29"),true);
 assert.equal(matchesRecurrence(rule,"2026-12-28"),false);
});
test("weekly and workday recurrence respect Persian Saturday-based weekdays",()=>{
 assert.equal(matchesRecurrence({dateKey:"2026-12-26",recurrence:"WEEKDAYS"},"2026-12-27"),true);
 assert.equal(matchesRecurrence({dateKey:"2026-12-25",recurrence:"WEEKDAYS"},"2026-12-26"),false);
});
test("monthly day recurrence uses Persian calendar fields",()=>{
 const rule={dateKey:"2026-12-22",recurrence:"MONTHLY_DAY",recurrenceMonthlyDay:1};
 assert.equal(matchesRecurrence(rule,"2027-01-21"),true);
});
test("end date and max count stop occurrences",()=>{
 assert.equal(matchesRecurrence({dateKey:"2026-12-20",recurrence:"DAILY",recurrenceEndDateKey:"2026-12-25"},"2026-12-26"),false);
 assert.equal(matchesRecurrence({dateKey:"2026-12-20",recurrence:"DAILY",recurrenceMaxCount:2,recurrenceCompletedCount:2},"2026-12-21"),false);
});
test("finds the next uncompleted due occurrence",()=>{
 assert.equal(nextOccurrenceDateKey({dateKey:"2026-12-27",recurrence:"DAILY"},"2026-12-28"),"2026-12-28");
});
