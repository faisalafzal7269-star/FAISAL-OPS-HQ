"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import type { StoreDTO } from "@/lib/types";
import { api, cn } from "./ui";

type Day = {
  date: string;
  input: Record<string, number | null>;
  calc: {
    netRevenue: number;
    googleAds: number;
    totalAds: number;
    txnFees: number;
    grossProfit: number;
    netProfit: number;
    netProfitAed: number | null;
    netMargin: number;
    roas: number;
    poas: number;
  };
  cogsState: string;
  cogsNote: string | null;
  overridden: string[];
};

type MonthPayload = {
  brand: { key: string; currency: string; hasAedProfit: boolean; name: string };
  month: string;
  months: string[];
  settings: { txnFeePct: number; adsFxToReport: number | null; useActualFees: boolean; vatEnabled: boolean; breakevenRoas: number | null };
  days: Day[];
  totals: Day["calc"];
};

const money = (value: number | null | undefined, currency: string) => (value == null ? "—" : formatMoney(String(round2(value)), currency));
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const ratio = (value: number) => `${value.toFixed(2)}x`;
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

function cogsClass(state: string) {
  if (state === "COMPLETE") return "bg-[#FFF2CC]";
  if (state === "INCOMPLETE") return "bg-[#FFA500]";
  if (state === "ON_HOLD") return "bg-[#F9CB9C]";
  if (state === "UNVERIFIED") return "bg-[#FFF6D6]";
  return "";
}

