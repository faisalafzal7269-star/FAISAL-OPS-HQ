import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk } from "@/lib/http";
import { getStore, getTicket, readProviderSecret, updateTicket } from "@/lib/repository";
import { lookupShopifyOrder, mapGateway, shopifyCredentialsReady } from "@/lib/shopify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    const storeId = params.get("storeId") ?? "";
    const orderNumber = params.get("orderNumber") ?? "";
    const email = params.get("email") ?? "";
    const ticketId = params.get("ticketId") ?? "";
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const ticket = ticketId ? await getTicket(ticketId) : null;
    const snapshot = ticket?.order ?? null;
    const secret = await readProviderSecret(storeId, "shopify");
    if (!shopifyCredentialsReady(secret)) {
      if (!snapshot) return jsonError("Shopify is not connected for this store.", 404);
      return jsonOk({
        mode: "demo",
        message: "Shopify is not connected for this store.",
        order: snapshot,
        paymentMethod: ticket?.paymentMethod ?? snapshot.paymentGateway,
      });
    }
    const live = await lookupShopifyOrder(
      storeId,
      {
        domain: secret!.domain!,
        accessToken: secret!.accessToken,
        clientId: secret!.clientId,
        clientSecret: secret!.clientSecret,
        tokenCache: secret!.tokenCache,
      },
      { orderNumber, email },
    );
    if (!live.ok) {
      if (!snapshot) return jsonError(live.message, 502);
      return jsonOk({
        mode: "demo",
        message: `${live.message} Showing the last saved order.`,
        order: snapshot,
        paymentMethod: ticket?.paymentMethod ?? snapshot.paymentGateway,
      });
    }
    const paymentMethod = mapGateway([live.order.paymentGateway]);
    const handle = (store.shopDomain || secret!.domain || "").replace(/\.myshopify\.com$/, "");
    const order = {
      ...live.order,
      adminUrl: handle ? `https://admin.shopify.com/store/${handle}/orders?query=${encodeURIComponent(live.order.orderNumber)}` : live.order.adminUrl,
    };
    if (ticket) {
      await updateTicket(ticket.id, { order, paymentMethod });
    }
    return jsonOk({
      mode: "live",
      message: "Loaded from Shopify.",
      order,
      paymentMethod,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Shopify lookup failed.";
    return jsonError(message, 400);
  }
}
