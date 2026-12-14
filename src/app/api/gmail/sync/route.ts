import { syncGmailBatch } from "@/lib/gmail-sync";
import { resolveStoredGmail } from "@/lib/gmail";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore, listStores, listTickets, readProviderSecret, updateGmailSync, upsertGmailThread } from "@/lib/repository";
import { lookupShopifyOrder } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function syncOne(storeId: string) {
  const store = await getStore(storeId);
  if (!store) return { ok: false as const, status: 404, message: "Store not found." };
  const secret = await readProviderSecret(storeId, "gmail");
  const gmail = resolveStoredGmail(secret);
  if (!gmail) {
    const tickets = await listTickets(storeId);
    return {
      ok: true as const,
      body: {
        mode: "demo",
        imported: 0,
        updated: 0,
        done: true,
        syncedAt: store.gmailSyncedAt ?? null,
        syncError: "Gmail is not connected for this store.",
        message: "Gmail is not connected for this store. Use Connect with Google under Connections.",
        tickets,
      },
    };
  }
  const shopify = await readProviderSecret(storeId, "shopify");
  let cursor = { historyId: store.gmailHistoryId ?? null, pageToken: store.gmailPageToken ?? null };
  let imported = 0;
  let updated = 0;
  let pages = 0;
  const started = Date.now();
  let error: string | null = null;
  let done = false;
  while (pages < 6 && Date.now() - started < 25000) {
    const result = await syncGmailBatch({ ...gmail, senderAlias: gmail.senderAlias || store.senderAlias }, store, cursor);
    if (!result.ok) {
      if (result.resetHistory) {
        cursor = { historyId: null, pageToken: null };
        pages += 1;
        continue;
      }
      error = result.message;
      break;
    }
    for (const thread of result.batch.threads) {
      if (shopify && (thread.orderNumber !== "—" || thread.customerEmail)) {
        const looked = shopify.domain
          ? await lookupShopifyOrder(
              storeId,
              {
                domain: shopify.domain,
                accessToken: shopify.accessToken,
                clientId: shopify.clientId,
                clientSecret: shopify.clientSecret,
                tokenCache: shopify.tokenCache,
              },
              {
                orderNumber: thread.orderNumber !== "—" ? thread.orderNumber : undefined,
                email: thread.customerEmail,
              },
            ).catch(() => null)
          : null;
        if (looked && looked.ok) {
          const handle = (store.shopDomain || "").replace(/\.myshopify\.com$/, "");
          thread.order = {
            ...looked.order,
            adminUrl: handle ? `https://admin.shopify.com/store/${handle}/orders?query=${encodeURIComponent(looked.order.orderNumber)}` : null,
          };
          thread.orderNumber = looked.order.orderNumber || thread.orderNumber;
          thread.paymentMethod = looked.order.paymentGateway || thread.paymentMethod;
        }
      }
      const outcome = await upsertGmailThread(thread);
      if (outcome === "created") imported += 1;
      else updated += 1;
    }
    cursor = { historyId: result.batch.historyId, pageToken: result.batch.pageToken };
    pages += 1;
    done = result.batch.done && !result.batch.pageToken;
    if (done) break;
  }
  await updateGmailSync(storeId, { historyId: cursor.historyId, pageToken: cursor.pageToken, error });
  const tickets = await listTickets(storeId);
  const refreshed = await getStore(storeId);
  const message = error
    ? error
    : done
      ? `Gmail sync finished. ${imported} new thread${imported === 1 ? "" : "s"}, ${updated} updated.`
      : `Gmail sync is catching up. ${imported} new, ${updated} updated. It continues on the next sync.`;
  return {
    ok: true as const,
    body: {
      mode: "live",
      imported,
      updated,
      done,
      syncedAt: refreshed?.gmailSyncedAt ?? new Date().toISOString(),
      syncError: error,
      message,
      tickets,
    },
  };
}

async function syncAllStores() {
  const stores = await listStores();
  const results = [];
  for (const store of stores) {
    const result = await syncOne(store.id);
    results.push({ storeId: store.id, ok: result.ok, message: result.ok ? result.body.message : result.message });
  }
  return results;
}

async function authorized(request: Request) {
  const cron = process.env.CRON_SECRET?.trim();
  const header = request.headers.get("authorization") || "";
  if (cron && header === `Bearer ${cron}`) return null;
  return rejectIfUnauthorized();
}

export async function POST(request: Request) {
  const denied = await authorized(request);
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    let storeId = url.searchParams.get("storeId") ?? "";
    if (!storeId) {
      const body = await readBody(request).catch(() => ({}) as Record<string, unknown>);
      storeId = String(body.storeId ?? "");
    }
    if (!storeId || storeId === "all") {
      const results = await syncAllStores();
      return jsonOk({ results });
    }
    const result = await syncOne(storeId);
    if (!result.ok) return jsonError(result.message, result.status);
    return jsonOk(result.body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gmail sync failed.";
    return jsonError(message, 400);
  }
}

export async function GET(request: Request) {
  const denied = await authorized(request);
  if (denied) return denied;
  const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
  if (storeId) {
    const result = await syncOne(storeId);
    if (!result.ok) return jsonError(result.message, result.status);
    return jsonOk(result.body);
  }
  return jsonOk({ results: await syncAllStores() });
}