export function PnlWorkspace({ store }: { store: StoreDTO }) {
  const [tab, setTab] = useState<"month" | "summary" | "expenses" | "audit">("month");
  const [month, setMonth] = useState("2026-12");
  const [data, setData] = useState<MonthPayload | null>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [expenses, setExpenses] = useState<Array<Record<string, unknown>>>([]);
  const [audit, setAudit] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [vat, setVat] = useState(false);

  useEffect(() => {
    setData(null);
    setSummary(null);
    let cancelled = false;
    const monthUrl = `/api/pnl/${store.id}?view=month&month=${month}&brandKey=${store.brandKey}`;
    api<MonthPayload>(monthUrl)
      .then((payload) => {
        if (!cancelled) {
          setData(payload);
          setVat(Boolean(payload.settings.vatEnabled));
          if (!payload.months.includes(month) && payload.months.length) setMonth(payload.months[payload.months.length - 1]);
        }
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load P&L.");
      });
    return () => {
      cancelled = true;
    };
  }, [store.id, store.brandKey, month]);

  useEffect(() => {
    if (tab === "summary") {
      api<Record<string, unknown>>(`/api/pnl/${store.id}?view=summary&brandKey=${store.brandKey}`).then(setSummary).catch(() => setSummary(null));
    }
    if (tab === "expenses") {
      api<{ expenses: Array<Record<string, unknown>> }>(`/api/pnl/${store.id}?view=expenses`).then((payload) => setExpenses(payload.expenses)).catch(() => setExpenses([]));
    }
    if (tab === "audit") {
      api<{ audit: Array<Record<string, unknown>> }>(`/api/pnl/${store.id}?view=audit`).then((payload) => setAudit(payload.audit)).catch(() => setAudit([]));
    }
  }, [tab, store.id, store.brandKey]);

  async function override(date: string, field: string, current: number | null) {
    const next = window.prompt(`Override ${field} for ${date}. Blank clears it.`, current == null ? "" : String(current));
    if (next == null) return;
    await api(`/api/pnl/${store.id}`, { method: "PATCH", body: JSON.stringify({ date, field, overrideValue: next, reason: "Manual override" }) });
    const payload = await api<MonthPayload>(`/api/pnl/${store.id}?view=month&month=${month}&brandKey=${store.brandKey}`);
    setData(payload);
  }

  const currency = data?.brand.currency || "EUR";
  const aed = data?.brand.hasAedProfit;

  return (
    <div className="h-full overflow-auto px-6 py-6" data-pnl-store={store.id}>
      <div className="mx-auto max-w-[1400px]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-950">{store.name} P&L</h2>
            <p className="text-sm text-slate-500">Sheet formulas, {currency}. VAT is off unless you turn it on. Net profit matches the sheets with VAT off.</p>
          </div>
          <div className="flex gap-2">
            {(["month", "summary", "expenses", "audit"] as const).map((item) => (
              <button key={item} type="button" onClick={() => setTab(item)} className={cn("rounded-full px-3 py-1 text-sm capitalize", tab === item ? "bg-slate-950 text-white" : "bg-white ring-1 ring-slate-200")}>
                {item === "summary" ? "Summary" : item}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
        {tab === "month" && data && (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <label>
                Month
                <select value={month} onChange={(event) => setMonth(event.target.value)} className="ml-2 rounded-lg bg-white px-2 py-1 ring-1 ring-slate-200">
                  {data.months.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <span>Fee {(data.settings.txnFeePct * 100).toFixed(1)}%</span>
              {aed && <span>AED→{currency} {data.settings.adsFxToReport}</span>}
              <span>Breakeven ROAS {data.settings.breakevenRoas ?? "—"}</span>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={vat} onChange={(event) => setVat(event.target.checked)} />
                VAT (off matches the sheets)
              </label>
            </div>
            <div className="mt-3 overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
              <table className="min-w-[1200px] text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {["Date", "Gross", "Returns", "Discounts", "Shipping", "Net rev", ...(aed ? ["Ads AED"] : []), aed ? "Ads EUR" : "Google Ads", "Other ads", "Total ads", "COGS", "Txn fees", "Fulfilment", "Platform", "Gross profit", "Net profit", ...(aed ? ["Net AED"] : []), "Margin", "ROAS", "POAS"].map((label) => (
                      <th key={label} className="whitespace-nowrap px-2 py-2 font-medium">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((day) => (
                    <tr key={day.date} className="border-t border-slate-100">
                      <td className="px-2 py-1 font-medium">{day.date.slice(8)}</td>
                      <Cell currency={currency} value={day.input.grossSales} yellow onClick={() => void override(day.date, "grossSales", day.input.grossSales)} />
                      <Cell currency={currency} value={day.input.returns} yellow onClick={() => void override(day.date, "returns", day.input.returns)} />
                      <Cell currency={currency} value={day.input.discounts} yellow onClick={() => void override(day.date, "discounts", day.input.discounts)} />
                      <Cell currency={currency} value={day.input.shippingIncome} yellow onClick={() => void override(day.date, "shippingIncome", day.input.shippingIncome)} />
                      <td className="px-2 py-1">{money(day.calc.netRevenue, currency)}</td>
                      {aed && <Cell currency="AED" value={day.input.googleAdsNative} yellow onClick={() => void override(day.date, "googleAdsNative", day.input.googleAdsNative)} />}
                      {aed ? <td className="px-2 py-1">{money(day.calc.googleAds, currency)}</td> : <Cell currency={currency} value={day.input.googleAdsNative} yellow onClick={() => void override(day.date, "googleAdsNative", day.input.googleAdsNative)} />}
                      <Cell currency={currency} value={day.input.otherAds} yellow onClick={() => void override(day.date, "otherAds", day.input.otherAds)} />
                      <td className="px-2 py-1">{money(day.calc.totalAds, currency)}</td>
                      <td className={cn("px-2 py-1", cogsClass(day.cogsState))} title={day.cogsNote || undefined}>
                        <button type="button" className="underline-offset-2 hover:underline" onClick={() => void override(day.date, "cogs", day.input.cogs)}>
                          {money(day.input.cogs, currency)}
                        </button>
                      </td>
                      <td className="px-2 py-1">{money(day.calc.txnFees, currency)}</td>
                      <Cell currency={currency} value={day.input.fulfilment} yellow onClick={() => void override(day.date, "fulfilment", day.input.fulfilment)} />
                      <Cell currency={currency} value={day.input.platformFees} yellow onClick={() => void override(day.date, "platformFees", day.input.platformFees)} />
                      <td className="px-2 py-1">{money(day.calc.grossProfit, currency)}</td>
                      <td className={cn("px-2 py-1", day.calc.netProfit < 0 ? "bg-[#F8CBAD]" : day.calc.netProfit > 0 ? "bg-emerald-50" : "")}>{money(day.calc.netProfit, currency)}</td>
                      {aed && <td className="px-2 py-1">{day.calc.netProfitAed == null ? "—" : money(day.calc.netProfitAed, "AED")}</td>}
                      <td className="px-2 py-1">{pct(day.calc.netMargin)}</td>
                      <td className="px-2 py-1">{ratio(day.calc.roas)}</td>
                      <td className="px-2 py-1">{ratio(day.calc.poas)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 font-semibold">
                    <td className="px-2 py-2">TOTAL</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.grossSales ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.returns ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.discounts ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.shippingIncome ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.totals.netRevenue, currency)}</td>
                    {aed && <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.googleAdsNative ?? 0), 0), "AED")}</td>}
                    <td className="px-2 py-2">{money(data.totals.googleAds, currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.otherAds ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.totals.totalAds, currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.cogs ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.totals.txnFees, currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.fulfilment ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.days.reduce((sum, day) => sum + (day.input.platformFees ?? 0), 0), currency)}</td>
                    <td className="px-2 py-2">{money(data.totals.grossProfit, currency)}</td>
                    <td className="px-2 py-2">{money(data.totals.netProfit, currency)}</td>
                    {aed && <td className="px-2 py-2">{data.totals.netProfitAed == null ? "—" : money(data.totals.netProfitAed, "AED")}</td>}
                    <td className="px-2 py-2">{pct(data.totals.netMargin)}</td>
                    <td className="px-2 py-2">{ratio(data.totals.roas)}</td>
                    <td className="px-2 py-2">{ratio(data.totals.poas)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {vat && <p className="mt-2 text-xs text-slate-500">VAT display is on. The sheet net profit above is unchanged. A VAT line is not in the original sheets.</p>}
          </>
        )}
        {tab === "summary" && summary && <SummaryTable summary={summary} />}
        {tab === "expenses" && (
          <div className="mt-4 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  {["Name", "Category", "Paid by", "Native", "In P&L currency", "Note"].map((label) => (
                    <th key={label} className="px-3 py-2 font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expenses.map((row, index) => (
                  <tr key={String(row.id ?? index)} className="border-t border-slate-100">
                    <td className="px-3 py-2">{String(row.name)}</td>
                    <td className="px-3 py-2">{String(row.category)}</td>
                    <td className="px-3 py-2">{String(row.paidBy ?? "")}</td>
                    <td className="px-3 py-2">{String(row.amountNative)} {String(row.currencyNative)}</td>
                    <td className="px-3 py-2">{String(row.amountReporting)}</td>
                    <td className="px-3 py-2">{String(row.note ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "audit" && (
          <ul className="mt-4 space-y-2 text-sm">
            {audit.length === 0 && <li className="text-slate-500">No manual overrides yet. Sheet import is the starting history.</li>}
            {audit.map((row) => (
              <li key={String(row.id)} className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
                {String(row.at)} · {String(row.actor)} · {String(row.action)} {String(row.field ?? "")} {String(row.date ?? "")}: {String(row.before ?? "—")} → {String(row.after ?? "—")}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Cell({ value, currency, yellow, onClick }: { value: number | null; currency: string; yellow?: boolean; onClick: () => void }) {
  return (
    <td className={cn("px-2 py-1", yellow ? "bg-[#FFF6D6]" : "")}>
      <button type="button" className="hover:underline" onClick={onClick}>{money(value, currency)}</button>
    </td>
  );
}

function SummaryTable({ summary }: { summary: Record<string, unknown> }) {
  const brand = summary.brand as { currency: string; hasAedProfit?: boolean; summary?: string };
  const rows = (summary.rows as Array<Record<string, number | string>>) || [];
  const ytd = summary.ytd as Record<string, number>;
  const year2027 = summary.year2027 as Record<string, number> | null;
  const grand = summary.grand as Record<string, number> | null;
  const currency = brand.currency;
  const line = (label: string, row: Record<string, number>) => (
    <tr key={label} className="border-t border-slate-100 font-semibold">
      <td className="px-3 py-2">{label}</td>
      <td className="px-3 py-2">{money(row.netRevenue, currency)}</td>
      <td className="px-3 py-2">{money(row.totalAds, currency)}</td>
      <td className="px-3 py-2">{money(row.cogs, currency)}</td>
      <td className="px-3 py-2">{money(row.netProfit, currency)}</td>
      <td className="px-3 py-2">{pct(row.netMargin)}</td>
      <td className="px-3 py-2">{ratio(row.roas)}</td>
      <td className="px-3 py-2">{ratio(row.poas)}</td>
    </tr>
  );
  return (
    <div className="mt-4 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            {["Month", "Net revenue", "Total ad spend", "COGS", "Net profit", "Margin", "ROAS", "POAS"].map((label) => (
              <th key={label} className="px-3 py-2 font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row.month)} className="border-t border-slate-100">
              <td className="px-3 py-2">{String(row.month)}</td>
              <td className="px-3 py-2">{money(Number(row.netRevenue), currency)}</td>
              <td className="px-3 py-2">{money(Number(row.totalAds), currency)}</td>
              <td className="px-3 py-2">{money(Number(row.cogs), currency)}</td>
              <td className="px-3 py-2">{money(Number(row.netProfit), currency)}</td>
              <td className="px-3 py-2">{pct(Number(row.netMargin))}</td>
              <td className="px-3 py-2">{ratio(Number(row.roas))}</td>
              <td className="px-3 py-2">{ratio(Number(row.poas))}</td>
            </tr>
          ))}
          {line(brand.summary === "rolling13" ? "Year to date" : "YEAR TOTAL", ytd)}
          {year2027 && line("2027 TOTAL", year2027)}
          {grand && line("GRAND TOTAL", grand)}
        </tbody>
      </table>
    </div>
  );
}
