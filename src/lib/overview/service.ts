import { readProviderSecret } from "../repository";
import { shopifyAdminGet, shopifyCredentialsReady, shopifyGraphql } from "../shopify";
import type { ShopifySecret } from "../types";
import { overviewWindow, previousWindow, type DateWindow, type OverviewPreset, zonedBoundaryUtc } from "./range";

const CACHE_TTL_MS = 3 * 60 * 1000;

export type OverviewMetrics = {
  gross: number | null;
  discounts: number | null;
  returns: number | null;
  net: number | null;
  orders: number | null;
  aov: number | null;
  items: number | null;
  refundOrders: number | null;
  cancelled: number | null;
  unfulfilled: number | null;
  sessions: number | null;
  conversionRate: number | null;
};

export type OverviewPoint = { date: string; net: number; orders: number };
export type OverviewProduct = { title: string; net: number; items: number; orders: number };
export type OverviewOrder = {
  id: string;
  name: string;
  createdAt: string;
  total: string;
  currency: string;
  financialStatus: string;
  fulfillmentStatus: string;
  cancelled: boolean;
  adminUrl: string;
};

export type OverviewReport = {
  window: DateWindow;
  metrics: OverviewMetrics;
  series: OverviewPoint[];
  products: OverviewProduct[];
  orders: OverviewOrder[];
  source: "shopifyql" | "orders";
  sessionsAvailable: boolean;
  note: string | null;
};

export type OverviewSnapshot = {
  storeId: string;
  storeName: string;
  currency: string;
  timeZone: string;
  shopDomain: string;
  preset: OverviewPreset;
  compare: OverviewReport | null;
  report: OverviewReport;
  cachedAt: string;
};

type ShopInfo = { name: string; currency: string; timeZone: string; domain: string };

const cache = new Map<string, { at: number; value: OverviewSnapshot }>();

