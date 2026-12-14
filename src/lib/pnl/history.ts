import { readFileSync } from "fs";
import path from "path";
import type { DayInputs } from "./calc";

export type CogsState = "EMPTY" | "UNVERIFIED" | "COMPLETE" | "INCOMPLETE" | "ON_HOLD";

export type HistoryDay = DayInputs & {
  brand: string;
  month: string;
  date: string;
  cogsState: CogsState;
  cogsNote: string | null;
};

export type MonthParam = {
  brand: string;
  month: string;
  txnFeePct: number;
  adsFxToReport: number | null;
  usdToReport: number | null;
  platformFeePerDay: number | null;
  breakevenRoas: number | null;
};

function num(value: string | undefined): number | null {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapState(value: string): CogsState {
  if (value === "complete") return "COMPLETE";
  if (value === "incomplete_orange" || value === "incomplete_light_orange") return "INCOMPLETE";
  if (value === "incomplete_peach") return "ON_HOLD";
  if (value === "input_unverified") return "UNVERIFIED";
  return "EMPTY";
}

let cache: { days: HistoryDay[]; params: MonthParam[] } | null = null;

export function loadSheetHistory(): { days: HistoryDay[]; params: MonthParam[] } {
  if (cache) return cache;
  const root = path.join(process.cwd(), "data", "pnl");
  const days: HistoryDay[] = [];
  const text = readFileSync(path.join(root, "all_brands_days.csv"), "utf8");
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.split(",");
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = splitCsv(line);
    const row = Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? ""]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const curvay = row.brand === "curvay";
    days.push({
      brand: row.brand,
      month: row.month,
      date: row.date,
      grossSales: num(row.gross_sales),
      returns: num(row.returns),
      discounts: num(row.discounts),
      shippingIncome: num(row.shipping_income),
      googleAdsNative: num(curvay ? row.google_ads_aed : row.google_ads),
      otherAds: num(row.other_ads),
      cogs: num(row.cogs),
      fulfilment: num(row.fulfilment),
      platformFees: num(row.platform_fees),
      txnFeesActual: null,
      cogsState: mapState(row.cogs_state),
      cogsNote: row.cogs_note?.trim() || null,
    });
  }
  const params: MonthParam[] = [];
  const paramText = readFileSync(path.join(root, "month_params.csv"), "utf8").trim().split(/\r?\n/);
  const paramHeader = paramText[0].split(",");
  for (const line of paramText.slice(1)) {
    const cells = splitCsv(line);
    const row = Object.fromEntries(paramHeader.map((column, index) => [column, cells[index] ?? ""]));
    params.push({
      brand: row.brand,
      month: row.month,
      txnFeePct: Number(row.txn_fee_pct),
      adsFxToReport: num(row.aed_to_eur),
      usdToReport: num(row.usd_to_eur),
      platformFeePerDay: num(row.platform_fee_per_day_note),
      breakevenRoas: num(row.breakeven_roas),
    });
  }
  cache = { days, params };
  return cache;
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}

export const DRENN_EXPENSES = [
  { name: "Aayidh", category: "Team", amountNative: 550, currencyNative: "USD", fxRate: 0.746, amountReporting: 410.27, paidBy: "Faisal", note: "USD 550" },
  { name: "VA – Sept", category: "Team", amountNative: 50, currencyNative: "USD", fxRate: 0.746, amountReporting: 37.3, paidBy: "Faisal", note: "USD 50" },
  { name: "Poky", category: "Tools", amountNative: 3.1, currencyNative: "USD", fxRate: 0.746, amountReporting: 2.31, paidBy: "Faisal", note: "USD 3.10" },
  { name: "Cogs – Until Oct", category: "Stock", amountNative: 666.41, currencyNative: "GBP", fxRate: 1, amountReporting: 666.41, paidBy: "Faisal", takenOut: 666.41, note: "Check cogs sheet" },
  { name: "VA – Oct", category: "Team", amountNative: 50, currencyNative: "USD", fxRate: 0.746, amountReporting: 37.3, paidBy: "Faisal", note: "USD 50" },
  { name: "Poky Oct", category: "Tools", amountNative: 3.1, currencyNative: "USD", fxRate: 0.746, amountReporting: 2.31, paidBy: "Faisal", note: "USD 3.10" },
  { name: "Shopify Fees", category: "Shopify", amountNative: 0, currencyNative: "GBP", fxRate: 1, amountReporting: 0, paidBy: "Adil", note: "Added in PNL already" },
  { name: "Google Ads", category: "Ads", amountNative: 550, currencyNative: "GBP", fxRate: 1, amountReporting: 550, paidBy: "Adil", takenOut: 550, note: "Check ads" },
  { name: "Initial Investment Faisal Until Oct", category: "Partner", amountNative: 489.49, currencyNative: "GBP", fxRate: 1, amountReporting: 489.49, paidBy: "Faisal" },
];
