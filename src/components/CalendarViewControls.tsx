import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { formatJalaliDate } from "../jalaliCalendar.mjs";
import { getIranHoliday, isIranWeekend } from "../iranHolidays.mjs";

export type CalendarViewMode = "MONTH" | "WEEK" | "DAY";

type Props = {
  mode: CalendarViewMode;
  selectedDate: string;
  today: string;
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED";
  onModeChange: (mode: CalendarViewMode) => void;
  onSelectDate: (dateKey: string) => void;
};

function addDays(key: string, amount: number): string {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function weekStart(key: string): string {
  const date = new Date(`${key}T12:00:00Z`);
  return addDays(key, -((date.getUTCDay() + 1) % 7));
}

const MODES: [CalendarViewMode, string][] = [["MONTH", "ماه"], ["WEEK", "هفته"], ["DAY", "روز"]];

export function CalendarViewControls({ mode, selectedDate, today, workDaysMode, onModeChange, onSelectDate }: Props) {
  const start = weekStart(selectedDate);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(start, index));
  return (
    <section className="calendar-view-controls" aria-label="تنظیم نمای تقویم">
      <div className="calendar-view-toolbar">
        <div className="calendar-view-title"><CalendarDays size={17} /><strong>نمایش تقویم</strong></div>
        <div className="calendar-view-tabs" role="group" aria-label="نوع نمایش">
          {MODES.map(([value, label]) => <button type="button" key={value} className={mode === value ? "active" : ""} aria-pressed={mode === value} onClick={() => onModeChange(value)}>{label}</button>)}
        </div>
      </div>
      {mode === "WEEK" && <div className="week-strip">
        {weekDays.map((dateKey) => {
          const selected = dateKey === selectedDate;
          const weekend = isIranWeekend(dateKey, workDaysMode);
          const holiday = getIranHoliday(dateKey);
          return <button type="button" key={dateKey} className={["week-strip-day",selected?"selected":"",weekend?"weekend":"",holiday?"holiday":""].filter(Boolean).join(" ")} aria-pressed={selected} onClick={() => onSelectDate(dateKey)}>
            <small>{formatJalaliDate(dateKey,{weekday:"short"})}</small><strong>{formatJalaliDate(dateKey,{day:"numeric"})}</strong><span>{holiday ? "تعطیل رسمی" : weekend ? "تعطیل" : formatJalaliDate(dateKey,{month:"short"})}</span>
          </button>;
        })}
      </div>}
      {mode === "DAY" && <div className="day-strip">
        <button type="button" aria-label="روز قبل" onClick={() => onSelectDate(addDays(selectedDate,-1))}><ChevronRight size={18}/></button>
        <div><small>برنامه روزانه</small><strong>{formatJalaliDate(selectedDate,{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</strong>{selectedDate===today&&<span>امروز</span>}</div>
        <button type="button" aria-label="روز بعد" onClick={() => onSelectDate(addDays(selectedDate,1))}><ChevronLeft size={18}/></button>
        <button type="button" className="calendar-today-button" onClick={() => onSelectDate(today)}>امروز</button>
      </div>}
    </section>
  );
}
