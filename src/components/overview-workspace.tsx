"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import type { OverviewPreset } from "@/lib/overview/range";
import type { OverviewMetrics, OverviewReport, OverviewSnapshot } from "@/lib/overview/service";
import type { StoreDTO } from "@/lib/types";
import { api, cn } from "./ui";

const RANGES: Array<{ id: OverviewPreset; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "last30", label: "Last 30 days" },
  { id: "mtd", label: "Month to date" },
  { id: "last_month", label: "Last month" },
  { id: "ytd", label: "Year to date" },
  { id: "custom", label: "Custom" },
];

const money = (value: number | null, currency: string) => (value == null ? "—" : formatMoney(value.toFixed(2), currency));
const count = (value: number | null) => (value == null ? "—" : new Intl.NumberFormat("en-GB").format(Math.round(value)));

function delta(current: number | null, previous: number | null): string | null {
  if (current == null || previous == null) return null;
  if (previous === 0) return current === 0 ? "0%" : "new";
  const change = ((current - previous) / Math.abs(previous)) * 100;
  const sign = change > 0 ? "+" : "";
  return `${sign}${change.toFixed(1)}%`;
}

function Chart({ report, currency }: { report: OverviewReport; currency: string }) {
  const points = report.series.filter((point) => point.date);
  if (points.length < 2) return <p className="text-sm text-slate-500">Not enough days in this range for a chart.</p>;
  const width = 640;
  const height = 160;
  const max = Math.max(...points.map((point) => point.net), 1);
  const step = width / (points.length - 1);
  const line = points.map((point, index) => `${index * step},${height - (point.net / max) * (height - 16) - 8}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" role="img" aria-label="Net sales by day">
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={line} className="text-slate-900" />
      <text x="0" y="12" className="fill-slate-400 text-[11px]">
        {money(max, currency)}
      </text>
    </svg>
  );
}

function Metric({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: string | null;
}) {
  return (
    <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold text-slate-950">{value}</p>
      {change && <p className={cn("text-xs", change.startsWith("-") ? "text-rose-600" : "text-emerald-700")}>{change} vs previous</p>}
    </div>
  );
}

function metricCards(report: OverviewReport, previous: OverviewMetrics | null, currency: string) {
  const current = report.metrics;
  const cards: Array<{ label: string; value: string; change: string | null }> = [
    { label: "Gross sales", value: money(current.gross, currency), change: delta(current.gross, previous?.gross ?? null) },
    { label: "Discounts", value: money(current.discounts, currency), change: delta(current.discounts, previous?.discounts ?? null) },
    { label: "Returns", value: money(current.returns, currency), change: delta(current.returns, previous?.returns ?? null) },
    { label: "Net sales", value: money(current.net, currency), change: delta(current.net, previous?.net ?? null) },
    { label: "Orders", value: count(current.orders), change: delta(current.orders, previous?.orders ?? null) },
    { label: "AOV", value: money(current.aov, currency), change: delta(current.aov, previous?.aov ?? null) },
    { label: "Items", value: count(current.items), change: delta(current.items, previous?.items ?? null) },
    { label: "Cancelled", value: count(current.cancelled), change: delta(current.cancelled, previous?.cancelled ?? null) },
    { label: "Unfulfilled", value: count(current.unfulfilled), change: delta(current.unfulfilled, previous?.unfulfilled ?? null) },
  ];
  if (report.sessionsAvailable) {
    cards.push(
      { label: "Sessions", value: count(current.sessions), change: delta(current.sessions, previous?.sessions ?? null) },
      {
        label: "Conversion",
        value: current.conversionRate == null ? "—" : `${(current.conversionRate * 100).toFixed(2)}%`,
        change: delta(current.conversionRate, previous?.conversionRate ?? null),
      },
    );
  }
  return cards;
}

export function OverviewWorkspace({ store, stores }: { store: StoreDTO; stores: StoreDTO[] }) {
  const [preset, setPreset] = useState<OverviewPreset>("today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [compare, setCompare] = useState(false);
  const [allStores, setAllStores] = useState(false);
  const [rows, setRows] = useState<OverviewSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const targetIds = (allStores ? stores : [store]).map((item) => item.id).join(",");
  useEffect(() => {
    const ids = targetIds.split(",").filter(Boolean);
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ preset, compare: compare ? "1" : "0" });
    if (preset === "custom") {
      if (!from || !to) {
        setLoading(false);
        return;
      }
      params.set("from", from);
      params.set("to", to);
    }
    Promise.all(
      ids.map(async (id) => {
        try {
          return await api<{ snapshot: OverviewSnapshot }>(`/api/overview?storeId=${encodeURIComponent(id)}&${params}`, {
            signal: controller.signal,
          });
        } catch (reason) {
          if (ids.length > 1) return null;
          throw reason;
        }
      }),
    )
      .then((results) => {
        const loaded = results.flatMap((result) => (result ? [result.snapshot] : []));
        if (!loaded.length) throw new Error("Shopify is not connected for these stores.");
        setRows(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setRows([]);
        setError(reason instanceof Error ? reason.message : "Could not load the overview.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [compare, from, preset, targetIds, to]);

  const primary = rows[0];
  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-950">Store overview</h2>
            <p className="text-sm text-slate-500">
              {primary ? `${primary.storeName} · ${primary.timeZone} · ${primary.currency}` : "Shopify sales for the selected range"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAllStores(false)}
              className={cn("rounded-full px-3 py-1 text-xs", !allStores ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600")}
            >
              This store
            </button>
            <button
              type="button"
              onClick={() => setAllStores(true)}
              className={cn("rounded-full px-3 py-1 text-xs", allStores ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600")}
            >
              All stores
            </button>
            <label className="ml-2 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} />
              Compare previous period
            </label>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {RANGES.map((range) => (
            <button
              key={range.id}
              type="button"
              onClick={() => setPreset(range.id)}
              className={cn("rounded-full px-3 py-1 text-xs", preset === range.id ? "bg-slate-950 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}
            >
              {range.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex flex-wrap gap-2 text-sm">
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="rounded-lg border border-slate-200 px-2 py-1" />
            <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="rounded-lg border border-slate-200 px-2 py-1" />
          </div>
        )}
        {loading && <p className="text-sm text-slate-500">Loading Shopify…</p>}
        {error && <p className="text-sm text-rose-700">{error}</p>}
        {!loading && !error && rows.map((snapshot) => (
          <section key={snapshot.storeId} className="space-y-4">
            {allStores && (
              <h3 className="text-sm font-semibold text-slate-900">
                {snapshot.storeName} <span className="font-normal text-slate-500">{snapshot.currency} · {snapshot.timeZone}</span>
              </h3>
            )}
            <p className="text-xs text-slate-500">
              {snapshot.report.window.label}: {snapshot.report.window.from} to {snapshot.report.window.to}
              {snapshot.compare ? ` · compared with ${snapshot.compare.window.from} to ${snapshot.compare.window.to}` : ""}
              {snapshot.report.source === "shopifyql" ? " · Shopify analytics" : " · summed from orders"}
              {snapshot.report.note ? ` · ${snapshot.report.note}` : ""}
            </p>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
              {metricCards(snapshot.report, snapshot.compare?.metrics ?? null, snapshot.currency).map((card) => (
                <Metric key={card.label} {...card} />
              ))}
            </div>
            {!allStores && (
              <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <p className="mb-2 text-sm font-medium text-slate-800">Net sales</p>
                <Chart report={snapshot.report} currency={snapshot.currency} />
              </div>
            )}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <p className="mb-2 text-sm font-medium text-slate-800">Top products</p>
                <ul className="space-y-2 text-sm">
                  {snapshot.report.products.length === 0 && <li className="text-slate-500">No product sales in this range.</li>}
                  {snapshot.report.products.map((product) => (
                    <li key={product.title} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-slate-800">{product.title}</span>
                      <span className="shrink-0 text-slate-500">
                        {count(product.items)} · {money(product.net, snapshot.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <p className="mb-2 text-sm font-medium text-slate-800">Recent orders</p>
                <ul className="space-y-2 text-sm">
                  {snapshot.report.orders.length === 0 && <li className="text-slate-500">No orders in this range.</li>}
                  {snapshot.report.orders.map((order) => (
                    <li key={order.id} className="flex items-baseline justify-between gap-3">
                      <a href={order.adminUrl} target="_blank" rel="noreferrer" className="font-medium text-indigo-700 hover:underline">
                        {order.name}
                      </a>
                      <span className="shrink-0 text-slate-500">
                        {formatMoney(order.total, order.currency || snapshot.currency)} · {order.cancelled ? "cancelled" : order.fulfillmentStatus}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
