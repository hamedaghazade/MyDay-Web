import { jalaliParts } from "./jalaliCalendar.mjs";

const FIXED_SOLAR_HOLIDAYS = new Map([
  ["1-1", "نوروز"],
  ["1-2", "نوروز"],
  ["1-3", "نوروز"],
  ["1-4", "نوروز"],
  ["1-12", "روز جمهوری اسلامی"],
  ["1-13", "روز طبیعت"],
  ["3-14", "رحلت امام خمینی"],
  ["3-15", "قیام ۱۵ خرداد"],
  ["11-22", "پیروزی انقلاب اسلامی"],
  ["12-29", "روز ملی شدن صنعت نفت"],
]);

/**
 * Returns fixed-date official Iranian solar-calendar holidays.
 * Lunar holidays are intentionally not inferred: their official dates are
 * announced annually and must come from a verified, current source.
 */
export function getIranHoliday(dateKey) {
  const { month, day } = jalaliParts(dateKey);
  return FIXED_SOLAR_HOLIDAYS.get(`${month}-${day}`) ?? null;
}

/** Saturday = 0 ... Friday = 6, matching the Android recurrence contract. */
export function getJalaliWeekday(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 1) % 7;
}

export function isIranWeekend(dateKey, workDaysMode = "SAT_TO_THU") {
  const weekday = getJalaliWeekday(dateKey);
  return weekday === 6 || (workDaysMode === "SAT_TO_WED" && weekday === 5);
}
