import { memo, useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatJalaliDate,
  getJalaliMonthCells,
  shiftJalaliMonth,
} from "../jalaliCalendar.mjs";
import { getIranHoliday, isIranWeekend } from "../iranHolidays.mjs";
import { matchesRecurrence } from "../recurrence.mjs";
import type { TaskRecord } from "../taskService";

const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const PERSIAN_NUMBER_FORMATTER = new Intl.NumberFormat("fa-IR");

type Props = {
  selectedDate: string;
  today: string;
  tasks: TaskRecord[];
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED";
  onSelectDate: (dateKey: string) => void;
};

export const JalaliCalendar = memo(function JalaliCalendar({ selectedDate, today, tasks, workDaysMode, onSelectDate }: Props) {
  const [monthAnchor, setMonthAnchor] = useState(selectedDate);

  useEffect(() => {
    setMonthAnchor(selectedDate);
  }, [selectedDate]);

  const cells = useMemo(() => getJalaliMonthCells(monthAnchor), [monthAnchor]);
  const taskDates = useMemo(() => {
    const dates = new Set<string>();
    const oneOffDates = new Set<string>();
    const recurringTasks: TaskRecord[] = [];
    for (const task of tasks) {
      if (task.recurrence && task.recurrence !== "NONE") recurringTasks.push(task);
      else oneOffDates.add(task.dateKey);
    }
    for (const cell of cells) {
      if (oneOffDates.has(cell.dateKey) || recurringTasks.some((task) => matchesRecurrence(task, cell.dateKey, workDaysMode))) {
        dates.add(cell.dateKey);
      }
    }
    return dates;
  }, [cells, tasks, workDaysMode]);
  const dayLabels = useMemo(() => new Map(
    cells.map((cell) => [cell.dateKey, formatJalaliDate(cell.dateKey, { weekday: "long", day: "numeric", month: "long" })])
  ), [cells]);

  const monthTitle = formatJalaliDate(monthAnchor, { month: "long", year: "numeric" });
  const selectedHoliday = getIranHoliday(selectedDate);
  const selectedWeekend = isIranWeekend(selectedDate, workDaysMode);
  const selectedHasTasks = taskDates.has(selectedDate);

  return (
    <section className="calendar-card" aria-label="تقویم شمسی">
      <div className="calendar-card-header">
        <div className="calendar-title-wrap">
          <span className="calendar-title-icon"><CalendarDays size={18} /></span>
          <div>
            <span className="eyebrow">برنامه‌ریزی ماهانه</span>
            <h2>{monthTitle}</h2>
          </div>
        </div>
        <div className="calendar-controls">
          <button type="button" className="calendar-today-button" onClick={() => {
            setMonthAnchor(today);
            onSelectDate(today);
          }}>امروز</button>
          <button type="button" className="calendar-nav-button" aria-label="ماه قبل"
            onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, -1))}>
            <ChevronRight size={18} />
          </button>
          <button type="button" className="calendar-nav-button" aria-label="ماه بعد"
            onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, 1))}>
            <ChevronLeft size={18} />
          </button>
        </div>
      </div>

      <div className="calendar-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day, index) => <span className={index === 6 || (index === 5 && workDaysMode === "SAT_TO_WED") ? "weekend-heading" : ""} key={index}>{day}</span>)}
      </div>

      <div className="calendar-grid">
        {cells.map((cell) => {
          const selected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === today;
          const hasTasks = taskDates.has(cell.dateKey);
          const holiday = getIranHoliday(cell.dateKey);
          const weekend = isIranWeekend(cell.dateKey, workDaysMode);
          const label = dayLabels.get(cell.dateKey) ?? "";
          const accessibleLabel = [label, holiday, weekend && !holiday ? "تعطیل هفتگی" : ""].filter(Boolean).join("، ");
          return (
            <button
              type="button"
              key={cell.dateKey}
              className={[
                "calendar-day",
                !cell.isCurrentMonth ? "outside-month" : "",
                weekend ? "weekend" : "",
                holiday ? "holiday" : "",
                selected ? "selected" : "",
                isToday ? "today" : "",
              ].filter(Boolean).join(" ")}
              aria-label={accessibleLabel}
              title={accessibleLabel}
              aria-pressed={selected}
              onClick={() => onSelectDate(cell.dateKey)}
            >
              <span className="calendar-day-number">{PERSIAN_NUMBER_FORMATTER.format(cell.day)}</span>
              {holiday
                ? <small className="calendar-day-event">{holiday}</small>
                : weekend
                  ? <small className="calendar-day-event weekend-caption">تعطیل</small>
                  : <span className="calendar-day-spacer" />}
              {hasTasks && <i className="calendar-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="calendar-selected-summary">
        <div>
          <strong>{formatJalaliDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })}</strong>
          <span>{selectedHasTasks ? "برای این روز کار ثبت شده است" : "برای این روز کاری ثبت نشده است"}</span>
        </div>
        {(selectedHoliday || selectedWeekend) && (
          <span className="calendar-holiday-chip">{selectedHoliday ?? "تعطیلی هفتگی"}</span>
        )}
      </div>

      <div className="calendar-legend">
        <span><i className="calendar-dot" /> دارای کار</span>
        <span><i className="calendar-weekend-swatch" /> تعطیلی هفتگی</span>
        <span><i className="calendar-holiday-swatch" /> تعطیل رسمی</span>
        <span><i className="calendar-today-dot" /> امروز</span>
      </div>
      <p className="calendar-data-note">تعطیلات قمری پس از تأیید تقویم رسمی هر سال اضافه می‌شوند.</p>
    </section>
  );
});
