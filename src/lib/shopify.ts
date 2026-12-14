import { safeHttpUrl } from "./format";
import { readProviderSecret, writeProviderSecret } from "./repository";
import { requestJson } from "./remote";
import type { FinancialStatus, FulfillmentStatus, OrderSnapshot, ShopifySecret } from "./types";

const TOKEN_SKEW_MS = 5 * 60 * 1000;

type TokenCacheEntry = {
  token: string;
  expiresAt: number;
  scope: string;
  mintedAt: number;
};

const memoryTokens = new Map<string, TokenCacheEntry>();
const tokenExchange = new Map<string, Promise<{ ok: true; token: string; scope: string | null } | { ok: false; message: string }>>();

export function shopifyCredentialsReady(secret: { domain?: string; accessToken?: string; clientId?: string; clientSecret?: string } | null): boolean {
  if (!secret?.domain) return false;
  if (secret.accessToken?.trim()) return true;
  return Boolean(secret.clientId?.trim() && secret.clientSecret?.trim());
}

function staticToken(secret: ShopifySecret): string | null {
  const token = secret.accessToken?.trim() ?? "";
  return token || null;
}

function parseCache(raw: string | undefined): TokenCacheEntry | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TokenCacheEntry>;
    if (!parsed.token || typeof parsed.expiresAt !== "number") return null;
    return {
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      scope: parsed.scope ?? "",
      mintedAt: typeof parsed.mintedAt === "number" ? parsed.mintedAt : parsed.expiresAt - 86399 * 1000,
    };
  } catch {
    return null;
  }
}

function cacheIsFresh(entry: TokenCacheEntry): boolean {
  return entry.expiresAt - Date.now() > TOKEN_SKEW_MS;
}

export function countScopes(scope: string | null | undefined): number {
  if (!scope) return 0;
  return scope.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean).length;
}

