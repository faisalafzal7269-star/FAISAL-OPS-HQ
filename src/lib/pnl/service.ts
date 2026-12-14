import { getPrisma } from "../prisma";
import { calcDay, calcTotals, type DayInputs, type MonthSettings } from "./calc";
import { brandForStore, daysInMonth, monthsBetween, type PnlBrand } from "./brands";
import { DRENN_EXPENSES, loadSheetHistory, type CogsState, type HistoryDay } from "./history";

const FIELDS = [
  "grossSales",
  "returns",
  "discounts",
  "shippingIncome",
  "googleAdsNative",
  "otherAds",
  "cogs",
  "fulfilment",
  "platformFees",
] as const;

type Field = (typeof FIELDS)[number];

type Override = { value: string | null; actor: string; at: string };

const memoryOverrides = new Map<string, Override>();
const memoryExpenses = new Map<string, Array<Record<string, unknown>>>();
const memorySettings = new Map<string, Partial<MonthSettings> & { vatEnabled?: boolean; breakevenRoas?: number | null }>();
let imported = false;

function key(storeId: string, date: string, field: string) {
  return `${storeId}|${date}|${field}`;
}

function inputsFromHistory(day: HistoryDay | undefined): DayInputs {
  return {
    grossSales: day?.grossSales ?? null,
    returns: day?.returns ?? null,
    discounts: day?.discounts ?? null,
    shippingIncome: day?.shippingIncome ?? null,
    googleAdsNative: day?.googleAdsNative ?? null,
    otherAds: day?.otherAds ?? null,
    cogs: day?.cogs ?? null,
    fulfilment: day?.fulfilment ?? null,
    platformFees: day?.platformFees ?? null,
    txnFeesActual: null,
  };
}

function applyOverride(input: DayInputs, field: Field, value: string | null): DayInputs {
  const next = { ...input };
  next[field] = value == null || value === "" ? null : Number(value);
  return next;
}

export async function ensurePnlImported() {
  if (imported) return;
  imported = true;
  const db = getPrisma();
  if (!db) {
    if (!memoryExpenses.has("store_drenn")) memoryExpenses.set("store_drenn", DRENN_EXPENSES.map((row) => ({ ...row, id: row.name })));
    return;
  }
  try {
    const existing = await db.pnlMonthSettings.count();
    if (existing > 0) return;
    const { params } = loadSheetHistory();
    for (const param of params) {
      const storeId = `store_${param.brand}`;
      await db.pnlMonthSettings.create({
        data: {
          storeId,
          month: param.month,
          txnFeePct: param.txnFeePct,
          adsFxToReport: param.adsFxToReport,
          usdToReport: param.usdToReport,
          breakevenRoas: param.breakevenRoas,
        },
      });
    }
    for (const expense of DRENN_EXPENSES) {
      await db.pnlExpense.create({ data: { storeId: "store_drenn", ...expense } });
    }
  } catch (error) {
    console.error("P&L import skipped", error instanceof Error ? error.message : "error");
    imported = false;
  }
}

async function overridesFor(storeId: string, month: string): Promise<Map<string, { value: string | null; state?: string; note?: string | null }>> {
  const map = new Map<string, { value: string | null; state?: string; note?: string | null }>();
  for (const [id, override] of memoryOverrides) {
    if (id.startsWith(`${storeId}|${month}`)) {
      const [, date, field] = id.split("|");
      map.set(`${date}|${field}`, { value: override.value });
    }
  }
  const db = getPrisma();
  if (!db) return map;
  try {
    const rows = await db.pnlEntry.findMany({ where: { storeId, date: { startsWith: month } } });
    for (const row of rows) {
      map.set(`${row.date}|${row.field}`, { value: row.overrideValue ?? row.autoValue, state: row.state, note: row.note });
    }
  } catch {
    return map;
  }
  return map;
}

async function settingsFor(brand: PnlBrand, month: string): Promise<MonthSettings & { vatEnabled: boolean; breakevenRoas: number | null; usdToReport: number | null }> {
  const history = loadSheetHistory().params.find((item) => item.brand === brand.key && item.month === month);
  const base = {
    txnFeePct: history?.txnFeePct ?? 0.05,
    adsFxToReport: history?.adsFxToReport ?? (brand.hasAedProfit ? 0.235 : null),
    useActualFees: false,
    vatEnabled: false,
    breakevenRoas: history?.breakevenRoas ?? 1.7,
    usdToReport: history?.usdToReport ?? null,
  };
  const mem = memorySettings.get(`${brand.storeId}|${month}`);
  const db = getPrisma();
  let saved = mem;
  if (db) {
    try {
      const row = await db.pnlMonthSettings.findUnique({ where: { storeId_month: { storeId: brand.storeId, month } } });
      if (row) {
        saved = {
          txnFeePct: row.txnFeePct,
          adsFxToReport: row.adsFxToReport,
          useActualFees: row.useActualFees,
          vatEnabled: row.vatEnabled,
          breakevenRoas: row.breakevenRoas,
        };
      }
    } catch {
      saved = mem;
    }
  }
  return { ...base, ...saved, vatEnabled: saved?.vatEnabled ?? false };
}

