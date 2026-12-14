import { after } from "next/server";
import { syncGmailBatch } from "@/lib/gmail-sync";
import { resolveStoredGmail } from "@/lib/gmail";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { classifyInbox } from "@/lib/inbox-folders";
import { isAutomatedMail, isWeakName } from "@/lib/mail-address";
import { claimGmailSyncLock, getStore, listStores, listTickets, readProviderSecret, releaseGmailSyncLock, updateGmailSync, updateTicket, upsertGmailThread } from "@/lib/repository";
import { lookupShopifyOrder } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function chainNext(storeId: string, step: number) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || step > 400) return;
  const origin = (process.env.AUTH_URL || "https://faisal-ops-hq.vercel.app").replace(/\/$/, "");
  after(() => {
    void fetch(`${origin}/api/gmail/sync?storeId=${encodeURIComponent(storeId)}&step=${step}`, {
      method: "POST",
      headers: { authorization: `Bearer ${secret}` },
    }).catch(() => undefined);
  });
}

async function reclassifyStore(storeId: string) {
  const tickets = await listTickets(storeId);
  for (const ticket of tickets) {
    if (ticket.status === "resolved" || ticket.status === "refund_pending") continue;
    const last = ticket.messages[ticket.messages.length - 1];
    const ourReply = [...ticket.messages].reverse().find((message) => message.direction === "outbound")?.body || "";
    const folder = classifyInbox({
      email: ticket.customerEmail,
      subject: ticket.subject,
      body: `${ticket.snippet || ""}\n${last?.body || ""}`,
      lastDirection: last?.direction === "outbound" ? "outbound" : "inbound",
      ourReply,
    });
    const category = folder.status === "marketing" ? folder.category : ticket.category;
    if (folder.status === ticket.status && category === ticket.category && folder.urgent === (ticket.chargebackRisk === "High")) continue;
    await updateTicket(ticket.id, {
      status: folder.status,
      category,
    });
  }
}

async function syncOne(storeId: string, step = 0) {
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
  const lock = await claimGmailSyncLock(storeId);
  if (lock === "busy") {
    return {
      ok: true as const,
      body: {
        mode: "live",
        busy: true,
        imported: 0,
        updated: 0,
        done: false,
        syncedAt: store.gmailSyncedAt ?? null,
        syncError: null,
        message: "Sync is already running. It will continue automatically.",
      },
    };
  }
  const shopify = await readProviderSecret(storeId, "shopify");
  let cursor = { historyId: store.gmailHistoryId ?? null, pageToken: store.gmailPageToken ?? null };
  let imported = 0;
  let updated = 0;
  let error: string | null = null;
  let done = false;
  try {
    await reclassifyStore(storeId);
    const deadline = Date.now() + 18_000;
    let rounds = 0;
    while (Date.now() < deadline && rounds < 2 && !done && !error) {
      rounds += 1;
      const result = await syncGmailBatch({ ...gmail, senderAlias: gmail.senderAlias || store.senderAlias }, store, cursor);
      if (!result.ok) {
        if (result.resetHistory) {
          cursor = { historyId: null, pageToken: null };
          continue;
        }
        error = result.message;
        break;
      }
      let lookups = 0;
      for (const thread of result.batch.threads) {
        const automated = ["marketing", "payments", "subscriptions", "other"].includes(thread.status || "") || isAutomatedMail(thread.customerEmail, thread.subject, thread.snippet || "");
        if (automated) thread.status = "other";
        const orderNumber = thread.orderNumber !== "—" ? thread.orderNumber : undefined;
        const email = automated ? undefined : thread.customerEmail;
        if (shopify?.domain && lookups < 4 && (orderNumber || email)) {
          lookups += 1;
          const looked = await lookupShopifyOrder(
            storeId,
            {
              domain: shopify.domain,
              accessToken: shopify.accessToken,
              clientId: shopify.clientId,
              clientSecret: shopify.clientSecret,
              tokenCache: shopify.tokenCache,
            },
            { orderNumber, email },
          ).catch(() => null);
          if (looked && looked.ok) {
            const handle = (store.shopDomain || shopify.domain).replace(/\.myshopify\.com$/, "");
            thread.order = {
              ...looked.order,
              adminUrl: handle ? `https://admin.shopify.com/store/${handle}/orders?query=${encodeURIComponent(looked.order.orderNumber)}` : null,
            };
            thread.orderNumber = looked.order.orderNumber || thread.orderNumber;
            thread.paymentMethod = looked.order.paymentGateway || thread.paymentMethod;
            if (looked.customerName && isWeakName(thread.customerName)) thread.customerName = looked.customerName;
          }
        }
        const outcome = await upsertGmailThread(thread);
        if (outcome === "created") imported += 1;
        else updated += 1;
      }
      cursor = { historyId: result.batch.historyId, pageToken: result.batch.pageToken };
      done = result.batch.done && !result.batch.pageToken;
      await updateGmailSync(storeId, { historyId: cursor.historyId, pageToken: cursor.pageToken, error: null });
    }
    if (error) await updateGmailSync(storeId, { historyId: cursor.historyId, pageToken: cursor.pageToken, error });
  } finally {
    await releaseGmailSyncLock(storeId);
  }
  if (!error && !done) chainNext(storeId, step + 1);
  const refreshed = await getStore(storeId);
  const message = error
    ? error
    : done
      ? `Gmail sync finished. ${imported} new thread${imported === 1 ? "" : "s"}, ${updated} updated.`
      : `Gmail sync is catching up. ${imported} new, ${updated} updated. Continuing.`;
  return {
    ok: true as const,
    body: {
      mode: "live",
      busy: false,
      imported,
      updated,
      done,
      syncedAt: refreshed?.gmailSyncedAt ?? new Date().toISOString(),
      syncError: error,
      message,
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
    const step = Number(url.searchParams.get("step") || "0");
    const result = await syncOne(storeId, Number.isFinite(step) ? step : 0);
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