function emptyMetrics(): OverviewMetrics {
  return {
    gross: null,
    discounts: null,
    returns: null,
    net: null,
    orders: null,
    aov: null,
    items: null,
    refundOrders: null,
    cancelled: null,
    unfulfilled: null,
    sessions: null,
    conversionRate: null,
  };
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function secretOf(raw: Record<string, string> | null): ShopifySecret | null {
  if (!raw || !shopifyCredentialsReady(raw)) return null;
  return {
    domain: raw.domain,
    accessToken: raw.accessToken,
    clientId: raw.clientId,
    clientSecret: raw.clientSecret,
    tokenCache: raw.tokenCache,
  };
}

type QlTable = { columns: Array<{ name: string }>; rows: Array<Record<string, unknown>> };

async function shopifyql(storeId: string, secret: ShopifySecret, shopifyqlText: string): Promise<{ ok: true; table: QlTable } | { ok: false; message: string }> {
  const escaped = shopifyqlText.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const result = await shopifyGraphql(
    storeId,
    secret,
    `{ shopifyqlQuery(query: "${escaped}") { tableData { columns { name } rows } parseErrors } }`,
  );
  if (!result.ok) return { ok: false, message: result.errorText || `ShopifyQL failed (${result.status}).` };
  const body = result.json as {
    errors?: Array<{ message?: string }>;
    data?: { shopifyqlQuery?: { tableData?: QlTable | null; parseErrors?: string[] } };
  };
  const graphqlError = body.errors?.map((error) => error.message).filter(Boolean).join(" ");
  if (graphqlError) return { ok: false, message: graphqlError };
  const parsed = body.data?.shopifyqlQuery?.parseErrors?.filter(Boolean) ?? [];
  if (parsed.length) return { ok: false, message: parsed.join(" ") };
  const table = body.data?.shopifyqlQuery?.tableData;
  if (!table) return { ok: false, message: "ShopifyQL returned no table." };
  return { ok: true, table };
}

function cell(row: Record<string, unknown> | undefined, name: string): number | null {
  return num(row?.[name]);
}

function since(window: DateWindow): string {
  return `SINCE ${window.from} UNTIL ${window.to}`;
}

async function salesReport(storeId: string, secret: ShopifySecret, window: DateWindow, timeZone: string): Promise<OverviewReport> {
  const period = since(window);
  const full = await shopifyql(
    storeId,
    secret,
    `FROM sales SHOW gross_sales, discounts, returns, net_sales, orders, average_order_value, quantity_ordered, net_items_sold ${period}`,
  );
  const summary = full.ok
    ? full
    : await shopifyql(storeId, secret, `FROM sales SHOW gross_sales, discounts, returns, net_sales, orders, average_order_value ${period}`);
  if (!summary.ok) {
    return restReport(storeId, secret, window, timeZone, summary.message);
  }
  const row = summary.table.rows[0];
  const metrics = emptyMetrics();
  metrics.gross = cell(row, "gross_sales");
  metrics.discounts = cell(row, "discounts");
  metrics.returns = cell(row, "returns");
  metrics.net = cell(row, "net_sales");
  metrics.orders = cell(row, "orders");
  metrics.aov = cell(row, "average_order_value");
  metrics.items = cell(row, "quantity_ordered") ?? cell(row, "net_items_sold");

  const [cancelled, unfulfilled, seriesQuery, productsQuery, sessionsQuery, recent] = await Promise.all([
    shopifyql(storeId, secret, `FROM sales SHOW orders WHERE is_canceled_order = true ${period}`),
    shopifyql(storeId, secret, `FROM sales SHOW orders WHERE order_fulfillment_status = 'Unfulfilled' ${period}`),
    shopifyql(storeId, secret, `FROM sales SHOW net_sales, orders TIMESERIES day ${period} ORDER BY day`),
    shopifyql(
      storeId,
      secret,
      `FROM sales SHOW net_sales, quantity_ordered, orders GROUP BY product_title ${period} ORDER BY net_sales DESC LIMIT 8`,
    ),
    shopifyql(storeId, secret, `FROM sessions SHOW sessions, conversion_rate ${period}`),
    recentOrders(storeId, secret, window, timeZone),
  ]);

  if (cancelled.ok) metrics.cancelled = cell(cancelled.table.rows[0], "orders");
  if (unfulfilled.ok) metrics.unfulfilled = cell(unfulfilled.table.rows[0], "orders");
  let sessionsAvailable = false;
  if (sessionsQuery.ok) {
    sessionsAvailable = true;
    metrics.sessions = cell(sessionsQuery.table.rows[0], "sessions");
    metrics.conversionRate = cell(sessionsQuery.table.rows[0], "conversion_rate");
  }
  const series: OverviewPoint[] = seriesQuery.ok
    ? seriesQuery.table.rows.map((item) => ({
        date: String(item.day ?? item.date ?? "").slice(0, 10),
        net: cell(item, "net_sales") ?? 0,
        orders: cell(item, "orders") ?? 0,
      }))
    : [];
  const products: OverviewProduct[] = productsQuery.ok
    ? productsQuery.table.rows.map((item) => ({
        title: String(item.product_title ?? "Product"),
        net: cell(item, "net_sales") ?? 0,
        items: cell(item, "quantity_ordered") ?? 0,
        orders: cell(item, "orders") ?? 0,
      }))
    : [];
  return {
    window,
    metrics,
    series,
    products,
    orders: recent.rows,
    source: "shopifyql",
    sessionsAvailable,
    note: recent.note,
  };
}

async function restReport(storeId: string, secret: ShopifySecret, window: DateWindow, timeZone: string, reason: string): Promise<OverviewReport> {
  const orders = await listOrders(storeId, secret, window, timeZone);
  const metrics = emptyMetrics();
  let gross = 0;
  let discounts = 0;
  let returns = 0;
  let items = 0;
  let cancelled = 0;
  let unfulfilled = 0;
  let refundOrders = 0;
  const byDay = new Map<string, { net: number; orders: number }>();
  const byProduct = new Map<string, OverviewProduct>();
  for (const order of orders.rows) {
    const price = num(order.current_total_price) ?? num(order.total_price) ?? 0;
    const discount = num(order.total_discounts) ?? 0;
    const refund = (order.refunds ?? []).reduce((sum, refundRow) => {
      const transactions = refundRow.transactions ?? [];
      return sum + transactions.reduce((inner, txn) => inner + (num(txn.amount) ?? 0), 0);
    }, 0);
    gross += price + discount;
    discounts += discount;
    returns += refund;
    if (refund > 0) refundOrders += 1;
    if (order.cancelled_at) cancelled += 1;
    if (!order.fulfillment_status) unfulfilled += 1;
    for (const line of order.line_items ?? []) {
      const qty = line.quantity ?? 0;
      items += qty;
      const title = line.title || "Product";
      const current = byProduct.get(title) ?? { title, net: 0, items: 0, orders: 0 };
      current.items += qty;
      current.orders += 1;
      current.net += num(line.price) ?? 0;
      byProduct.set(title, current);
    }
    const day = String(order.created_at ?? "").slice(0, 10);
    const bucket = byDay.get(day) ?? { net: 0, orders: 0 };
    bucket.net += price;
    bucket.orders += 1;
    byDay.set(day, bucket);
  }
  const count = orders.rows.length;
  metrics.gross = gross;
  metrics.discounts = discounts;
  metrics.returns = returns;
  metrics.net = gross - discounts - returns;
  metrics.orders = count;
  metrics.aov = count ? (metrics.net ?? 0) / count : 0;
  metrics.items = items;
  metrics.refundOrders = refundOrders;
  metrics.cancelled = cancelled;
  metrics.unfulfilled = unfulfilled;
  return {
    window,
    metrics,
    series: [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, ...value })),
    products: [...byProduct.values()].sort((a, b) => b.net - a.net).slice(0, 8),
    orders: orders.rows.slice(0, 12).map((order) => mapOrder(secret.domain, order)),
    source: "orders",
    sessionsAvailable: false,
    note: orders.truncated
      ? `${reason} Showing the first ${orders.rows.length} orders in this range.`
      : `${reason} Totals are summed from orders in this range.`,
  };
}

