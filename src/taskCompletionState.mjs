import { createTaskCompletionId } from "./taskCompletionId.mjs";

/**
 * Resolve completion consistently with Android's storage model:
 * fixed recurring occurrences use taskCompletions, while AFTER_COMPLETION
 * tasks use the task document's completed flag.
 */
export function isTaskCompletedForOccurrence(task, completionStates, occurrenceDateKey) {
  const recurring = !!task.recurrence && task.recurrence !== "NONE";
  if (!recurring || task.recurrenceMode === "AFTER_COMPLETION") {
    return task.completed === true;
  }
  return completionStates[createTaskCompletionId(task.id, occurrenceDateKey)] === true;
}


/** Validate the ISO date-key shape used by task completion documents. */
export function isIsoDateKey(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