async function exchangeClientCredentials(secret: ShopifySecret): Promise<{ ok: true; entry: TokenCacheEntry } | { ok: false; message: string }> {
  const clientId = secret.clientId?.trim() ?? "";
  const clientSecret = secret.clientSecret?.trim() ?? "";
  if (!clientId || !clientSecret) {
    return { ok: false, message: "Shopify client credentials are missing." };
  }
  try {
    const result = await requestJson(
      `https://${secret.domain}/admin/oauth/access_token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_secret: clientSecret,
        }),
      },
      [clientId, clientSecret],
    );
    const body = result.json && typeof result.json === "object" ? (result.json as { access_token?: string; scope?: string; expires_in?: number }) : {};
    if (!result.ok || !body.access_token) {
      return { ok: false, message: `Shopify token request failed (${result.status}). ${result.errorText}` };
    }
    const expiresIn = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 86399;
    return {
      ok: true,
      entry: {
        token: body.access_token,
        expiresAt: Date.now() + expiresIn * 1000,
        scope: body.scope ?? "",
        mintedAt: Date.now(),
      },
    };
  } catch {
    return { ok: false, message: "Could not reach Shopify to exchange client credentials." };
  }
}

async function persistTokenCache(storeId: string, secret: ShopifySecret, entry: TokenCacheEntry) {
  try {
    const existing = await readProviderSecret(storeId, "shopify");
    if (!existing) return;
    await writeProviderSecret(storeId, "shopify", {
      ...existing,
      tokenCache: JSON.stringify(entry),
    });
  } catch {
    // The in-memory cache still serves this process.
  }
}

async function readFreshToken(storeId: string, secret: ShopifySecret): Promise<{ ok: true; token: string; scope: string | null } | null> {
  const memory = memoryTokens.get(storeId);
  if (memory && cacheIsFresh(memory)) return { ok: true, token: memory.token, scope: memory.scope };
  const stored = parseCache(secret.tokenCache);
  if (stored && cacheIsFresh(stored)) {
    memoryTokens.set(storeId, stored);
    return { ok: true, token: stored.token, scope: stored.scope };
  }
  const saved = await readProviderSecret(storeId, "shopify");
  const fromDb = parseCache(saved?.tokenCache);
  if (fromDb && cacheIsFresh(fromDb)) {
    memoryTokens.set(storeId, fromDb);
    return { ok: true, token: fromDb.token, scope: fromDb.scope };
  }
  return null;
}

export async function getShopifyToken(
  storeId: string,
  secret: ShopifySecret,
  options?: { force?: boolean },
): Promise<{ ok: true; token: string; scope: string | null } | { ok: false; message: string }> {
  const legacy = staticToken(secret);
  if (legacy) return { ok: true, token: legacy, scope: null };

  if (!options?.force) {
    const cached = await readFreshToken(storeId, secret);
    if (cached) return cached;
  } else {
    const recent = memoryTokens.get(storeId);
    if (recent && cacheIsFresh(recent) && Date.now() - recent.mintedAt < 10 * 60 * 1000) {
      return { ok: true, token: recent.token, scope: recent.scope };
    }
    memoryTokens.delete(storeId);
  }

  const pending = tokenExchange.get(storeId);
  if (pending) return pending;
  const job = (async () => {
    const again = await readFreshToken(storeId, secret);
    if (again && !options?.force) return again;
    const exchanged = await exchangeClientCredentials(secret);
    if (!exchanged.ok) return exchanged;
    memoryTokens.set(storeId, exchanged.entry);
    await persistTokenCache(storeId, secret, exchanged.entry);
    return { ok: true as const, token: exchanged.entry.token, scope: exchanged.entry.scope || null };
  })();
  tokenExchange.set(storeId, job);
  try {
    return await job;
  } finally {
    tokenExchange.delete(storeId);
  }
}

export function shopifyVersion(): string {
  return process.env.SHOPIFY_API_VERSION?.trim() || "2026-10";
}

export function normalizeShopDomain(value: string): string {
  const domain = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) {
    throw new Error("Shopify domain must look like your-store.myshopify.com.");
  }
  return domain;
}

type ShopifyOrder = {
  name?: string;
  email?: string;
  created_at?: string;
  current_total_price?: string;
  total_price?: string;
  currency?: string;
  financial_status?: string;
  fulfillment_status?: string | null;
  payment_gateway_names?: string[];
  customer?: { first_name?: string | null; last_name?: string | null; email?: string | null };
  line_items?: Array<{ title?: string; variant_title?: string; quantity?: number; price?: string }>;
  fulfillments?: Array<{
    tracking_company?: string | null;
    tracking_number?: string | null;
    tracking_url?: string | null;
    shipment_status?: string | null;
  }>;
};

function mapFinancial(value: string | undefined): FinancialStatus {
  if (value === "partially_refunded") return "PARTIALLY_REFUNDED";
  if (value === "refunded" || value === "voided") return "REFUNDED";
  return "PAID";
}

function mapFulfillment(order: ShopifyOrder): FulfillmentStatus {
  const shipment = order.fulfillments?.[0]?.shipment_status;
  if (shipment === "delivered") return "DELIVERED";
  if (shipment === "in_transit" || shipment === "out_for_delivery" || shipment === "attempted_delivery") {
    return "IN_TRANSIT";
  }
  if (order.fulfillment_status === "fulfilled" || order.fulfillment_status === "partial") return "IN_TRANSIT";
  return "UNFULFILLED";
}

export function mapGateway(names: string[] | undefined): string {
  const gateway = names?.[0] || "";
  const text = gateway.toLowerCase();
  if (text.includes("paypal")) return "PayPal";
  if (text.includes("klarna")) return "Klarna";
  if (text.includes("shopify")) return "Shopify Payments";
  return gateway || "Unknown";
}

export function publicTrackingUrl(storeId: string, trackingNumber?: string | null, rawUrl?: string | null): string | null {
  const number = trackingNumber?.trim() || "";
  if ((storeId === "store_drenn" || storeId === "drenn") && number) {
    return `https://thedrenn.co.uk/apps/17TRACK?nums=${encodeURIComponent(number)}`;
  }
  if (rawUrl && /cjpacket|cjdropshipping|cj\.com/i.test(rawUrl)) return null;
  return safeHttpUrl(rawUrl);
}

export function toOrderSnapshot(order: ShopifyOrder, fallbackNumber: string, storeId = ""): OrderSnapshot {
  const fulfillment = order.fulfillments?.[0];
  const fulfillmentStatus = mapFulfillment(order);
  const paymentGateway = mapGateway(order.payment_gateway_names);
  const riskNotes: string[] = [];
  if (fulfillmentStatus === "IN_TRANSIT") {
    riskNotes.push("In transit — do not treat this as a return until the carrier confirms delivery.");
  }
  if (paymentGateway === "PayPal") {
    riskNotes.push("PayPal can still open a dispute. A clear reply lowers that risk.");
  }
  if (paymentGateway === "Klarna") {
    riskNotes.push("Klarna buyers can raise a dispute in the Klarna app. Say what happens next.");
  }
  if (order.financial_status === "partially_refunded") {
    riskNotes.push("A partial refund is already on this order. Do not promise another amount.");
  }
  return {
    orderNumber: (order.name || fallbackNumber).replace(/^#/, ""),
    orderedAt: order.created_at || new Date().toISOString(),
    total: order.current_total_price || order.total_price || "0.00",
    currency: order.currency || "GBP",
    paymentGateway,
    financialStatus: mapFinancial(order.financial_status),
    fulfillmentStatus,
    carrier: fulfillment?.tracking_company || null,
    trackingNumber: fulfillment?.tracking_number || null,
    trackingUrl: publicTrackingUrl(storeId, fulfillment?.tracking_number, fulfillment?.tracking_url),
    lineItems: (order.line_items || []).map((item) => ({
      title: item.title || "Item",
      variant: item.variant_title || "Default",
      quantity: item.quantity || 1,
      price: item.price || "0.00",
    })),
    riskNotes,
  };
}

async function shopifyRequest(domain: string, token: string, path: string) {
  return requestJson(
    `https://${domain}/admin/api/${shopifyVersion()}/${path}`,
    { headers: { "X-Shopify-Access-Token": token, Accept: "application/json" } },
    [token],
  );
}

export async function shopifyAdminGet(storeId: string, secret: ShopifySecret, path: string) {
  return shopifyGet(storeId, secret, path);
}

export async function shopifyGraphql(
  storeId: string,
  secret: ShopifySecret,
  query: string,
  variables?: Record<string, unknown>,
) {
  const issued = await getShopifyToken(storeId, secret);
  if (!issued.ok) return { ok: false as const, status: 401, json: null, errorText: issued.message };
  const send = (token: string) =>
    requestJson(
      `https://${secret.domain}/admin/api/${shopifyVersion()}/graphql.json`,
      {
        method: "POST",
        headers: {
          "X-Shopify-Access-Token": token,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
      },
      [token, secret.clientSecret, secret.accessToken],
    );
  let result = await send(issued.token);
  const canRefresh = !staticToken(secret) && Boolean(secret.clientId && secret.clientSecret);
  if (result.status === 401 && canRefresh) {
    const refreshed = await getShopifyToken(storeId, secret, { force: true });
    if (refreshed.ok) result = await send(refreshed.token);
  }
  return result;
}

async function shopifyGet(storeId: string, secret: ShopifySecret, path: string) {
  const issued = await getShopifyToken(storeId, secret);
  if (!issued.ok) return { ok: false, status: 401, json: null, errorText: issued.message };
  let result = await shopifyRequest(secret.domain, issued.token, path);
  const canRefresh = !staticToken(secret) && Boolean(secret.clientId && secret.clientSecret);
  if (result.status === 401 && canRefresh) {
    const refreshed = await getShopifyToken(storeId, secret, { force: true });
    if (refreshed.ok) result = await shopifyRequest(secret.domain, refreshed.token, path);
  }
  return result;
}

function shopName(json: unknown, fallback: string): string {
  if (json && typeof json === "object" && "shop" in json) {
    return String((json as { shop?: { name?: string } }).shop?.name ?? fallback);
  }
  return fallback;
}

export async function testShopify(storeId: string, secret: ShopifySecret): Promise<{ ok: boolean; message: string }> {
  try {
    const issued = await getShopifyToken(storeId, secret);
    if (!issued.ok) return issued;
    const result = await shopifyGet(storeId, secret, "shop.json");
    if (!result.ok) {
      return {
        ok: false,
        message: `Shopify returned ${result.status}. If this mentions the API version, set SHOPIFY_API_VERSION. ${result.errorText}`,
      };
    }
    const name = shopName(result.json, secret.domain);
    if (issued.scope == null) return { ok: true, message: `Connected to ${name}.` };
    const scopes = countScopes(issued.scope);
    return { ok: true, message: `Connected to ${name}. Token granted ${scopes} scope${scopes === 1 ? "" : "s"}.` };
  } catch {
    return { ok: false, message: "Could not reach Shopify." };
  }
}

function ordersFrom(json: unknown): ShopifyOrder[] {
  if (!json || typeof json !== "object" || !("orders" in json)) return [];
  return (json as { orders?: ShopifyOrder[] }).orders ?? [];
}

function customerNameFrom(order: ShopifyOrder): string {
  const customer = order.customer;
  const name = [customer?.first_name, customer?.last_name].filter(Boolean).join(" ").trim();
  return name;
}

export async function lookupShopifyOrder(
  storeId: string,
  secret: ShopifySecret,
  query: { orderNumber?: string; email?: string },
): Promise<{ ok: true; order: OrderSnapshot; customerName: string } | { ok: false; message: string }> {
  const rawNumber = query.orderNumber?.replace(/^#/, "").trim() ?? "";
  const number = rawNumber && rawNumber !== "—" && rawNumber !== "-" && /\d/.test(rawNumber) ? rawNumber : "";
  const email = query.email?.trim() ?? "";
  try {
    let match: ShopifyOrder | undefined;
    if (number) {
      const byName = await shopifyGet(storeId, secret, `orders.json?status=any&limit=5&name=${encodeURIComponent(number)}`);
      if (!byName.ok) return { ok: false, message: `Shopify returned ${byName.status}. ${byName.errorText}` };
      const orders = ordersFrom(byName.json);
      match = orders.find((order) => (order.name || "").replace(/^#/, "").toLowerCase() === number.toLowerCase());
    }
    if (!match && email) {
      const byEmail = await shopifyGet(storeId, secret, `orders.json?status=any&limit=5&email=${encodeURIComponent(email)}`);
      if (!byEmail.ok) return { ok: false, message: `Shopify returned ${byEmail.status}. ${byEmail.errorText}` };
      match = ordersFrom(byEmail.json)[0];
    }
    if (!match) return { ok: false, message: "Shopify did not return a matching order." };
    return { ok: true, order: toOrderSnapshot(match, number || match.name || "Order", storeId), customerName: customerNameFrom(match) };
  } catch {
    return { ok: false, message: "Could not reach Shopify." };
  }
}
