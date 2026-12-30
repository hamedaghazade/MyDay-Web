import test from "node:test";
import assert from "node:assert/strict";
import { matchesRecurrence, nextOccurrenceDateKey, nextDateAfterCompletion } from "../src/recurrence.mjs";

test("daily and interval recurrence use Gregorian date keys",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"INTERVAL_DAYS",recurrenceInterval:2};
 assert.equal(matchesRecurrence(rule,"2026-12-29"),true);
 assert.equal(matchesRecurrence(rule,"2026-12-28"),false);
});
test("weekly and workday recurrence respect Persian Saturday-based weekdays",()=>{
 assert.equal(matchesRecurrence({dateKey:"2026-12-26",recurrence:"WEEKDAYS"},"2026-12-27"),true);
 assert.equal(matchesRecurrence({dateKey:"2026-12-25",recurrence:"WEEKDAYS"},"2027-01-01"),false);
});
test("monthly day recurrence uses Persian calendar fields",()=>{
 const rule={dateKey:"2026-12-22",recurrence:"MONTHLY_DAY",recurrenceMonthlyDay:1};
 assert.equal(matchesRecurrence(rule,"2027-01-21"),true);
});
test("end date and max count stop occurrences",()=>{
 assert.equal(matchesRecurrence({dateKey:"2026-12-20",recurrence:"DAILY",recurrenceEndDateKey:"2026-12-25"},"2026-12-26"),false);
 const limited={dateKey:"2026-12-20",recurrence:"DAILY",recurrenceMaxCount:2,recurrenceCompletedCount:2};
 assert.equal(matchesRecurrence(limited,"2026-12-21"),true);
 assert.equal(matchesRecurrence(limited,"2026-12-22"),false);
});
test("finds the next uncompleted due occurrence",()=>{
 assert.equal(nextOccurrenceDateKey({dateKey:"2026-12-27",recurrence:"DAILY"},"2026-12-28"),"2026-12-28");
});
test("daily recurrence honors Android interval semantics",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"DAILY",recurrenceInterval:3};
 assert.equal(matchesRecurrence(rule,"2026-12-30"),true);
 assert.equal(matchesRecurrence(rule,"2026-12-29"),false);
});
test("weekly recurrence repeats on the origin weekday at interval weeks",()=>{
 const rule={dateKey:"2026-12-26",recurrence:"WEEKLY",recurrenceInterval:2};
 assert.equal(matchesRecurrence(rule,"2027-01-09"),true);
 assert.equal(matchesRecurrence(rule,"2027-01-02"),false);
});
test("after-completion mode only matches the current anchor date",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"DAILY",recurrenceMode:"AFTER_COMPLETION"};
 assert.equal(matchesRecurrence(rule,"2026-12-27"),true);
 assert.equal(matchesRecurrence(rule,"2026-12-28"),false);
 assert.equal(nextDateAfterCompletion(rule,"2026-12-27"),"2026-12-28");
});
test("monthly last weekday is calculated from the actual Jalali month end",()=>{
 const rule={dateKey:"2026-12-22",recurrence:"MONTHLY_LAST_WEEKDAY",recurrenceMonthlyLastWeekday:6};
 const next=nextDateAfterCompletion(rule,"2026-12-22");
 assert.ok(next);
 assert.equal(matchesRecurrence(rule,next),true);
 assert.equal(nextDateAfterCompletion(rule,"2026-12-22"),next);
});
test("yearly recurrence clamps dates to the target Jalali month length",()=>{
 const rule={dateKey:"2026-03-20",recurrence:"YEARLY"};
 const next=nextDateAfterCompletion(rule,"2026-03-20");
 assert.ok(next);
 assert.equal(matchesRecurrence(rule,next),true);
});
test("max occurrence count and end date stop after-completion scheduling",()=>{
 assert.equal(nextDateAfterCompletion({dateKey:"2026-12-27",recurrence:"DAILY",recurrenceMaxCount:1},"2026-12-27"),null);
 assert.equal(nextDateAfterCompletion({dateKey:"2026-12-27",recurrence:"DAILY",recurrenceEndDateKey:"2026-12-27"},"2026-12-27"),null);
});

test("workday recurrence follows the saved Android work-days preference",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"WEEKDAYS"};
 assert.equal(matchesRecurrence(rule,"2026-12-31","SAT_TO_THU"),true);
 assert.equal(matchesRecurrence(rule,"2026-12-31","SAT_TO_WED"),false);
 assert.equal(matchesRecurrence(rule,"2027-01-01","SAT_TO_THU"),false);
});
test("after-completion workday recurrence advances using the saved preference",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"WEEKDAYS",recurrenceMode:"AFTER_COMPLETION"};
 assert.equal(nextDateAfterCompletion(rule,"2026-12-30","SAT_TO_THU"),"2026-12-31");
 assert.equal(nextDateAfterCompletion(rule,"2026-12-30","SAT_TO_WED"),"2027-01-02");
});

test("workday recurrence defaults to Android's SAT_TO_THU setting",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"WEEKDAYS"};
 assert.equal(matchesRecurrence(rule,"2026-12-31"),true);
});

test("unknown workday mode safely falls back to SAT_TO_THU",()=>{
 const rule={dateKey:"2026-12-27",recurrence:"WEEKDAYS"};
 assert.equal(matchesRecurrence(rule,"2026-12-31","UNKNOWN"),true);
 assert.equal(nextDateAfterCompletion({...rule,recurrenceMode:"AFTER_COMPLETION"},"2026-12-30","UNKNOWN"),"2026-12-31");
});
