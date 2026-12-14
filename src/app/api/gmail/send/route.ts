import { applyInboxLabel } from "@/lib/gmail-label-sync";
import { defaultGmailAlias, isRawMailbox, resolveStoredGmail, sendGmail } from "@/lib/gmail";
import { googleAccessToken } from "@/lib/google";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { addOutboundMessage, getStore, getTicketRecord, readProviderSecret } from "@/lib/repository";
import { clip } from "@/lib/format";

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
    const gmail = resolveStoredGmail(secret);
    const alias = (secret?.senderAlias || "").trim() || (gmail ? "" : defaultGmailAlias(store));
    if (!alias || isRawMailbox(alias)) {
      return jsonError("Set a verified brand sender alias. Nothing was sent from the Gmail address.", 400);
    }
    if (!gmail) {
      const updated = await addOutboundMessage(ticket.id, {
        fromName: store.name,
        fromEmail: alias,
        body: messageBody,
        subject: subject || ticket.draftSubject,
      });
      return jsonOk({
        mode: "demo",
        message: `Preview only. Nothing was sent from ${alias}. The reply is in the thread so you can see the flow.`,
        ticket: updated,
      });
    }

    const references = ticket.messages.map((message) => message.rfcMessageId).filter((id): id is string => Boolean(id));
    const inReplyTo = references[references.length - 1] ?? null;
    const sent = await sendGmail({
      secret: { ...gmail, senderAlias: alias },
      to: ticket.customerEmail,
      subject: subject || ticket.draftSubject,
      body: messageBody,
      threadId: ticket.gmailThreadId,
      inReplyTo,
      references: references.join(" ") || inReplyTo,
    });
    if (!sent.ok) return jsonError(sent.message, 502);
    const updated = await addOutboundMessage(ticket.id, {
      fromName: store.name,
      fromEmail: alias,
      body: messageBody,
      subject: subject || ticket.draftSubject,
    });
    const access = await googleAccessToken(gmail);
    if (access.ok && ticket.gmailThreadId) {
      await applyInboxLabel(access.accessToken, ticket.gmailThreadId, updated.status, updated.category).catch(() => undefined);
    }
    return jsonOk({
      mode: "live",
      message: `Reply sent from ${alias}.`,
      ticket: updated,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send the reply.";
    return jsonError(message, 400);
  }
}
