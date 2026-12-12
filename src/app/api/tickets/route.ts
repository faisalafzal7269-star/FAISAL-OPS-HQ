import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk } from "@/lib/http";
import { listTickets } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    const storeId = params.get("storeId") ?? undefined;
    const query = (params.get("q") ?? "").trim().toLowerCase();
    let tickets = await listTickets(storeId || undefined);
    if (query) {
      tickets = tickets.filter((ticket) =>
        [ticket.customerName, ticket.customerEmail, ticket.orderNumber, ticket.subject]
          .join(" ")
          .toLowerCase()
          .includes(query),
      );
    }
    return jsonOk({ tickets });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load tickets.";
    return jsonError(message, 400);
  }
}
