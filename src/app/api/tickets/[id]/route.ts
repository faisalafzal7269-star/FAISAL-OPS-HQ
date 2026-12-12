import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getTicket, updateTicket } from "@/lib/repository";
import type { Language, TicketStatus } from "@/lib/types";
import { TICKET_STATUSES } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  const { id } = await context.params;
  const ticket = await getTicket(id);
  if (!ticket) return jsonError("Ticket not found.", 404);
  return jsonOk({ ticket });
}

export async function PATCH(request: Request, context: Context) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const body = await readBody(request);
    const status = typeof body.status === "string" ? (body.status as TicketStatus) : undefined;
    if (status && !(TICKET_STATUSES as string[]).includes(status)) return jsonError("Unknown status.");
    const language = body.draftLanguage;
    const draftLanguage: Language | undefined =
      language === "DE" || language === "ES" || language === "EN" ? language : undefined;
    const ticket = await updateTicket(id, {
      draftBody: typeof body.draftBody === "string" ? body.draftBody : undefined,
      draftSubject: typeof body.draftSubject === "string" ? body.draftSubject : undefined,
      draftTranslation:
        body.draftTranslation === null
          ? null
          : typeof body.draftTranslation === "string"
            ? body.draftTranslation
            : undefined,
      draftLanguage,
      status,
    });
    return jsonOk({ ticket });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the ticket.";
    const status = message === "Ticket not found." ? 404 : 400;
    return jsonError(message, status);
  }
}
