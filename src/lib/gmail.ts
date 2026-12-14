import { randomBytes } from "crypto";
import { composeDraft, defaultFlags, type DraftContext } from "./drafter";
import { replySubject } from "./format";
import { googleAccessToken } from "./google";
import { requestJson } from "./remote";
import type { GmailSecret, Language, MessageDTO, OrderSnapshot, StoreDTO } from "./types";

type GmailHeader = { name: string; value: string };
type GmailPart = {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: { data?: string };
  parts?: GmailPart[];
};

function decode(data?: string): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function header(headers: GmailHeader[] | undefined, name: string): string {
  return headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function stripHtml(value: string): string {
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function collectText(part: GmailPart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decode(part.body.data);
  if (part.parts) {
    for (const child of part.parts) {
      const text = collectText(child);
      if (text.trim()) return text;
    }
  }
  if (part.mimeType === "text/html" && part.body?.data) return stripHtml(decode(part.body.data));
  return "";
}

function parseAddress(value: string): { name: string; email: string } {
  const match = value.match(/^(.*)<([^>]+)>$/);
  if (!match) return { name: value.trim(), email: value.trim() };
  return { name: match[1].replace(/"/g, "").trim() || match[2].trim(), email: match[2].trim() };
}

export function detectLanguage(text: string): Language {
  if (/[äöüßÄÖÜ]|\b(Größe|Bestellung|nicht|Danke|Retour)\b/.test(text)) return "DE";
  if (/[¿¡]|\b(hola|pedido|gracias|talla|devoluci[oó]n)\b/i.test(text)) return "ES";
  return "EN";
}

export function detectCategory(text: string, fulfillment: OrderSnapshot["fulfillmentStatus"]): string {
  const value = text.toLowerCase();
  if (/size|größe|talla|too small|too big|zu klein|zu groß/.test(value)) return "size_return";
  if (/photo|quality|stain|seam|defect|broken|calidad|costura|kaputt/.test(value)) return "quality";
  if (/where is|tracking|delivery|liefer|entrega|hasn't arrived|not arrived/.test(value)) return "delivery";
  if (/cancel|storn|cancelar/.test(value)) return fulfillment === "IN_TRANSIT" ? "in_transit_cancel" : "cancellation";
  return "general";
}

function detectRisk(text: string, payment: string, fulfillment: string): "High" | "Medium" | "Low" {
  const angry = /dispute|chargeback|paypal case|klarna|reclam|betrug|lawyer|trading standards/i.test(text);
  if (angry || (payment === "PayPal" && /cancel|refund/i.test(text)) || fulfillment === "IN_TRANSIT" && /cancel|return/i.test(text)) {
    return "High";
  }
  if (payment === "PayPal" || payment === "Klarna") return "Medium";
  return "Low";
}

function extractOrderNumber(text: string): string {
  const match = text.match(/\b([A-Z]{2,4}-\d{3,8})\b/i);
  return match ? match[1].toUpperCase() : "";
}

function wrapBase64(value: string): string {
  return value.replace(/.{1,76}/g, "$&\r\n").trim();
}

export function buildRawMessage(input: { from: string; to: string; subject: string; body: string }): string {
  const subject = /^[\x00-\x7F]*$/.test(input.subject)
    ? input.subject
    : `=?UTF-8?B?${Buffer.from(input.subject, "utf8").toString("base64")}?=`;
  const mime = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(input.body, "utf8").toString("base64")),
  ].join("\r\n");
  return Buffer.from(mime)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function defaultGmailAlias(store: { id: string; brandKey: string; senderAlias: string } | null): string {
  if (!store) return "";
  if (store.id === "store_blank19" || store.brandKey === "blank19") return "";
  if (store.id === "store_curvay" || store.brandKey === "curvay") return "hello@curvay.co.uk";
  if (store.id === "store_drenn" || store.brandKey === "drenn") return "hello@thedrenn.co.uk";
  return store.senderAlias;
}

/** Resolve a stored Gmail row. App-client connections read the HQ OAuth client from the environment. */
export function resolveStoredGmail(record: Record<string, string> | null | undefined): GmailSecret | null {
  if (!record?.refreshToken?.trim()) return null;
  const useApp = record.useAppClient === "true";
  const clientId = (useApp ? process.env.GOOGLE_CLIENT_ID : record.clientId)?.trim() ?? "";
  const clientSecret = (useApp ? process.env.GOOGLE_CLIENT_SECRET : record.clientSecret)?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    refreshToken: record.refreshToken.trim(),
    senderAlias: record.senderAlias?.trim() ?? "",
  };
}

export async function testGmail(secret: GmailSecret): Promise<{ ok: boolean; message: string }> {
  const token = await googleAccessToken(secret);
  if (!token.ok) return token;
  try {
    const profile = await requestJson(
      "https://gmail.googleapis.com/gmail/v1/users/me/profile",
      { headers: { Authorization: `Bearer ${token.accessToken}` } },
      [token.accessToken, secret.clientSecret, secret.refreshToken],
    );
    if (!profile.ok) return { ok: false, message: `Gmail profile check failed (${profile.status}).` };
    const email =
      profile.json && typeof profile.json === "object" && "emailAddress" in profile.json
        ? String((profile.json as { emailAddress?: string }).emailAddress ?? "")
        : "";
    const aliasNote =
      email && secret.senderAlias && email.toLowerCase() !== secret.senderAlias.toLowerCase()
        ? ` Token belongs to ${email}. Confirm ${secret.senderAlias} is added as a Gmail send-as alias.`
        : "";
    return { ok: true, message: `Gmail accepted the refresh token.${aliasNote}` };
  } catch {
    return { ok: false, message: "Could not reach Gmail." };
  }
}

export async function sendGmail(input: {
  secret: GmailSecret;
  to: string;
  subject: string;
  body: string;
  threadId?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const token = await googleAccessToken(input.secret);
  if (!token.ok) return token;
  const from = input.secret.senderAlias.includes("<")
    ? input.secret.senderAlias
    : `${input.secret.senderAlias}`;
  try {
    const result = await requestJson(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: buildRawMessage({ from, to: input.to, subject: input.subject, body: input.body }),
          threadId: input.threadId || undefined,
        }),
      },
      [token.accessToken, input.secret.clientSecret, input.secret.refreshToken],
    );
    if (!result.ok) {
      const scope = result.status === 403 ? " The refresh token needs the gmail.send scope." : "";
      return { ok: false, message: `Gmail did not send the reply (${result.status}).${scope} ${result.errorText}` };
    }
    const id =
      result.json && typeof result.json === "object" && "id" in result.json
        ? String((result.json as { id?: string }).id ?? "")
        : "";
    return { ok: true, id };
  } catch {
    return { ok: false, message: "Could not reach Gmail." };
  }
}

type ListedMessage = { id: string; threadId: string };

export type GmailThreadImport = {
  storeId: string;
  gmailThreadId: string;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  subject: string;
  language: Language;
  paymentMethod: string;
  chargebackRisk: "High" | "Medium" | "Low";
  category: string;
  draftSubject: string;
  draftBody: string;
  draftTranslation: string | null;
  draftLanguage: Language;
  order: OrderSnapshot;
  messages: MessageDTO[];
};

export async function syncGmailInbox(
  secret: GmailSecret,
  store: StoreDTO,
): Promise<{ ok: true; threads: GmailThreadImport[] } | { ok: false; message: string }> {
  const token = await googleAccessToken(secret);
  if (!token.ok) return token;
  try {
    const list = await requestJson(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=" +
        encodeURIComponent("in:inbox newer_than:21d"),
      { headers: { Authorization: `Bearer ${token.accessToken}` } },
      [token.accessToken],
    );
    if (!list.ok) {
      const scope = list.status === 403 ? " The refresh token needs the gmail.readonly scope." : "";
      return { ok: false, message: `Gmail inbox list failed (${list.status}).${scope}` };
    }
    const messages =
      list.json && typeof list.json === "object" && "messages" in list.json
        ? ((list.json as { messages?: ListedMessage[] }).messages ?? [])
        : [];
    const byThread = new Map<string, ListedMessage[]>();
    for (const message of messages) {
      const bucket = byThread.get(message.threadId) ?? [];
      bucket.push(message);
      byThread.set(message.threadId, bucket);
    }
    const threads: GmailThreadImport[] = [];
    for (const [threadId, items] of byThread) {
      const parsed = await loadThread(token.accessToken, threadId, items, store);
      if (parsed) threads.push(parsed);
    }
    return { ok: true, threads };
  } catch {
    return { ok: false, message: "Could not reach Gmail." };
  }
}

async function loadThread(
  accessToken: string,
  threadId: string,
  items: ListedMessage[],
  store: StoreDTO,
): Promise<GmailThreadImport | null> {
  const messages: MessageDTO[] = [];
  let subject = "";
  let customerName = "";
  let customerEmail = "";
  for (const item of items.slice(0, 8)) {
    const result = await requestJson(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      [accessToken],
    );
    if (!result.ok || !result.json || typeof result.json !== "object") continue;
    const payload = (result.json as { payload?: GmailPart; internalDate?: string }).payload;
    const internalDate = (result.json as { internalDate?: string }).internalDate;
    const headers = payload?.headers;
    const from = parseAddress(header(headers, "From"));
    const to = parseAddress(header(headers, "To"));
    subject = header(headers, "Subject") || subject;
    const outbound = from.email.toLowerCase() === store.senderAlias.toLowerCase();
    if (!outbound) {
      customerName = from.name || from.email;
      customerEmail = from.email;
    } else if (!customerEmail) {
      customerName = to.name || to.email;
      customerEmail = to.email;
    }
    messages.push({
      id: `msg_${randomBytes(4).toString("hex")}`,
      direction: outbound ? "outbound" : "inbound",
      fromName: from.name || from.email,
      fromEmail: from.email,
      body: collectText(payload).slice(0, 8000) || "(No text body)",
      sentAt: new Date(Number(internalDate) || Date.now()).toISOString(),
      gmailId: item.id,
    });
  }
  if (!messages.length || !customerEmail) return null;
  messages.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  const inbound = [...messages].reverse().find((message) => message.direction === "inbound");
  const corpus = `${subject}\n${inbound?.body ?? ""}`;
  const language = detectLanguage(corpus);
  const orderNumber = extractOrderNumber(corpus) || "—";
  const category = detectCategory(corpus, "UNFULFILLED");
  const order: OrderSnapshot = {
    orderNumber,
    orderedAt: messages[0].sentAt,
    total: "0.00",
    currency: "GBP",
    paymentGateway: "Unknown",
    financialStatus: "PAID",
    fulfillmentStatus: "UNFULFILLED",
    carrier: null,
    trackingNumber: null,
    trackingUrl: null,
    lineItems: [],
    riskNotes: ["Imported from Gmail. Refresh the Shopify order to replace this placeholder."],
  };
  const risk = detectRisk(corpus, "Unknown", order.fulfillmentStatus);
  const ctx: DraftContext = {
    brandKey: store.brandKey,
    storeName: store.name,
    senderAlias: store.senderAlias,
    customerName: customerName || customerEmail,
    orderNumber,
    category,
    fulfillmentStatus: order.fulfillmentStatus,
    carrier: null,
    chargebackRisk: risk,
  };
  const draft = composeDraft(ctx, defaultFlags({ ...ctx, language }));
  return {
    storeId: store.id,
    gmailThreadId: threadId,
    customerName: customerName || customerEmail,
    customerEmail,
    orderNumber,
    subject: subject || "(No subject)",
    language,
    paymentMethod: "Unknown",
    chargebackRisk: risk,
    category,
    draftSubject: replySubject(subject || "Your order"),
    draftBody: draft.draft,
    draftTranslation: draft.translation,
    draftLanguage: draft.language,
    order,
    messages,
  };
}
