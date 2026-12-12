import { syncGmailInbox } from "@/lib/gmail";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore, listTickets, readProviderSecret, upsertGmailThread } from "@/lib/repository";
import type { GmailSecret } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    let storeId = url.searchParams.get("storeId") ?? "";
    if (!storeId) {
      const body = await readBody(request).catch(() => ({}) as Record<string, unknown>);
      storeId = String(body.storeId ?? "");
    }
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const secret = await readProviderSecret(storeId, "gmail");
    if (!secret?.refreshToken || !secret.clientId || !secret.clientSecret) {
      const tickets = await listTickets(storeId);
      return jsonOk({
        mode: "demo",
        imported: 0,
        updated: 0,
        message: "Gmail is not connected for this store. The preview inbox is unchanged. Add a refresh token under Connections & MCC.",
        tickets,
      });
    }
    const gmail: GmailSecret = {
      clientId: secret.clientId,
      clientSecret: secret.clientSecret,
      refreshToken: secret.refreshToken,
      senderAlias: secret.senderAlias || store.senderAlias,
    };
    const synced = await syncGmailInbox(gmail, store);
    if (!synced.ok) return jsonError(synced.message, 502);
    let imported = 0;
    let updated = 0;
    for (const thread of synced.threads) {
      const result = await upsertGmailThread(thread);
      if (result === "created") imported += 1;
      else updated += 1;
    }
    const tickets = await listTickets(storeId);
    return jsonOk({
      mode: "live",
      imported,
      updated,
      message: `Gmail sync finished. ${imported} new thread${imported === 1 ? "" : "s"}, ${updated} already in the inbox.`,
      tickets,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gmail sync failed.";
    return jsonError(message, 400);
  }
}
