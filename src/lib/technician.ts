import type { Prisma } from "@prisma/client";
import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { getPrisma } from "./prisma";
import { readProviderSecret } from "./repository";
import { ensureDemoSeed } from "./seed-database";
import { getShopifyToken, shopifyAdminGet, shopifyCredentialsReady, shopifyVersion } from "./shopify";
import type { ShopifySecret } from "./types";
import { requestJson } from "./remote";

export const TECHNICIAN_MODEL = "spacexai/grok-4.7";
export const DRAFT_MODEL = "spacexai/grok-4.20-non-reasoning";

const KINDS = ["product_update", "order_cancel", "refund", "delete_product"] as const;
type Kind = (typeof KINDS)[number];

export type TechnicianProposalDTO = {
  id: string;
  storeId: string;
  kind: string;
  summary: string;
  diff: string;
  status: string;
  result: string | null;
  createdAt: string;
};

async function prisma() {
  const client = getPrisma();
  if (!client) throw new Error("Database is not configured.");
  await ensureDemoSeed(client);
  return client;
}

async function secretFor(storeId: string): Promise<ShopifySecret> {
  const raw = await readProviderSecret(storeId, "shopify");
  if (!raw || !shopifyCredentialsReady(raw)) throw new Error("Shopify is not connected for this store.");
  return {
    domain: raw.domain,
    accessToken: raw.accessToken,
    clientId: raw.clientId,
    clientSecret: raw.clientSecret,
    tokenCache: raw.tokenCache,
  };
}

