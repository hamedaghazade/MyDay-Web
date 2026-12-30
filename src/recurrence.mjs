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
function weekday(key) { return (parseKey(key).getUTCDay()+1)%7; }
function gregorianToJalali(gy,gm,gd) {
 const gdm=[0,31,59,90,120,151,181,212,243,273,304,334];
 const gy2=gm>2?gy+1:gy;
 let days=355666+365*gy+Math.floor((gy2+3)/4)-Math.floor((gy2+99)/100)+Math.floor((gy2+399)/400)+gd+gdm[gm-1];
 let jy=-1595+33*Math.floor(days/12053); days%=12053;
 jy+=4*Math.floor(days/1461); days%=1461;
 if(days>365){jy+=Math.floor((days-1)/365);days=(days-1)%365;}
 if(days<186)return {year:jy,month:1+Math.floor(days/31),day:1+(days%31)};
 return {year:jy,month:7+Math.floor((days-186)/30),day:1+((days-186)%30)};
}
function jalaliToGregorian(jy,jm,jd) {
 const jyAdj=jy+1595;
 let days=-355668+365*jyAdj+Math.floor(jyAdj/33)*8+Math.floor(((jyAdj%33)+3)/4)+jd+(jm<7?(jm-1)*31:((jm-7)*30)+186);
 let gy=400*Math.floor(days/146097); days%=146097;
 if(days>36524){gy+=100*Math.floor(--days/36524);days%=36524;if(days>=365)days++;}
 gy+=4*Math.floor(days/1461);days%=1461;
 if(days>365){gy+=Math.floor((days-1)/365);days=(days-1)%365;}
 let gd=days+1;
 const leap=(gy%4===0&&gy%100!==0)||gy%400===0;
 const lengths=[0,31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 let gm=0;while(gm<13&&gd>lengths[gm]){gd-=lengths[gm];gm++;}
 return {year:gy,month:gm,day:gd};
}
function jalaliParts(key) { const d=parseKey(key); return gregorianToJalali(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate()); }
function isJalaliLeapYear(year) {
 const g=jalaliToGregorian(year,12,30),j=gregorianToJalali(g.year,g.month,g.day);
 return j.year===year&&j.month===12&&j.day===30;
}
function jalaliMonthLength(year,month) { return month>=1&&month<=6?31:month>=7&&month<=11?30:month===12?(isJalaliLeapYear(year)?30:29):30; }
function validWeekdays(rule) { return [...new Set((rule.recurrenceWeekDays??[]).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))]; }
function countSelectedDaysAfterStart(startWeekday,diff,allowed) {
 const fullWeeks=Math.floor(diff/7),remaining=diff%7;
 let count=1+fullWeeks*allowed.length;
 for(let offset=1;offset<=remaining;offset++)if(allowed.includes((startWeekday+offset)%7))count++;
 return count;
}
function countIntervalWeekOccurrences(rule,targetDateKey,interval,allowed) {
 const startWeekday=weekday(rule.dateKey);
 const targetWeek=Math.floor(daysBetween(weekStart(rule.dateKey),weekStart(targetDateKey))/7);
 if(targetWeek===0)return 1+allowed.filter(day=>day>startWeekday&&day<=weekday(targetDateKey)).length;
 const firstWeekRemainder=allowed.filter(day=>day>startWeekday).length;
 const completeActiveWeeks=Math.floor((targetWeek-1)/interval);
 const targetWeekOccurrences=targetWeek%interval===0?allowed.filter(day=>day<=weekday(targetDateKey)).length:0;
 return 1+firstWeekRemainder+completeActiveWeeks*allowed.length+targetWeekOccurrences;
}
function isWithinOccurrenceLimit(rule,targetDateKey,workDaysMode) {
 const limit=rule.recurrenceMaxCount;
 if(limit==null||(rule.recurrenceMode??"FIXED")==="AFTER_COMPLETION")return true;
 const diff=daysBetween(rule.dateKey,targetDateKey);
 const interval=Math.max(1,Math.trunc(rule.recurrenceInterval??1));
 if(["DAILY","INTERVAL_DAYS"].includes(rule.recurrence))return Math.floor(diff/interval)+1<=limit;
 if(rule.recurrence==="WEEKLY")return Math.floor(diff/(7*interval))+1<=limit;
 if(["MONTHLY_DAY","MONTHLY_LAST_WEEKDAY"].includes(rule.recurrence)) {
  const start=jalaliParts(rule.dateKey),target=jalaliParts(targetDateKey);
  return Math.floor(((target.year-start.year)*12+target.month-start.month)/interval)+1<=limit;
 }
 if(rule.recurrence==="YEARLY") {
  const start=jalaliParts(rule.dateKey),target=jalaliParts(targetDateKey);
  return Math.floor((target.year-start.year)/interval)+1<=limit;
 }
 const startWeekday=weekday(rule.dateKey);
 if(rule.recurrence==="WEEKDAYS") {
  const allowed=Array.from({length:workDaysMode==="SAT_TO_WED"?5:6},(_,day)=>day);
  return countSelectedDaysAfterStart(startWeekday,diff,allowed)<=limit;
 }
 if(rule.recurrence==="CUSTOM_DAYS") {
  const allowed=validWeekdays(rule);
  return countSelectedDaysAfterStart(startWeekday,diff,allowed.length?allowed:[startWeekday])<=limit;
 }
 if(rule.recurrence==="INTERVAL_WEEKS") {
  const allowed=validWeekdays(rule);
  return countIntervalWeekOccurrences(rule,targetDateKey,interval,allowed.length?allowed:[startWeekday])<=limit;
 }
 return true;
}
function weekStart(key) { return addDays(key,-weekday(key)); }
function shiftJalaliMonth(year,month,delta) { const total=year*12+(month-1)+delta;return {year:Math.floor(total/12),month:((total%12)+12)%12+1}; }
function jalaliKey(year,month,day) { const g=jalaliToGregorian(year,month,day);return `${String(g.year).padStart(4,"0")}-${String(g.month).padStart(2,"0")}-${String(g.day).padStart(2,"0")}`; }
export function matchesRecurrence(rule,targetDateKey,workDaysMode="SAT_TO_THU") {
 const rec=rule.recurrence??"NONE";
 if(rec==="NONE")return rule.dateKey===targetDateKey;
 if((rule.recurrenceMode??"FIXED")==="AFTER_COMPLETION")return rule.dateKey===targetDateKey;
 if(targetDateKey<rule.dateKey)return false;
 if(rule.recurrenceEndDateKey&&targetDateKey>rule.recurrenceEndDateKey)return false;
 if(!isWithinOccurrenceLimit(rule,targetDateKey,workDaysMode))return false;
 if(targetDateKey===rule.dateKey)return true;
 const interval=Math.max(1,Math.trunc(rule.recurrenceInterval??1)),diff=daysBetween(rule.dateKey,targetDateKey),wd=weekday(targetDateKey);
 const originWeekday=weekday(rule.dateKey);
 switch(rec) {
 case "DAILY": case "INTERVAL_DAYS": return diff%interval===0;
 case "WEEKDAYS": return wd<=(workDaysMode==="SAT_TO_WED"?4:5);
 case "WEEKLY": return diff%(7*interval)===0;
 case "CUSTOM_DAYS": {const allowed=validWeekdays(rule);return allowed.length?allowed.includes(wd):wd===originWeekday;}
 case "INTERVAL_WEEKS": {const weekDiff=daysBetween(weekStart(rule.dateKey),weekStart(targetDateKey))/7,allowed=validWeekdays(rule);const dayMatches=allowed.length?allowed.includes(wd):wd===originWeekday;return weekDiff>=0&&weekDiff%interval===0&&dayMatches;}
 case "MONTHLY_DAY": {const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),monthDiff=(t.year-o.year)*12+t.month-o.month,desired=Math.max(1,Math.min(31,rule.recurrenceMonthlyDay??o.day));return monthDiff>=0&&monthDiff%interval===0&&t.day===Math.min(desired,jalaliMonthLength(t.year,t.month));}
 case "MONTHLY_LAST_WEEKDAY": {const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),monthDiff=(t.year-o.year)*12+t.month-o.month,desired=Math.max(0,Math.min(6,rule.recurrenceMonthlyLastWeekday??6));if(monthDiff<0||monthDiff%interval!==0)return false;let last=jalaliKey(t.year,t.month,jalaliMonthLength(t.year,t.month));while(weekday(last)!==desired)last=addDays(last,-1);return targetDateKey===last;}
 case "YEARLY": {const o=jalaliParts(rule.dateKey),t=jalaliParts(targetDateKey),yearDiff=t.year-o.year;return yearDiff>=0&&yearDiff%interval===0&&t.month===o.month&&t.day===Math.min(o.day,jalaliMonthLength(t.year,o.month));}
 default:return false;
 }
}
export function nextDateAfterCompletion(rule,completionDateKey,workDaysMode="SAT_TO_THU") {
 const rec=rule.recurrence??"NONE";if(rec==="NONE")return null;
 const nextCount=(rule.recurrenceCompletedCount??0)+1;
 if(rule.recurrenceMaxCount!=null&&nextCount>=rule.recurrenceMaxCount)return null;
 const interval=Math.max(1,Math.trunc(rule.recurrenceInterval??1));
 let candidate;
 switch(rec) {
 case "DAILY":case "INTERVAL_DAYS":candidate=addDays(completionDateKey,interval);break;
 case "WEEKDAYS":candidate=addDays(completionDateKey,1);while(weekday(candidate)>(workDaysMode==="SAT_TO_WED"?4:5))candidate=addDays(candidate,1);break;
 case "WEEKLY":case "INTERVAL_WEEKS":candidate=addDays(completionDateKey,7*interval);break;
 case "CUSTOM_DAYS":{const allowed=validWeekdays(rule);if(!allowed.length)candidate=addDays(completionDateKey,7);else{candidate=addDays(completionDateKey,1);let guard=0;while(!allowed.includes(weekday(candidate))&&guard<14){candidate=addDays(candidate,1);guard++;}}break;}
 case "MONTHLY_DAY":{const b=jalaliParts(completionDateKey),n=shiftJalaliMonth(b.year,b.month,interval),d=Math.min(rule.recurrenceMonthlyDay??b.day,jalaliMonthLength(n.year,n.month));candidate=jalaliKey(n.year,n.month,d);break;}
 case "MONTHLY_LAST_WEEKDAY":{const b=jalaliParts(completionDateKey),n=shiftJalaliMonth(b.year,b.month,interval);candidate=jalaliKey(n.year,n.month,jalaliMonthLength(n.year,n.month));const desired=Math.max(0,Math.min(6,rule.recurrenceMonthlyLastWeekday??6));while(weekday(candidate)!==desired)candidate=addDays(candidate,-1);break;}
 case "YEARLY":{const b=jalaliParts(completionDateKey),year=b.year+interval,d=Math.min(b.day,jalaliMonthLength(year,b.month));candidate=jalaliKey(year,b.month,d);break;}
 default:return null;
 }
 return rule.recurrenceEndDateKey&&candidate>rule.recurrenceEndDateKey?null:candidate;
}
export function nextOccurrenceDateKey(rule,fromDateKey,workDaysMode="SAT_TO_THU",isCompleted=()=>false) {
 let cursor=rule.dateKey>fromDateKey?rule.dateKey:fromDateKey;
 for(let i=0;i<=366;i++){if(rule.recurrenceEndDateKey&&cursor>rule.recurrenceEndDateKey)return null;if(matchesRecurrence(rule,cursor,workDaysMode)&&!isCompleted(cursor))return cursor;cursor=addDays(cursor,1);}
 return null;
}
