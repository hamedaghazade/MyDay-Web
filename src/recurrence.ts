export type RecurrenceRule = {
  dateKey: string;
  recurrence?: string;
  recurrenceEndDateKey?: string | null;
  recurrenceMode?: string | null;
  recurrenceInterval?: number | null;
  recurrenceWeekDays?: number[] | null;
  recurrenceMonthlyDay?: number | null;
  recurrenceMonthlyLastWeekday?: number | null;
  recurrenceMaxCount?: number | null;
  recurrenceCompletedCount?: number | null;
};
export type WorkDaysMode = "SAT_TO_THU" | "SAT_TO_WED";

function parseKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error("تاریخ باید YYYY-MM-DD باشد.");
  const [y,m,d]=key.split("-").map(Number);
  const date=new Date(Date.UTC(y,m-1,d));
  if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d) throw new Error("تاریخ نامعتبر است.");
  return date;
}
function keyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}-${String(date.getUTCDate()).padStart(2,"0")}`;
}
function addDays(key: string, count: number): string {
  const date=parseKey(key); date.setUTCDate(date.getUTCDate()+count); return keyOf(date);
}
function daysBetween(a: string,b: string): number {
  return Math.round((parseKey(b).getTime()-parseKey(a).getTime())/86400000);
}
function weekday(key: string): number {
  const day=parseKey(key).getUTCDay(); return day===6?0:day+1;
}
function jalaliParts(key: string): {year:number;month:number;day:number} {
  const parts=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"numeric",day:"numeric",timeZone:"UTC"}).formatToParts(parseKey(key));
  const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
  return {year:get("year"),month:get("month"),day:get("day")};
}
function sameJalaliMonth(a:string,b:string): boolean {
  const x=jalaliParts(a),y=jalaliParts(b); return x.year===y.year&&x.month===y.month;
}
function validWeekdays(rule:RecurrenceRule): number[] {
  return [...new Set((rule.recurrenceWeekDays??[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))];
}
function weekStart(key:string):string { return addDays(key,-weekday(key)); }

export function matchesRecurrence(rule:RecurrenceRule,targetDateKey:string,workDaysMode:WorkDaysMode="SAT_TO_THU"):boolean {
  const rec=rule.recurrence??"NONE";
  if(rec==="NONE") return rule.dateKey===targetDateKey;
  if(rule.recurrenceMode==="AFTER_COMPLETION") return rule.dateKey===targetDateKey;
  if(targetDateKey<rule.dateKey) return false;
  if(rule.recurrenceEndDateKey && targetDateKey>rule.recurrenceEndDateKey) return false;
  if(rule.recurrenceMaxCount!=null && (rule.recurrenceCompletedCount??0)>=rule.recurrenceMaxCount) return false;
  if(targetDateKey===rule.dateKey) return true;
  const interval=Math.max(1,Math.trunc(rule.recurrenceInterval??1));
  const diff=daysBetween(rule.dateKey,targetDateKey);
  const wd=weekday(targetDateKey);
  switch(rec) {
    case "DAILY": case "INTERVAL_DAYS": return diff%interval===0;
    case "WEEKDAYS": return wd <= (workDaysMode==="SAT_TO_WED"?4:5);
    case "WEEKLY": return diff%(7*interval)===0;
    case "CUSTOM_DAYS": { const allowed=validWeekdays(rule); return allowed.length?allowed.includes(wd):wd===weekday(rule.dateKey); }
    case "INTERVAL_WEEKS": {
      const weekDiff=daysBetween(weekStart(rule.dateKey),weekStart(targetDateKey))/7;
      const allowed=validWeekdays(rule);
      const dayMatches=allowed.length?allowed.includes(wd):wd===weekday(rule.dateKey);
      return weekDiff>=0&&weekDiff%interval===0&&dayMatches;
    }
    case "MONTHLY_DAY": {
      const origin=jalaliParts(rule.dateKey),target=jalaliParts(targetDateKey);
      const monthDiff=(target.year-origin.year)*12+target.month-origin.month;
      const desired=rule.recurrenceMonthlyDay??origin.day;
      return monthDiff>=0&&monthDiff%interval===0&&target.day===desired;
    }
    case "MONTHLY_LAST_WEEKDAY": {
      const origin=jalaliParts(rule.dateKey),target=jalaliParts(targetDateKey);
      const monthDiff=(target.year-origin.year)*12+target.month-origin.month;
      const desired=rule.recurrenceMonthlyLastWeekday??6;
      return monthDiff>=0&&monthDiff%interval===0&&wd===desired&&!sameJalaliMonth(targetDateKey,addDays(targetDateKey,7));
    }
    case "YEARLY": {
      const origin=jalaliParts(rule.dateKey),target=jalaliParts(targetDateKey);
      const yearDiff=target.year-origin.year;
      return yearDiff>=0&&yearDiff%interval===0&&target.month===origin.month&&target.day===origin.day;
    }
    default: return false;
  }
}

export function nextOccurrenceDateKey(rule:RecurrenceRule,fromDateKey:string,workDaysMode:WorkDaysMode="SAT_TO_THU",isCompleted:(dateKey:string)=>boolean=()=>false):string|null {
  let cursor=rule.dateKey>fromDateKey?rule.dateKey:fromDateKey;
  for(let i=0;i<=366;i++) {
    if(rule.recurrenceEndDateKey&&cursor>rule.recurrenceEndDateKey) return null;
    if(matchesRecurrence(rule,cursor,workDaysMode)&&!isCompleted(cursor)) return cursor;
    cursor=addDays(cursor,1);
  }
  return null;
}
