export type JalaliDateParts = { year: number; month: number; day: number };
export type JalaliMonthCell = JalaliDateParts & {
  dateKey: string;
  isCurrentMonth: boolean;
};

export function addGregorianDays(dateKey: string, amount: number): string;
export function jalaliParts(dateKey: string): JalaliDateParts;
export function formatJalaliDate(dateKey: string, options?: Intl.DateTimeFormatOptions): string;
export function getJalaliMonthCells(referenceDateKey: string): JalaliMonthCell[];
export function shiftJalaliMonth(referenceDateKey: string, delta: number): string;
