export interface DateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface CalendarCell {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
  isFriday: boolean;
  isToday: boolean;
  isLastFridayOfMonth: boolean;
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function parseDateParts(dateStr: string | null | undefined): DateParts | null {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

export function formatDateStr(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Returns 0 = Sunday .. 6 = Saturday */
export function getSunWeekday(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Returns 0 = Monday .. 6 = Sunday */
export function getMonWeekday(year: number, month: number, day: number): number {
  return (getSunWeekday(year, month, day) + 6) % 7;
}

export function getTodayIST(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateStr: string): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const wd = SHORT_WEEKDAYS[getSunWeekday(p.year, p.month, p.day)];
  const mon = SHORT_MONTHS[p.month - 1];
  return `${wd}, ${p.day} ${mon} ${p.year}`;
}

export function formatAccessibleDate(dateStr: string): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const wd = FULL_WEEKDAYS[getSunWeekday(p.year, p.month, p.day)];
  const mon = FULL_MONTHS[p.month - 1];
  return `${wd}, ${p.day} ${mon} ${p.year}`;
}

export function getMonthTitle(year: number, month: number): string {
  return `${FULL_MONTHS[month - 1].toUpperCase()} ${year}`;
}

export function getShortMonthName(month: number): string {
  return SHORT_MONTHS[month - 1];
}

export function getLastFridayOfMonth(year: number, month: number): string {
  const lastDay = getDaysInMonth(year, month);
  for (let d = lastDay; d >= 1; d--) {
    if (getSunWeekday(year, month, d) === 5) {
      return formatDateStr(year, month, d);
    }
  }
  return formatDateStr(year, month, lastDay);
}

export function getNextFridayIST(fromDateStr?: string): string {
  const base = parseDateParts(fromDateStr ?? getTodayIST())!;
  const sunWd = getSunWeekday(base.year, base.month, base.day);
  const daysUntilFri = (5 - sunWd + 7) % 7;
  const utc = new Date(Date.UTC(base.year, base.month - 1, base.day + daysUntilFri));
  return formatDateStr(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function addDays(dateStr: string, delta: number): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const utc = new Date(Date.UTC(p.year, p.month - 1, p.day + delta));
  return formatDateStr(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
}

export function buildMonthGrid(year: number, month: number, todayStr = getTodayIST()): CalendarCell[] {
  const firstMonWd = getMonWeekday(year, month, 1);
  const daysInMonth = getDaysInMonth(year, month);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrev = getDaysInMonth(prevYear, prevMonth);

  const cells: CalendarCell[] = [];
  const lastFriCache = new Map<string, string>();
  const getLastFri = (y: number, m: number) => {
    const key = `${y}-${m}`;
    if (!lastFriCache.has(key)) lastFriCache.set(key, getLastFridayOfMonth(y, m));
    return lastFriCache.get(key)!;
  };

  // Leading days from previous month
  for (let i = firstMonWd - 1; i >= 0; i--) {
    const d = daysInPrev - i;
    const ds = formatDateStr(prevYear, prevMonth, d);
    cells.push({
      dateStr: ds,
      year: prevYear,
      month: prevMonth,
      day: d,
      isCurrentMonth: false,
      isFriday: getSunWeekday(prevYear, prevMonth, d) === 5,
      isToday: ds === todayStr,
      isLastFridayOfMonth: ds === getLastFri(prevYear, prevMonth),
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = formatDateStr(year, month, d);
    cells.push({
      dateStr: ds,
      year,
      month,
      day: d,
      isCurrentMonth: true,
      isFriday: getSunWeekday(year, month, d) === 5,
      isToday: ds === todayStr,
      isLastFridayOfMonth: ds === getLastFri(year, month),
    });
  }

  // Trailing days from next month to fill 42 cells (6 rows)
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  let nextDay = 1;
  while (cells.length < 42) {
    const ds = formatDateStr(nextYear, nextMonth, nextDay);
    cells.push({
      dateStr: ds,
      year: nextYear,
      month: nextMonth,
      day: nextDay,
      isCurrentMonth: false,
      isFriday: getSunWeekday(nextYear, nextMonth, nextDay) === 5,
      isToday: ds === todayStr,
      isLastFridayOfMonth: ds === getLastFri(nextYear, nextMonth),
    });
    nextDay++;
  }

  return cells;
}

export function isDateDisabled(dateStr: string, min?: string, max?: string): boolean {
  if (min && dateStr < min) return true;
  if (max && dateStr > max) return true;
  return false;
}

export function to12Hour(timeStr: string | null | undefined): {
  hour12: number;
  minute: number;
  period: "AM" | "PM";
} {
  const m = /^(\d{1,2}):(\d{2})$/.exec((timeStr || "").trim());
  if (!m) return { hour12: 4, minute: 0, period: "PM" };
  const h24 = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute: min, period };
}

export function to24Hour(hour12: number, minute: number, period: "AM" | "PM"): string {
  let h24 = hour12 % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function formatDisplayTime(timeStr: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!m) return timeStr;
  const { hour12, minute, period } = to12Hour(timeStr);
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function splitDateTime(dtStr: string | null | undefined): { date: string; time: string } {
  if (!dtStr) return { date: "", time: "" };
  const [datePart = "", timePart = ""] = dtStr.split("T");
  return {
    date: parseDateParts(datePart) ? datePart : "",
    time: /^\d{2}:\d{2}/.test(timePart) ? timePart.slice(0, 5) : "",
  };
}

export function joinDateTime(date: string, time: string): string {
  if (!date) return "";
  return `${date}T${time || "13:00"}`;
}

export function isEndAfterStart(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string
): boolean {
  if (!endDate) return true;
  if (endDate > startDate) return true;
  if (endDate < startDate) return false;
  return (endTime || "00:00") > (startTime || "00:00");
}
