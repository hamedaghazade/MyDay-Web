function parseKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error("تاریخ باید YYYY-MM-DD باشد.");
  const [y,m,d]=key.split("-").map(Number);
  const date=new Date(Date.UTC(y,m-1,d));
  if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d) throw new Error("تاریخ نامعتبر است.");
  return date;
}
function keyOf(date) { return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,"0")}-${String(date.getUTCDate()).padStart(2,"0")}`; }
function addDays(key,count) { const date=parseKey(key); date.setUTCDate(date.getUTCDate()+count); return keyOf(date); }
function daysBetween(a,b) { return Math.round((parseKey(b).getTime()-parseKey(a).getTime())/86400000); }
function weekday(key) { const day=parseKey(key).getUTCDay(); return day===6?0:day+1; }
function jalaliParts(key) {
 const parts=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"numeric",day:"numeric",timeZone:"UTC"}).formatToParts(parseKey(key));
 const get=type=>Number(parts.find(p=>p.type===type)?.value);
 return {year:get("year"),month:get("month"),day:get("day")};
}
function sameJalaliMonth(a,b) { const x=jalaliParts(a),y=jalaliParts(b); return x.year===y.year&&x.month===y.month; }
function validWeekdays(rule) { return [...new Set((rule.recurrenceWeekDays??[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))]; }
function jalaliMonthLength(key) { const p=jalaliParts(key); let cursor=addDays(key,1-p.day),last=0; for(let i=0;i<32;i++){const x=jalaliParts(cursor);if(x.year!==p.year||x.month!==p.month)break;last=x.day;cursor=addDays(cursor,1);} return last; }
function weekStart(key) { return addDays(key,-weekday(key)); }
export function matchesRecurrence(rule,targetDateKey,workDaysMode="SAT_TO_THU") {
 const rec=rule.recurrence??"NONE";
 if(rec==="NONE") return rule.dateKey===targetDateKey;
 if(rule.recurrenceMode==="AFTER_COMPLETION") return rule.dateKey===targetDateKey;
 if(targetDateKey<rule.dateKey) return false;
 if(rule.recurrenceEndDateKey&&targetDateKey>rule.recurrenceEndDateKey) return false;
 if(rule.recurrenceMaxCount!=null&&(rule.recurrenceCompletedCount??0)>=rule.recurrenceMaxCount) return false;
 if(targetDateKey===rule.dateKey) return true;
 const interval=Math.max(1,Math.trunc(rule.recurrenceInterval??1)),diff=daysBetween(rule.dateKey,targetDateKey),wd=weekday(targetDateKey);
 switch(rec) {
 case "DAILY": case "INTERVAL_DAYS": return diff%interval===0;
 case "WEEKDAYS": return wd<=(workDaysMode==="SAT_TO_WED"?4:5);
 case "WEEKLY": return diff%(7*interval)===0;
 case "CUSTOM_DAYS": { const allowed=validWeekdays(rule); return allowed.length?allowed.includes(wd):wd===weekday(rule.dateKey); }
 case "INTERVAL_WEEKS": { const weekDiff=daysBetween(weekStart(rule.dateKey),weekStart(targetDateKey))/7,allowed=validWeekdays(rule); return weekDiff>=0&&weekDiff%interval===0&&(allowed.length?allowed.includes(wd):wd===weekday(rule.dateKey)); }
 case "MONTHLY_DAY": { const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),monthDiff=(t.year-o.year)*12+t.month-o.month; return monthDiff>=0&&monthDiff%interval===0&&t.day===Math.min(rule.recurrenceMonthlyDay??o.day,jalaliMonthLength(targetDateKey)); }
 case "MONTHLY_LAST_WEEKDAY": { const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),monthDiff=(t.year-o.year)*12+t.month-o.month,desired=rule.recurrenceMonthlyLastWeekday??6; return monthDiff>=0&&monthDiff%interval===0&&wd===desired&&!sameJalaliMonth(targetDateKey,addDays(targetDateKey,7)); }
 case "YEARLY": { const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),yearDiff=t.year-o.year; return yearDiff>=0&&yearDiff%interval===0&&t.month===o.month&&t.day===Math.min(o.day,jalaliMonthLength(targetDateKey)); }
 default: return false;
 }
}
export function nextOccurrenceDateKey(rule,fromDateKey,workDaysMode="SAT_TO_THU",isCompleted=()=>false) {
 let cursor=rule.dateKey>fromDateKey?rule.dateKey:fromDateKey;
 for(let i=0;i<=366;i++){ if(rule.recurrenceEndDateKey&&cursor>rule.recurrenceEndDateKey)return null; if(matchesRecurrence(rule,cursor,workDaysMode)&&!isCompleted(cursor))return cursor; cursor=addDays(cursor,1); }
 return null;
}
