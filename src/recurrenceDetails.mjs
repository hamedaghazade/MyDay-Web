export function buildRecurrenceDetailsFields(draft) {
  const recurrence = draft.recurrence ?? "NONE";
  if (recurrence === "NONE") return { recurrence };

  const fields = {
    recurrence,
    recurrenceMode: draft.recurrenceMode ?? "FIXED",
    recurrenceInterval: draft.recurrenceInterval ?? 1,
  };

  if (["CUSTOM_DAYS", "INTERVAL_WEEKS"].includes(recurrence)) {
    fields.recurrenceWeekDays = [...new Set(draft.recurrenceWeekDays ?? [])];
  }
  if (recurrence === "MONTHLY_DAY" && Number.isInteger(draft.recurrenceMonthlyDay)) {
    fields.recurrenceMonthlyDay = draft.recurrenceMonthlyDay;
  }
  if (recurrence === "MONTHLY_LAST_WEEKDAY" && Number.isInteger(draft.recurrenceMonthlyLastWeekday)) {
    fields.recurrenceMonthlyLastWeekday = draft.recurrenceMonthlyLastWeekday;
  }
  if (typeof draft.recurrenceEndDateKey === "string" && draft.recurrenceEndDateKey.length > 0) {
    fields.recurrenceEndDateKey = draft.recurrenceEndDateKey;
  }
  if (Number.isInteger(draft.recurrenceMaxCount)) {
    fields.recurrenceMaxCount = draft.recurrenceMaxCount;
  }
  return fields;
}
