// The calendar's words and week, always Romanian: nothing here asks the phone for its language or region.

export type YearMonth = { year: number; month: number };

/** Index 0 is Sunday, as `Date.getDay()` counts. */
export const RO_DAYS = ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"] as const;
export const RO_MONTHS = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"] as const;
const RO_MONTHS_SHORT = ["ian.", "feb.", "mar.", "apr.", "mai", "iun.", "iul.", "aug.", "sept.", "oct.", "nov.", "dec."] as const;
/** Index 0 is Sunday. */
const RO_DAY_LETTERS = ["D", "L", "Ma", "Mi", "J", "V", "S"] as const;

/** The week starts on Monday (`Date.getDay()` numbering). */
export const RO_FIRST_WEEKDAY = 1;
export const MONTH_ROWS = 6;

/** The seven column heads, from the week's first day: "L Ma Mi J V S D". */
export function weekdayLetters(firstWeekday: number = RO_FIRST_WEEKDAY): string[] {
  return Array.from({ length: 7 }, (_, i) => RO_DAY_LETTERS[(firstWeekday + i) % 7] ?? "");
}

/** "decembrie 2026". */
export function monthTitle({ year, month }: YearMonth): string {
  return `${RO_MONTHS[month] ?? ""} ${year}`;
}

/** What a screen reader says for a day: "marți, 29 decembrie 2026". */
export function dayLabel(date: Date): string {
  return `${RO_DAYS[date.getDay()] ?? ""}, ${date.getDate()} ${RO_MONTHS[date.getMonth()] ?? ""} ${date.getFullYear()}`;
}

/** "29 dec. 2026", for a date shown in a field. */
export function shortDate(date: Date): string {
  return `${date.getDate()} ${RO_MONTHS_SHORT[date.getMonth()] ?? ""} ${date.getFullYear()}`;
}

/** "29 decembrie". */
export function dayAndMonth(date: Date): string {
  return `${date.getDate()} ${RO_MONTHS[date.getMonth()] ?? ""}`;
}

/** The local calendar day of a moment: "2026-12-21". */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export type MonthCell = { key: string; day: number; label: string } | null;

/** A month as six rows of seven cells; the days before the 1st and after the last are empty. */
export function weeksOf({ year, month }: YearMonth, firstWeekday: number = RO_FIRST_WEEKDAY): MonthCell[][] {
  const lead = (new Date(year, month, 1).getDay() - firstWeekday + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: MonthCell[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= days; day++) {
    // Built from calendar fields, never by adding milliseconds, so DST and midnight can't shift a day.
    const date = new Date(year, month, day);
    cells.push({ key: dayKey(date), day, label: dayLabel(date) });
  }
  while (cells.length < MONTH_ROWS * 7) cells.push(null);
  return Array.from({ length: MONTH_ROWS }, (_, r) => cells.slice(r * 7, r * 7 + 7));
}