async function shopifyWrite(storeId: string, secret: ShopifySecret, method: string, path: string, body?: unknown) {
  const issued = await getShopifyToken(storeId, secret);
  if (!issued.ok) return { ok: false as const, status: 401, errorText: issued.message };
  return requestJson(
    `https://${secret.domain}/admin/api/${shopifyVersion()}/${path}`,
    {
      method,
      headers: {
        "X-Shopify-Access-Token": issued.token,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
    [issued.token, secret.clientSecret, secret.accessToken],
  );
}

function toolsFor(storeId: string) {
  return {
    shopOverview: tool({
      description: "Read the shop name, currency, domain, and plan. Read only.",
      inputSchema: z.object({}),
      execute: async () => {
        const secret = await secretFor(storeId);
        const result = await shopifyAdminGet(storeId, secret, "shop.json");
        if (!result.ok) return { error: result.errorText || "Shop read failed." };
        const shop = (result.json as { shop?: Record<string, unknown> } | null)?.shop ?? {};
        return {
          name: shop.name,
          domain: shop.domain,
          currency: shop.currency,
          timezone: shop.iana_timezone,
          plan: shop.plan_name,
        };
      },
    }),
    searchProducts: tool({
      description: "Search products by title. Read only. Returns id, title, status, and tags.",
      inputSchema: z.object({ query: z.string().max(80) }),
      execute: async ({ query }) => {
        const secret = await secretFor(storeId);
        const result = await shopifyAdminGet(storeId, secret, `products.json?limit=10&title=${encodeURIComponent(query)}`);
        if (!result.ok) return { error: result.errorText || "Product search failed." };
        const products = ((result.json as { products?: Array<Record<string, unknown>> } | null)?.products ?? []).map((product) => ({
          id: product.id,
          title: product.title,
          status: product.status,
          tags: product.tags,
        }));
        return { products };
      },
    }),
    recentOrders: tool({
      description: "List recent orders. Read only. Returns id, name, email, total, and financial status.",
      inputSchema: z.object({ limit: z.number().int().min(1).max(10).default(5) }),
      execute: async ({ limit }) => {
        const secret = await secretFor(storeId);
        const result = await shopifyAdminGet(storeId, secret, `orders.json?status=any&limit=${limit}`);
        if (!result.ok) return { error: result.errorText || "Order read failed." };
        const orders = ((result.json as { orders?: Array<Record<string, unknown>> } | null)?.orders ?? []).map((order) => ({
          id: order.id,
          name: order.name,
          email: order.email,
          total: order.current_total_price,
          currency: order.currency,
          financialStatus: order.financial_status,
          fulfillmentStatus: order.fulfillment_status,
        }));
        return { orders };
      },
    }),
    proposeChange: tool({
      description:
        "Propose a Shopify write. Nothing is changed until the owner approves the card. Never propose sending email. Deletes, refunds, cancellations, and bulk changes of more than 10 records must use this tool and wait for approval. Bulk payloads may not contain more than 10 ids.",
      inputSchema: z.object({
        kind: z.enum(KINDS),
        summary: z.string().max(300),
        diff: z.string().max(4000),
        payload: z.record(z.string(), z.unknown()),
      }),
      execute: async ({ kind, summary, diff, payload }) => {
        const ids = Array.isArray(payload.ids) ? payload.ids : [];
        if (ids.length > 10) return { error: "Bulk changes above 10 records are refused. Split the change." };
        const client = await prisma();
        const row = await client.technicianProposal.create({
          data: {
            storeId,
            kind,
            summary: summary.slice(0, 300),
            diff: diff.slice(0, 4000),
            payload: payload as Prisma.InputJsonValue,
          },
        });
        return { proposalId: row.id, summary, diff, status: "pending" };
      },
    }),
  };
}

export async function listTechnicianMessages(storeId: string) {
  const client = await prisma();
  const rows = await client.technicianMessage.findMany({
    where: { storeId },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return rows.reverse().map((row) => ({ id: row.id, role: row.role, content: row.content, createdAt: row.createdAt.toISOString() }));
}

export async function listPendingProposals(storeId: string): Promise<TechnicianProposalDTO[]> {
  const client = await prisma();
  const rows = await client.technicianProposal.findMany({
    where: { storeId, status: "pending" },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return rows.map((row) => ({
    id: row.id,
    storeId: row.storeId,
    kind: row.kind,
    summary: row.summary,
    diff: row.diff,
    status: row.status,
    result: row.result,
    createdAt: row.createdAt.toISOString(),
  }));
}

export function explainGatewayError(error: unknown): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  if (/credit card|customer_verification_required|free AI Gateway/i.test(message)) {
    return "Grok did not reply. Vercel AI Gateway free credit is blocked until a credit card is added for this team. Open https://vercel.com/faisalafzal7269-star/~/ai-gateway?modal=add-credit-card and add a card. No API key is stored in the app, and xAI does not need a separate key once that card is on the gateway.";
  }
  if (/gateway|oidc|provider/i.test(message)) {
    return `Grok did not reply. ${message}`;
  }
  return message;
}

export async function replyWithTechnician(storeId: string, content: string): Promise<string> {
  const client = await prisma();
  await client.technicianMessage.create({ data: { storeId, role: "user", content: content.slice(0, 8000) } });
  const history = await client.technicianMessage.findMany({
    where: { storeId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  const messages = history.reverse().map((row) => ({
    role: row.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: row.content,
  }));
  try {
    const result = await generateText({
      model: TECHNICIAN_MODEL,
      system: [
        "You are the store technician for one Shopify store.",
        "Use tools to read the store. Never invent product or order data.",
        "Never send customer email. There is no email tool.",
        "Any write, including deletes, refunds, cancellations, and bulk edits, must go through proposeChange and wait for the owner's approval card.",
        "Do not claim a write has happened until a proposal is approved.",
        `The selected store id is ${storeId}. Stay on this store.`,
      ].join("\n"),
      messages,
      tools: toolsFor(storeId),
      stopWhen: stepCountIs(4),
    });
    const text = result.text.trim() || "I could not produce a reply.";
    await client.technicianMessage.create({ data: { storeId, role: "assistant", content: text.slice(0, 12000) } });
    return text;
  } catch (error) {
    const text = explainGatewayError(error);
    await client.technicianMessage.create({ data: { storeId, role: "assistant", content: text.slice(0, 12000) } });
    throw new Error(text);
  }
}

export async function approveProposal(id: string): Promise<TechnicianProposalDTO> {
  const client = await prisma();
  const row = await client.technicianProposal.findUnique({ where: { id } });
  if (!row) throw new Error("Proposal not found.");
  if (row.status !== "pending") throw new Error("This proposal is no longer pending.");
  const payload = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>;
  const secret = await secretFor(row.storeId);
  const applied = await applyProposal(row.storeId, secret, row.kind as Kind, payload);
  const saved = await client.technicianProposal.update({
    where: { id },
    data: { status: applied.ok ? "approved" : "failed", result: applied.message.slice(0, 2000) },
  });
  return {
    id: saved.id,
    storeId: saved.storeId,
    kind: saved.kind,
    summary: saved.summary,
    diff: saved.diff,
    status: saved.status,
    result: saved.result,
    createdAt: saved.createdAt.toISOString(),
  };
}

async function applyProposal(
  storeId: string,
  secret: ShopifySecret,
  kind: Kind,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; message: string }> {
  const productId = Number(payload.productId);
  const orderId = Number(payload.orderId);
  if (kind === "product_update") {
    if (!Number.isFinite(productId)) return { ok: false, message: "Product id is missing." };
    const product: Record<string, unknown> = {};
    if (typeof payload.title === "string") product.title = payload.title.slice(0, 255);
    if (typeof payload.tags === "string") product.tags = payload.tags.slice(0, 500);
    if (payload.status === "active" || payload.status === "draft" || payload.status === "archived") product.status = payload.status;
    if (!Object.keys(product).length) return { ok: false, message: "Nothing to update." };
    const result = await shopifyWrite(storeId, secret, "PUT", `products/${productId}.json`, { product });
    return result.ok
      ? { ok: true, message: `Updated product ${productId}. https://admin.shopify.com/store/${secret.domain.replace(/\.myshopify\.com$/, "")}/products/${productId}` }
      : { ok: false, message: result.errorText || `Shopify returned ${result.status}.` };
  }
  if (kind === "delete_product") {
    if (!Number.isFinite(productId)) return { ok: false, message: "Product id is missing." };
    const result = await shopifyWrite(storeId, secret, "DELETE", `products/${productId}.json`);
    return result.ok
      ? { ok: true, message: `Deleted product ${productId}.` }
      : { ok: false, message: result.errorText || `Shopify returned ${result.status}.` };
  }
  if (kind === "order_cancel") {
    if (!Number.isFinite(orderId)) return { ok: false, message: "Order id is missing." };
    const result = await shopifyWrite(storeId, secret, "POST", `orders/${orderId}/cancel.json`, {});
    const handle = secret.domain.replace(/\.myshopify\.com$/, "");
    return result.ok
      ? { ok: true, message: `Cancelled order ${orderId}. https://admin.shopify.com/store/${handle}/orders/${orderId}` }
      : { ok: false, message: result.errorText || `Shopify returned ${result.status}.` };
  }
  if (kind === "refund") {
    if (!Number.isFinite(orderId)) return { ok: false, message: "Order id is missing." };
    const amount = typeof payload.amount === "string" ? payload.amount : "";
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return { ok: false, message: "Refund amount is missing." };
    const result = await shopifyWrite(storeId, secret, "POST", `orders/${orderId}/refunds.json`, {
      refund: { note: "Approved in Faisal Ops HQ", currency: payload.currency, transactions: [] },
    });
    return result.ok
      ? { ok: true, message: `Refund request for ${amount} was sent to Shopify for order ${orderId}. Confirm it in the order admin.` }
      : { ok: false, message: result.errorText || `Shopify returned ${result.status}.` };
  }
  return { ok: false, message: "Unknown change." };
}

export async function draftWithGrok(system: string, user: string): Promise<string> {
  const result = await generateText({
    model: DRAFT_MODEL,
    system,
    prompt: user,
  });
  return result.text;
}
