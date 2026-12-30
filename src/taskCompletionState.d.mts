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

export function isIsoDateKey(value: unknown): value is string;
