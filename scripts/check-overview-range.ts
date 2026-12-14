import { addDays, daysInclusive, overviewWindow, parseYmd, previousWindow, shopCalendarDate } from "../src/lib/overview/range";

const now = new Date("2026-12-14T10:30:00.000Z");
const zone = "Europe/Berlin";
const today = shopCalendarDate(now, zone);
if (today.year !== 2026 || today.month !== 12 || today.day !== 14) {
  console.error("shop date", today);
  process.exit(1);
}
const day = overviewWindow("today", now, zone);
if (day.from !== "2026-12-14" || day.to !== "2026-12-14") process.exit(1);
const yesterday = overviewWindow("yesterday", now, zone);
if (yesterday.from !== "2026-12-13") process.exit(1);
const last30 = overviewWindow("last30", now, zone);
if (daysInclusive(parseYmd(last30.from)!, parseYmd(last30.to)!) !== 30) process.exit(1);
const month = overviewWindow("last_month", now, zone);
if (month.from !== "2026-11-01" || month.to !== "2026-11-30") process.exit(1);
const prev = previousWindow(day);
if (prev.from !== "2026-12-13" || prev.to !== "2026-12-13") process.exit(1);
if (formatCheck(addDays({ year: 2026, month: 3, day: 1 }, -1)) !== "2026-02-28") process.exit(1);

function formatCheck(date: { year: number; month: number; day: number }) {
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

console.log("overview ranges ok");
