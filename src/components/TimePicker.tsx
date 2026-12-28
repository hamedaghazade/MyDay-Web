import { Clock3, X } from "lucide-react";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
};

const hours = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, "0"));
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));

export function TimePicker({ label, value, onChange, optional = false }: Props) {
  const [hour = "", minute = ""] = value.split(":");
  return (
    <div className="field time-picker-field">
      <span>{label}</span>
      <div className={"time-picker-control" + (value ? " has-value" : "")}>
        <Clock3 size={17} aria-hidden="true" />
        <div className="time-picker-selects" dir="ltr">
          <label>
            <span className="sr-only">ساعت</span>
            <select aria-label="ساعت" value={hour} onChange={(event) => onChange(`${event.target.value}:${minute || "00"}`)}>
              <option value="">--</option>
              {hours.map((item) => <option value={item} key={item}>{item}</option>)}
            </select>
          </label>
          <b>:</b>
          <label>
            <span className="sr-only">دقیقه</span>
            <select aria-label="دقیقه" value={minute || "00"} onChange={(event) => onChange(`${hour || "09"}:${event.target.value}`)}>
              {minutes.map((item) => <option value={item} key={item}>{item}</option>)}
            </select>
          </label>
        </div>
        {optional && value && <button type="button" className="time-clear" onClick={() => onChange("")} aria-label="پاک‌کردن ساعت"><X size={14} /></button>}
      </div>
      <small className="time-helper">{value ? `ساعت انتخاب‌شده: ${value.replace(":", " : ")}` : "بدون زمان مشخص"}</small>
    </div>
  );
}
