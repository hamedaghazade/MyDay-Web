import type { createTaskCompletionId } from "./taskCompletionId.mjs";

export type CompletionStateTask = {
  id: string;
  recurrence?: string | null;
  recurrenceMode?: string | null;
  completed: boolean;
};

export function isTaskCompletedForOccurrence(
  task: CompletionStateTask,
  completionStates: Record<string, boolean>,
  occurrenceDateKey: string,
): boolean;
