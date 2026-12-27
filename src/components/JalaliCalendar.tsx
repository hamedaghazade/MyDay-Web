import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatJalaliDate,
  getJalaliMonthCells,
  shiftJalaliMonth,
} from "../jalaliCalendar.mjs";
import { matchesRecurrence } from "../recurrence.mjs";
import type { TaskRecord } from "../taskService";

const WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

type Props = {
  selectedDate: string;
  today: string;
  tasks: TaskRecord[];
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED";
  onSelectDate: (dateKey: string) => void;
};

export function JalaliCalendar({ selectedDate, today, tasks, workDaysMode, onSelectDate }: Props) {
  const [monthAnchor, setMonthAnchor] = useState(selectedDate);

  useEffect(() => {
    setMonthAnchor(selectedDate);
  }, [selectedDate]);

  const cells = useMemo(() => getJalaliMonthCells(monthAnchor), [monthAnchor]);
  const taskDates = useMemo(() => new Set(cells.filter((cell) => tasks.some((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    return recurring ? matchesRecurrence(task, cell.dateKey, workDaysMode) : task.dateKey === cell.dateKey;
  })).map((cell) => cell.dateKey)), [cells, tasks, workDaysMode]);
  const monthTitle = formatJalaliDate(monthAnchor, { month: "long", year: "numeric" });

  return (
    <section className="calendar-card" aria-label="تقویم شمسی">
      <div className="calendar-card-header">
        <div>
          <span className="eyebrow">تقویم شمسی</span>
          <h2>{monthTitle}</h2>
        </div>
        <div className="calendar-controls">
          <button type="button" className="calendar-nav-button" aria-label="ماه قبل"
            onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, -1))}>
            <ChevronRight size={18} />
          </button>
          <button type="button" className="calendar-nav-button" aria-label="ماه بعد"
            onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, 1))}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" className="calendar-today-button" onClick={() => {
            setMonthAnchor(today);
            onSelectDate(today);
          }}>امروز</button>
        </div>
      </div>

      <div className="calendar-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day, index) => <span key={index}>{day}</span>)}
      </div>

      <div className="calendar-grid">
        {cells.map((cell) => {
          const selected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === today;
          const hasTasks = taskDates.has(cell.dateKey);
          return (
            <button
              type="button"
              key={cell.dateKey}
              className={[
                "calendar-day",
                !cell.isCurrentMonth ? "outside-month" : "",
                selected ? "selected" : "",
                isToday ? "today" : "",
              ].filter(Boolean).join(" ")}
              aria-label={formatJalaliDate(cell.dateKey, { weekday: "long", day: "numeric", month: "long" })}
              aria-pressed={selected}
              onClick={() => onSelectDate(cell.dateKey)}
            >
              <span>{new Intl.NumberFormat("fa-IR").format(cell.day)}</span>
              {hasTasks && <i className="calendar-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="calendar-legend">
        <span><i className="calendar-dot" /> روز دارای کار</span>
        <span><i className="calendar-today-dot" /> امروز</span>
      </div>
    </section>
  );
}