export async function monthView(storeId: string, brandKey: string, month: string) {
  await ensurePnlImported();
  const brand = brandForStore(storeId, brandKey);
  const history = loadSheetHistory().days.filter((day) => day.brand === brand.key && day.month === month);
  const byDate = new Map(history.map((day) => [day.date, day]));
  const overrides = await overridesFor(brand.storeId, month);
  const settings = await settingsFor(brand, month);
  const days = daysInMonth(month).map((date) => {
    let input = inputsFromHistory(byDate.get(date));
    const overridden: string[] = [];
    for (const field of FIELDS) {
      const hit = overrides.get(`${date}|${field}`);
      if (!hit) continue;
      const manual = memoryOverrides.has(key(brand.storeId, date, field));
      input = applyOverride(input, field, hit.value);
      if (manual) overridden.push(field);
    }
    const sheet = byDate.get(date);
    const cogs = overrides.get(`${date}|cogs`);
    const calc = calcDay(input, settings, { hasAedProfit: brand.hasAedProfit });
    const state = (cogs?.state as CogsState | undefined) || sheet?.cogsState || "EMPTY";
    return {
      date,
      input,
      calc,
      cogsState: state,
      cogsNote: state === "COMPLETE" ? null : cogs?.note ?? sheet?.cogsNote ?? null,
      overridden,
    };
  });
  const totals = calcTotals(
    days.map((day) => day.input),
    settings,
    { hasAedProfit: brand.hasAedProfit },
  );
  return { brand, month, settings, days, totals, months: monthsBetween(brand.firstMonth, brand.lastMonth) };
}

export async function summaryView(storeId: string, brandKey: string) {
  const brand = brandForStore(storeId, brandKey);
  const months = monthsBetween(brand.firstMonth, brand.lastMonth);
  const rows = [];
  for (const month of months) {
    const view = await monthView(storeId, brandKey, month);
    rows.push({ month, ...view.totals, cogs: view.days.reduce((sum, day) => sum + (day.input.cogs ?? 0), 0) });
  }
  return {
    brand,
    rows,
    ytd: sumWindow(rows),
    year2027: brand.summary === "rolling13" ? sumWindow(rows.filter((row) => row.month.startsWith("2027"))) : null,
    grand: brand.summary === "rolling13" ? sumWindow(rows) : null,
  };
}

function sumWindow(rows: Array<{ netRevenue: number; totalAds: number; cogs: number; netProfit: number }>) {
  const netRevenue = rows.reduce((sum, row) => sum + row.netRevenue, 0);
  const totalAds = rows.reduce((sum, row) => sum + row.totalAds, 0);
  const netProfit = rows.reduce((sum, row) => sum + row.netProfit, 0);
  return {
    netRevenue,
    totalAds,
    cogs: rows.reduce((sum, row) => sum + row.cogs, 0),
    netProfit,
    netMargin: netRevenue === 0 ? 0 : netProfit / netRevenue,
    roas: totalAds === 0 ? 0 : netRevenue / totalAds,
    poas: totalAds === 0 ? 0 : netProfit / totalAds,
  };
}

export async function setOverride(storeId: string, date: string, field: Field, value: string | null, actor: string, reason: string) {
  const id = key(storeId, date, field);
  const before = memoryOverrides.get(id)?.value ?? null;
  memoryOverrides.set(id, { value, actor, at: new Date().toISOString() });
  const db = getPrisma();
  if (db) {
    const existing = await db.pnlEntry.findUnique({ where: { storeId_date_field: { storeId, date, field } } }).catch(() => null);
    await db.pnlEntry.upsert({
      where: { storeId_date_field: { storeId, date, field } },
      create: { storeId, date, field, overrideValue: value, source: "MANUAL", state: "UNVERIFIED", updatedBy: actor },
      update: { overrideValue: value, updatedBy: actor },
    });
    await db.pnlAudit.create({
      data: { storeId, date, field, actor, action: value == null ? "OVERRIDE_CLEAR" : "OVERRIDE_SET", before: existing?.overrideValue ?? before, after: value, reason },
    });
  }
}

export async function listExpenses(storeId: string) {
  await ensurePnlImported();
  const db = getPrisma();
  if (db) {
    try {
      return await db.pnlExpense.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });
    } catch {
      return memoryExpenses.get(storeId) ?? [];
    }
  }
  return memoryExpenses.get(storeId) ?? (storeId === "store_drenn" ? DRENN_EXPENSES : []);
}

export async function addExpense(
  storeId: string,
  input: {
    name: string;
    category: string;
    amountNative: number;
    currencyNative: string;
    fxRate: number;
    amountReporting: number;
    paidBy?: string;
    takenOut?: number;
    note?: string;
  },
) {
  const db = getPrisma();
  if (db) return db.pnlExpense.create({ data: { storeId, ...input } });
  const list = memoryExpenses.get(storeId) ?? [];
  const row = { ...input, id: `${input.name}-${list.length}` };
  memoryExpenses.set(storeId, [...list, row]);
  return row;
}

export async function listAudit(storeId: string) {
  const db = getPrisma();
  if (!db) return [];
  try {
    return await db.pnlAudit.findMany({ where: { storeId }, orderBy: { at: "desc" }, take: 80 });
  } catch {
    return [];
  }
}

export function isField(value: string): value is Field {
  return (FIELDS as readonly string[]).includes(value);
}
