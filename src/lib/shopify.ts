import { safeHttpUrl } from "./format";
import { requestJson } from "./remote";
import type { FinancialStatus, FulfillmentStatus, OrderSnapshot } from "./types";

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

export function toOrderSnapshot(order: ShopifyOrder, fallbackNumber: string): OrderSnapshot {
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
    trackingUrl: safeHttpUrl(fulfillment?.tracking_url),
    lineItems: (order.line_items || []).map((item) => ({
      title: item.title || "Item",
      variant: item.variant_title || "Default",
      quantity: item.quantity || 1,
      price: item.price || "0.00",
    })),
    riskNotes,
  };
}

async function shopifyGet(domain: string, token: string, path: string) {
  return requestJson(
    `https://${domain}/admin/api/${shopifyVersion()}/${path}`,
    { headers: { "X-Shopify-Access-Token": token, Accept: "application/json" } },
    [token],
  );
}

export async function testShopify(domain: string, token: string): Promise<{ ok: boolean; message: string }> {
  try {
    const result = await shopifyGet(domain, token, "shop.json");
    if (!result.ok) {
      return {
        ok: false,
        message: `Shopify returned ${result.status}. If this mentions the API version, set SHOPIFY_API_VERSION. ${result.errorText}`,
      };
    }
    const name =
      result.json && typeof result.json === "object" && "shop" in result.json
        ? String((result.json as { shop?: { name?: string } }).shop?.name ?? domain)
        : domain;
    return { ok: true, message: `Connected to ${name}.` };
  } catch {
    return { ok: false, message: "Could not reach Shopify." };
  }
}

export async function lookupShopifyOrder(
  domain: string,
  token: string,
  query: { orderNumber?: string; email?: string },
): Promise<{ ok: true; order: OrderSnapshot } | { ok: false; message: string }> {
  const number = query.orderNumber?.replace(/^#/, "").trim();
  try {
    let result = number
      ? await shopifyGet(domain, token, `orders.json?status=any&limit=5&name=${encodeURIComponent(number)}`)
      : await shopifyGet(domain, token, `orders.json?status=any&limit=5&email=${encodeURIComponent(query.email || "")}`);
    if (!result.ok && query.email) {
      result = await shopifyGet(domain, token, `orders.json?status=any&limit=5&email=${encodeURIComponent(query.email)}`);
    }
    if (!result.ok) {
      return { ok: false, message: `Shopify returned ${result.status}. ${result.errorText}` };
    }
    const orders =
      result.json && typeof result.json === "object" && "orders" in result.json
        ? ((result.json as { orders?: ShopifyOrder[] }).orders ?? [])
        : [];
    const match =
      orders.find((order) => (order.name || "").replace(/^#/, "") === number) ||
      orders[0];
    if (!match) return { ok: false, message: "Shopify did not return a matching order." };
    return { ok: true, order: toOrderSnapshot(match, number || "Order") };
  } catch {
    return { ok: false, message: "Could not reach Shopify." };
  }
}
