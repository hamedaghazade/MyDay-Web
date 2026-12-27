const persianPartsFormatter = new Intl.DateTimeFormat("en-US-u-ca-persian", {
  calendar: "persian",
  timeZone: "UTC",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function parseDateKey(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new Error("Invalid date key");
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function toDateKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function addGregorianDays(dateKey, amount) {
  const date = parseDateKey(dateKey);
  date.setUTCDate(date.getUTCDate() + amount);
  return toDateKey(date);
}

export function jalaliParts(dateKey) {
  const parts = persianPartsFormatter.formatToParts(parseDateKey(dateKey));
  const read = (type) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function formatJalaliDate(dateKey, options = {}) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    calendar: "persian",
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...options,
  }).format(parseDateKey(dateKey));
}

export function getJalaliMonthCells(referenceDateKey) {
  const reference = jalaliParts(referenceDateKey);
  let firstDay = referenceDateKey;

  for (let attempt = 0; attempt < 32 && jalaliParts(firstDay).day !== 1; attempt += 1) {
    firstDay = addGregorianDays(firstDay, -1);
  }

  const firstWeekday = parseDateKey(firstDay).getUTCDay();
  const saturdayFirstOffset = (firstWeekday + 1) % 7;
  const gridStart = addGregorianDays(firstDay, -saturdayFirstOffset);

  return Array.from({ length: 42 }, (_, index) => {
    const dateKey = addGregorianDays(gridStart, index);
    const parts = jalaliParts(dateKey);
    return {
      dateKey,
      ...parts,
      isCurrentMonth: parts.year === reference.year && parts.month === reference.month,
    };
  });
}

export function shiftJalaliMonth(referenceDateKey, delta) {
  if (!Number.isInteger(delta) || delta === 0) return referenceDateKey;
  const cells = getJalaliMonthCells(referenceDateKey);
  const firstDay = cells.find((cell) => cell.isCurrentMonth && cell.day === 1)?.dateKey ?? referenceDateKey;
  let target = delta > 0 ? addGregorianDays(firstDay, 32) : addGregorianDays(firstDay, -1);

  for (let attempt = 0; attempt < 32 && jalaliParts(target).day !== 1; attempt += 1) {
    target = addGregorianDays(target, -1);
  }
  return target;
}
