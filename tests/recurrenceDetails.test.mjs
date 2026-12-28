import test from "node:test";
import assert from "node:assert/strict";
import { buildRecurrenceDetailsFields } from "../src/recurrenceDetails.mjs";

test("non-recurring tasks only write the recurrence discriminator", () => {
  assert.deepEqual(buildRecurrenceDetailsFields({ recurrence: "NONE" }), { recurrence: "NONE" });
});

test("daily recurrence omits nullable and irrelevant fields", () => {
  const fields = buildRecurrenceDetailsFields({
    recurrence: "DAILY",
    recurrenceMode: "FIXED",
    recurrenceInterval: 2,
    recurrenceWeekDays: [],
    recurrenceMonthlyDay: null,
    recurrenceMonthlyLastWeekday: null,
    recurrenceEndDateKey: null,
    recurrenceMaxCount: null,
  });
  assert.deepEqual(fields, {
    recurrence: "DAILY",
    recurrenceMode: "FIXED",
    recurrenceInterval: 2,
  });
  for (const value of Object.values(fields)) assert.notEqual(value, null);
});

test("monthly recurrence writes only the applicable day field", () => {
  const fields = buildRecurrenceDetailsFields({
    recurrence: "MONTHLY_DAY",
    recurrenceMonthlyDay: 15,
    recurrenceMonthlyLastWeekday: null,
    recurrenceEndDateKey: "2027-12-20",
    recurrenceMaxCount: 20,
  });
  assert.equal(fields.recurrenceMonthlyDay, 15);
  assert.equal(fields.recurrenceEndDateKey, "2027-12-20");
  assert.equal(fields.recurrenceMaxCount, 20);
  assert.equal("recurrenceMonthlyLastWeekday" in fields, false);
  assert.equal("recurrenceWeekDays" in fields, false);
});

test("custom weekday rules persist a unique Saturday-first weekday list", () => {
  const fields = buildRecurrenceDetailsFields({
    recurrence: "CUSTOM_DAYS",
    recurrenceWeekDays: [0, 3, 3, 6],
  });
  assert.deepEqual(fields.recurrenceWeekDays, [0, 3, 6]);
});
