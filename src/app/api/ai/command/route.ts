import { runCommand } from "@/lib/ai";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore, getTicket } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const ticketId = String(body.ticketId ?? "");
    const instruction = typeof body.instruction === "string" ? body.instruction.slice(0, 2000) : "";
    const applied = Array.isArray(body.applied) ? body.applied.filter((item) => typeof item === "string").slice(0, 12) : [];
    const ticket = await getTicket(ticketId);
    if (!ticket) return jsonError("Ticket not found.", 404);
    const store = await getStore(ticket.storeId);
    if (!store) return jsonError("Store not found.", 404);
    if (typeof body.currentDraft === "string") ticket.draftBody = body.currentDraft.slice(0, 20000);
    const result = await runCommand({
      storeName: store.name,
      brandKey: store.brandKey,
      senderAlias: store.senderAlias,
      ticket,
      instruction,
      applied: applied as string[],
    });
    return jsonOk({ ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the draft.";
    return jsonError(message, 400);
  }
}