type RestOrder = {
  id?: number | string;
  name?: string;
  created_at?: string;
  current_total_price?: string;
  total_price?: string;
  total_discounts?: string;
  currency?: string;
  financial_status?: string;
  fulfillment_status?: string | null;
  cancelled_at?: string | null;
  line_items?: Array<{ title?: string; quantity?: number; price?: string }>;
  refunds?: Array<{ transactions?: Array<{ amount?: string }> }>;
};

async function listOrders(
  storeId: string,
  secret: ShopifySecret,
  window: DateWindow,
  timeZone: string,
): Promise<{ rows: RestOrder[]; truncated: boolean; note: string | null }> {
  const min = zonedBoundaryUtc(window.from, timeZone, false);
  const max = zonedBoundaryUtc(window.to, timeZone, true);
  const path = `orders.json?status=any&limit=250&order=created_at+desc&created_at_min=${encodeURIComponent(min)}&created_at_max=${encodeURIComponent(max)}`;
  const result = await shopifyAdminGet(storeId, secret, path);
  if (!result.ok) return { rows: [], truncated: true, note: result.errorText || "Orders could not be loaded." };
  const rows = (result.json as { orders?: RestOrder[] } | null)?.orders ?? [];
  const truncated = rows.length >= 250;
  return { rows, truncated, note: truncated ? "Order list is the latest 250 in this range." : null };
}

async function recentOrders(
  storeId: string,
  secret: ShopifySecret,
  window: DateWindow,
  timeZone: string,
): Promise<{ rows: OverviewOrder[]; note: string | null }> {
  const listed = await listOrders(storeId, secret, window, timeZone);
  return { rows: listed.rows.slice(0, 12).map((order) => mapOrder(secret.domain, order)), note: listed.note };
}

function mapOrder(domain: string, order: RestOrder): OverviewOrder {
  const handle = domain.replace(/\.myshopify\.com$/, "");
  const id = String(order.id ?? "");
  return {
    id,
    name: order.name || id,
    createdAt: order.created_at || "",
    total: order.current_total_price || order.total_price || "0",
    currency: order.currency || "",
    financialStatus: order.financial_status || "",
    fulfillmentStatus: order.fulfillment_status || "unfulfilled",
    cancelled: Boolean(order.cancelled_at),
    adminUrl: `https://admin.shopify.com/store/${handle}/orders/${id}`,
  };
}

async function shopInfo(storeId: string, secret: ShopifySecret): Promise<ShopInfo> {
  const result = await shopifyAdminGet(storeId, secret, "shop.json");
  const shop = (result.json as { shop?: { name?: string; currency?: string; iana_timezone?: string; timezone?: string } } | null)?.shop;
  return {
    name: shop?.name || secret.domain,
    currency: shop?.currency || "USD",
    timeZone: shop?.iana_timezone || "UTC",
    domain: secret.domain,
  };
}

export async function loadOverview(input: {
  storeId: string;
  preset: OverviewPreset;
  from?: string;
  to?: string;
  compare: boolean;
  now?: Date;
}): Promise<OverviewSnapshot> {
  const key = `${input.storeId}|${input.preset}|${input.from ?? ""}|${input.to ?? ""}|${input.compare ? "1" : "0"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
  const raw = await readProviderSecret(input.storeId, "shopify");
  const secret = secretOf(raw);
  if (!secret) throw new Error("Shopify is not connected for this store.");
  const shop = await shopInfo(input.storeId, secret);
  const window = overviewWindow(input.preset, input.now ?? new Date(), shop.timeZone, { from: input.from, to: input.to });
  const report = await salesReport(input.storeId, secret, window, shop.timeZone);
  const compare = input.compare ? await salesReport(input.storeId, secret, previousWindow(window), shop.timeZone) : null;
  const value: OverviewSnapshot = {
    storeId: input.storeId,
    storeName: shop.name,
    currency: shop.currency,
    timeZone: shop.timeZone,
    shopDomain: shop.domain,
    preset: input.preset,
    report,
    compare,
    cachedAt: new Date().toISOString(),
  };
  cache.set(key, { at: Date.now(), value });
  return value;
}
