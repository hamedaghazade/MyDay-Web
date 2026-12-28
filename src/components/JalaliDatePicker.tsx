import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatJalaliDate, getJalaliMonthCells, shiftJalaliMonth } from "../jalaliCalendar.mjs";
import { getIranHoliday, isIranWeekend } from "../iranHolidays.mjs";

const weekdays = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const numbers = new Intl.NumberFormat("fa-IR");

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  required?: boolean;
  placeholder?: string;
  workDaysMode?: "SAT_TO_THU" | "SAT_TO_WED";
};

export function JalaliDatePicker({ label, value, onChange, min, required, placeholder = "انتخاب تاریخ", workDaysMode = "SAT_TO_THU" }: Props) {
  const [open, setOpen] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(value || min || todayKey());
  const cells = useMemo(() => getJalaliMonthCells(monthAnchor), [monthAnchor]);

  useEffect(() => {
    if (value) setMonthAnchor(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const selectedLabel = value
    ? formatJalaliDate(value, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : "";

  return (
    <div className="jalali-picker field">
      <span>{label}{required && <b> *</b>}</span>
      <button
        type="button"
        className={"jalali-picker-trigger" + (value ? " has-value" : "")}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-required={required}
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarDays size={17} />
        <span>{selectedLabel || placeholder}</span>
        <ChevronLeft className="jalali-picker-chevron" size={16} />
      </button>
      {open && (
        <div className="jalali-picker-popover" role="dialog" aria-label={label}>
          <div className="jalali-picker-header">
            <div><small>تقویم شمسی</small><strong>{formatJalaliDate(monthAnchor, { month: "long", year: "numeric" })}</strong></div>
            <div className="jalali-picker-actions">
              <button type="button" onClick={() => setMonthAnchor(todayKey())}>امروز</button>
              <button type="button" aria-label="ماه قبل" onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, -1))}><ChevronRight size={17} /></button>
              <button type="button" aria-label="ماه بعد" onClick={() => setMonthAnchor(shiftJalaliMonth(monthAnchor, 1))}><ChevronLeft size={17} /></button>
            </div>
          </div>
          <div className="jalali-picker-weekdays">{weekdays.map((day, index) => <span className={index === 6 || (index === 5 && workDaysMode === "SAT_TO_WED") ? "is-holiday" : ""} key={day}>{day}</span>)}</div>
          <div className="jalali-picker-grid">
            {cells.map((cell) => {
              const holiday = getIranHoliday(cell.dateKey);
              const weekend = isIranWeekend(cell.dateKey, workDaysMode);
              const disabled = !!min && cell.dateKey < min;
              const selected = cell.dateKey === value;
              return (
                <button
                  type="button"
                  key={cell.dateKey}
                  disabled={disabled}
                  title={holiday || (weekend ? "تعطیل هفتگی" : formatJalaliDate(cell.dateKey))}
                  aria-pressed={selected}
                  className={[
                    "jalali-picker-day",
                    !cell.isCurrentMonth ? "outside" : "",
                    weekend ? "weekend" : "",
                    holiday ? "holiday" : "",
                    selected ? "selected" : "",
                    cell.dateKey === todayKey() ? "today" : "",
                  ].filter(Boolean).join(" ")}
                  onClick={() => { onChange(cell.dateKey); setOpen(false); }}
                >
                  {numbers.format(cell.day)}
                  {holiday && <i />}
                </button>
              );
            })}
          </div>
          <div className="jalali-picker-footer">
            <span>تعطیل رسمی و هفتگی با رنگ مشخص شده‌اند.</span>
            {value && <button type="button" onClick={() => { onChange(""); setOpen(false); }}><X size={13} /> پاک‌کردن</button>}
          </div>
        </div>
      )}
    </div>
  );
}
