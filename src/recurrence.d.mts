export type RecurrenceRule = { dateKey:string; recurrence?:string; recurrenceEndDateKey?:string|null; recurrenceMode?:string|null; recurrenceInterval?:number|null; recurrenceWeekDays?:number[]|null; recurrenceMonthlyDay?:number|null; recurrenceMonthlyLastWeekday?:number|null; recurrenceMaxCount?:number|null; recurrenceCompletedCount?:number|null };
export type WorkDaysMode = "SAT_TO_THU" | "SAT_TO_WED";
export function matchesRecurrence(rule:RecurrenceRule,targetDateKey:string,workDaysMode?:WorkDaysMode):boolean;
export function nextOccurrenceDateKey(rule:RecurrenceRule,fromDateKey:string,workDaysMode?:WorkDaysMode,isCompleted?:(dateKey:string)=>boolean):string|null;

export function nextDateAfterCompletion(rule:RecurrenceRule & {recurrenceCompletedCount?:number},completionDateKey:string,workDaysMode?:WorkDaysMode):string|null;
