export type OverviewPreset = "today" | "yesterday" | "last7" | "last30" | "mtd" | "last_month" | "ytd" | "custom";

export type DateWindow = { from: string; to: string; label: string };

const PRESETS: OverviewPreset[] = ["today", "yesterday", "last7", "last30", "mtd", "last_month", "ytd", "custom"];

export function isOverviewPreset(value: string): value is OverviewPreset {
  return (PRESETS as string[]).includes(value);
}

type Ymd = { year: number; month: number; day: number };

export function shopCalendarDate(now: Date, timeZone: string): Ymd {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

export function formatYmd(date: Ymd): string {
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

export function parseYmd(value: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

export function addDays(date: Ymd, days: number): Ymd {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day));
  next.setUTCDate(next.getUTCDate() + days);
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

export function daysInclusive(from: Ymd, to: Ymd): number {
  const start = Date.UTC(from.year, from.month - 1, from.day);
  const end = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((end - start) / 86_400_000) + 1;
}

export function overviewWindow(
  preset: OverviewPreset,
  now: Date,
  timeZone: string,
  custom?: { from?: string; to?: string },
): DateWindow {
  const today = shopCalendarDate(now, timeZone);
  if (preset === "yesterday") {
    const day = addDays(today, -1);
    return { from: formatYmd(day), to: formatYmd(day), label: "Yesterday" };
  }
  if (preset === "last7") return { from: formatYmd(addDays(today, -6)), to: formatYmd(today), label: "Last 7 days" };
  if (preset === "last30") return { from: formatYmd(addDays(today, -29)), to: formatYmd(today), label: "Last 30 days" };
  if (preset === "mtd") return { from: formatYmd({ ...today, day: 1 }), to: formatYmd(today), label: "Month to date" };
  if (preset === "last_month") {
    const firstThis = { year: today.year, month: today.month, day: 1 };
    const lastPrev = addDays(firstThis, -1);
    return { from: formatYmd({ ...lastPrev, day: 1 }), to: formatYmd(lastPrev), label: "Last month" };
  }
  if (preset === "ytd") return { from: formatYmd({ year: today.year, month: 1, day: 1 }), to: formatYmd(today), label: "Year to date" };
  if (preset === "custom") {
    const from = parseYmd(custom?.from ?? "");
    const to = parseYmd(custom?.to ?? "");
    if (!from || !to) throw new Error("Custom range needs a from and to date.");
    if (daysInclusive(from, to) < 1) throw new Error("The custom range ends before it starts.");
    if (daysInclusive(from, to) > 400) throw new Error("Custom range is limited to 400 days.");
    return { from: formatYmd(from), to: formatYmd(to), label: "Custom" };
  }
  return { from: formatYmd(today), to: formatYmd(today), label: "Today" };
}

export function previousWindow(window: DateWindow): DateWindow {
  const from = parseYmd(window.from);
  const to = parseYmd(window.to);
  if (!from || !to) return window;
  const length = daysInclusive(from, to);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(length - 1));
  return { from: formatYmd(prevFrom), to: formatYmd(prevTo), label: "Previous period" };
}

/** UTC instant for the start or end of a shop-local calendar day. */
export function zonedBoundaryUtc(date: string, timeZone: string, end: boolean): string {
  const ymd = parseYmd(date);
  if (!ymd) throw new Error("Invalid date.");
  const wall = end
    ? { ...addDays(ymd, 1), hour: 0, minute: 0, second: 0 }
    : { ...ymd, hour: 0, minute: 0, second: 0 };
  const utc = wallTimeToUtc(wall, timeZone);
  if (end) utc.setUTCMilliseconds(utc.getUTCMilliseconds() - 1);
  return utc.toISOString();
}

function wallTimeToUtc(
  wall: { year: number; month: number; day: number; hour: number; minute: number; second: number },
  timeZone: string,
): Date {
  const guess = new Date(Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(guess);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}
