import { sendGmail } from "@/lib/gmail";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { addOutboundMessage, getStore, getTicketRecord, readProviderSecret } from "@/lib/repository";
import { clip } from "@/lib/format";
import type { GmailSecret } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const ticketId = String(body.ticketId ?? "");
    const subject = clip(String(body.subject ?? ""), 300);
    const messageBody = clip(String(body.body ?? ""), 20000);
    if (!ticketId) return jsonError("Ticket is required.");
    if (!messageBody) return jsonError("Write a reply before sending.");
    const ticket = await getTicketRecord(ticketId);
    if (!ticket) return jsonError("Ticket not found.", 404);
    const store = await getStore(ticket.storeId);
    if (!store) return jsonError("Store not found.", 404);

    const secret = await readProviderSecret(store.id, "gmail");
    const fromAlias = secret?.senderAlias || store.senderAlias;
    if (!secret?.refreshToken || !secret.clientId || !secret.clientSecret) {
      const updated = await addOutboundMessage(ticket.id, {
        fromName: store.name,
        fromEmail: fromAlias,
        body: messageBody,
        subject: subject || ticket.draftSubject,
      });
      return jsonOk({
        mode: "demo",
        message: `Preview only. Nothing was sent from ${fromAlias}. The reply is in the thread so you can see the flow.`,
        ticket: updated,
      });
    }

    const gmail: GmailSecret = {
      clientId: secret.clientId,
      clientSecret: secret.clientSecret,
      refreshToken: secret.refreshToken,
      senderAlias: fromAlias,
    };
    const sent = await sendGmail({
      secret: gmail,
      to: ticket.customerEmail,
      subject: subject || ticket.draftSubject,
      body: messageBody,
      threadId: ticket.gmailThreadId,
    });
    if (!sent.ok) return jsonError(sent.message, 502);
    const updated = await addOutboundMessage(ticket.id, {
      fromName: store.name,
      fromEmail: fromAlias,
      body: messageBody,
      subject: subject || ticket.draftSubject,
    });
    return jsonOk({
      mode: "live",
      message: `Reply sent from ${fromAlias}.`,
      ticket: updated,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send the reply.";
    return jsonError(message, 400);
  }
}
