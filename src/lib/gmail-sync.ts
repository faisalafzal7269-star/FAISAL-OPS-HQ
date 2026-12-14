import { composeDraft, defaultFlags, type DraftContext } from "./drafter";
import { replySubject } from "./format";
import { detectCategory, detectLanguage, extractOrderNumber, type GmailThreadImport } from "./gmail";
import { applyInboxLabel } from "./gmail-label-sync";
import { classifyInbox } from "./inbox-folders";
import { parseMailbox } from "./mail-address";
import { googleAccessToken } from "./google";
import { requestJson } from "./remote";
import type { GmailSecret, MessageDTO, OrderSnapshot, StoreDTO } from "./types";

const BACKFILL_QUERY = "newer_than:90d (in:inbox OR in:sent OR in:spam) -in:trash";

const LABEL_NAMES: Record<string, string> = {
  INBOX: "Inbox",
  SENT: "Sent",
  UNREAD: "Unread",
  IMPORTANT: "Important",
  STARRED: "Starred",
  CATEGORY_PERSONAL: "Primary",
  CATEGORY_UPDATES: "Updates",
  CATEGORY_FORUMS: "Forums",
};

export type GmailSyncCursor = {
  historyId: string | null;
  pageToken: string | null;
};

export type GmailSyncBatch = {
  threads: GmailThreadImport[];
  historyId: string | null;
  pageToken: string | null;
  done: boolean;
};

type GmailHeader = { name: string; value: string };
type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
};

function header(headers: GmailHeader[] | undefined, name: string): string {
  return headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decode(data?: string): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function collectText(part: GmailPart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decode(part.body.data);
  if (part.parts) {
    const plain = part.parts.map(collectText).find(Boolean);
    if (plain) return plain;
  }
  if (part.mimeType === "text/html" && part.body?.data) {
    return decode(part.body.data)
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

function attachments(part: GmailPart | undefined, found: Array<{ filename: string; mimeType: string; size: number }> = []) {
  if (!part) return found;
  if (part.filename && (part.body?.attachmentId || (part.body?.size ?? 0) > 0)) {
    found.push({ filename: part.filename, mimeType: part.mimeType || "application/octet-stream", size: part.body?.size || 0 });
  }
  for (const child of part.parts || []) attachments(child, found);
  return found;
}

function parseAddress(value: string): { name: string; email: string } {
  return parseMailbox(value);
}

function labelName(id: string): string | null {
  if (LABEL_NAMES[id]) return LABEL_NAMES[id];
  if (id.startsWith("CATEGORY_") || id.startsWith("CHAT")) return null;
  return null;
}

function ownAddresses(store: StoreDTO, mailbox: string): Set<string> {
  return new Set(
    [store.senderAlias, mailbox, store.brandKey === "curvay" ? "curvayofficial@gmail.com" : "", store.brandKey === "drenn" ? "thedrennstore@gmail.com" : "", store.brandKey === "blank19" ? "shopblank19@gmail.com" : ""]
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
}

async function gmailGet(accessToken: string, path: string) {
  return requestJson(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { Authorization: `Bearer ${accessToken}` } }, [accessToken]);
}

function placeholderOrder(orderNumber: string, sentAt: string, currency: string): OrderSnapshot {
  return {
    orderNumber,
    orderedAt: sentAt,
    total: "0.00",
    currency,
    paymentGateway: "Unknown",
    financialStatus: "PAID",
    fulfillmentStatus: "UNFULFILLED",
    carrier: null,
    trackingNumber: null,
    trackingUrl: null,
    lineItems: [],
    riskNotes: orderNumber === "—" ? [] : ["Imported from Gmail. Open the order to refresh Shopify."],
  };
}

export function threadFromGmail(store: StoreDTO, mailbox: string, threadId: string, rawMessages: Array<Record<string, unknown>>): GmailThreadImport | null {
  const ours = ownAddresses(store, mailbox);
  const messages: MessageDTO[] = [];
  const labels = new Set<string>();
  let unread = false;
  let subject = "";
  let snippet = "";
  let customerName = "";
  let customerEmail = "";
  for (const raw of rawMessages) {
    const payload = raw.payload as GmailPart | undefined;
    const headers = payload?.headers;
    const from = parseAddress(header(headers, "From"));
    const to = parseAddress(header(headers, "To"));
    subject = header(headers, "Subject") || subject;
    snippet = typeof raw.snippet === "string" ? raw.snippet : snippet;
    const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds.map(String) : [];
    if (labelIds.includes("UNREAD")) unread = true;
    for (const id of labelIds) {
      const name = labelName(id);
      if (name) labels.add(name);
    }
    const outbound = ours.has(from.email.toLowerCase());
    if (!outbound && from.email) {
      customerName = from.name || from.email;
      customerEmail = from.email;
    } else if (!customerEmail && to.email && !ours.has(to.email.toLowerCase())) {
      customerName = to.name || to.email;
      customerEmail = to.email;
    }
    const rfc = header(headers, "Message-ID") || header(headers, "Message-Id");
    messages.push({
      id: `msg_${String(raw.id || "").slice(0, 12) || Math.random().toString(16).slice(2)}`,
      direction: outbound ? "outbound" : "inbound",
      fromName: from.name || from.email || "Unknown",
      fromEmail: from.email,
      body: collectText(payload).slice(0, 12000) || (typeof raw.snippet === "string" ? raw.snippet : "(No text body)"),
      sentAt: new Date(Number(raw.internalDate) || Date.now()).toISOString(),
      gmailId: typeof raw.id === "string" ? raw.id : null,
      rfcMessageId: rfc || null,
      attachments: attachments(payload),
    });
  }
  if (!messages.length || !customerEmail || ours.has(customerEmail.toLowerCase())) return null;
  messages.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  const inbound = [...messages].reverse().find((message) => message.direction === "inbound");
  const corpus = `${subject}\n${snippet}\n${inbound?.body ?? ""}`;
  const language = detectLanguage(corpus);
  const orderNumber = extractOrderNumber(corpus, store.brandKey) || "—";
  const lastDirection = messages[messages.length - 1]?.direction === "outbound" ? "outbound" : "inbound";
  const ourReply = [...messages].reverse().find((message) => message.direction === "outbound")?.body || "";
  const folder = classifyInbox({
    email: customerEmail,
    subject,
    body: corpus,
    lastDirection,
    ourReply,
  });
  const category = folder.status === "marketing" || folder.status === "return_request" ? folder.category : detectCategory(corpus, "UNFULFILLED");
  const order = placeholderOrder(orderNumber, messages[0].sentAt, store.currency || "GBP");
  const ctx: DraftContext = {
    brandKey: store.brandKey,
    storeName: store.name,
    senderAlias: store.senderAlias,
    customerName: customerName || customerEmail,
    orderNumber,
    category,
    fulfillmentStatus: "UNFULFILLED",
    carrier: null,
    chargebackRisk: folder.urgent ? "High" : "Low",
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
    chargebackRisk: folder.urgent ? "High" : "Low",
    category,
    draftSubject: replySubject(subject || "Your order"),
    draftBody: draft.draft,
    draftTranslation: draft.translation,
    draftLanguage: draft.language,
    order,
    messages,
    snippet: snippet.slice(0, 240),
    unread,
    labels: [...labels],
    status: folder.status,
  };
}

export async function syncGmailBatch(
  secret: GmailSecret,
  store: StoreDTO,
  cursor: GmailSyncCursor,
): Promise<{ ok: true; batch: GmailSyncBatch } | { ok: false; message: string; resetHistory?: boolean }> {
  const token = await googleAccessToken(secret);
  if (!token.ok) return token;
  const profile = await gmailGet(token.accessToken, "profile");
  if (!profile.ok) return { ok: false, message: `Gmail profile failed (${profile.status}).` };
  const mailbox =
    profile.json && typeof profile.json === "object" && "emailAddress" in profile.json
      ? String((profile.json as { emailAddress?: string }).emailAddress || "")
      : "";
  const currentHistory =
    profile.json && typeof profile.json === "object" && "historyId" in profile.json
      ? String((profile.json as { historyId?: string }).historyId || "")
      : "";

  if (cursor.pageToken?.startsWith("pending:")) {
    const matched = /^pending:([^:]*):(.*)$/.exec(cursor.pageToken);
    const savedHistory = matched?.[1] || cursor.historyId;
    const ids = (matched?.[2] || "").split(",").filter(Boolean);
    const threads = await loadThreads(token.accessToken, mailbox, store, ids.slice(0, 20));
    const rest = ids.slice(20);
    await labelThreads(token.accessToken, threads);
    return {
      ok: true,
      batch: {
        threads,
        historyId: rest.length ? cursor.historyId : savedHistory || currentHistory || null,
        pageToken: rest.length ? `pending:${savedHistory}:${rest.join(",")}` : null,
        done: rest.length === 0,
      },
    };
  }

  if (cursor.historyId && !cursor.pageToken) {
    const history = await gmailGet(
      token.accessToken,
      `history?startHistoryId=${encodeURIComponent(cursor.historyId)}&historyTypes=messageAdded&historyTypes=labelAdded&historyTypes=labelRemoved&maxResults=100`,
    );
    if (history.status === 404) return { ok: false, message: "Gmail history expired.", resetHistory: true };
    if (!history.ok) return { ok: false, message: `Gmail history failed (${history.status}).` };
    const records =
      history.json && typeof history.json === "object" && "history" in history.json
        ? ((history.json as { history?: Array<{ messagesAdded?: Array<{ message?: { id?: string; threadId?: string } }> }> }).history ?? [])
        : [];
    const threadIds = new Set<string>();
    for (const record of records) {
      for (const added of record.messagesAdded || []) {
        if (added.message?.threadId) threadIds.add(added.message.threadId);
      }
    }
    const queued = [...threadIds];
    const threads = await loadThreads(token.accessToken, mailbox, store, queued.slice(0, 20));
    const rest = queued.slice(20);
    const nextHistory =
      history.json && typeof history.json === "object" && "historyId" in history.json
        ? String((history.json as { historyId?: string }).historyId || currentHistory)
        : currentHistory;
    if (rest.length) {
      await labelThreads(token.accessToken, threads);
      return {
        ok: true,
        batch: {
          threads,
          historyId: cursor.historyId,
          pageToken: `pending:${nextHistory || currentHistory}:${rest.join(",")}`,
          done: false,
        },
      };
    }
    await labelThreads(token.accessToken, threads);
    return { ok: true, batch: { threads, historyId: nextHistory || currentHistory, pageToken: null, done: true } };
  }

  const page = cursor.pageToken ? `&pageToken=${encodeURIComponent(cursor.pageToken)}` : "";
  const list = await gmailGet(
    token.accessToken,
    `messages?maxResults=25&q=${encodeURIComponent(BACKFILL_QUERY)}${page}`,
  );
  if (!list.ok) {
    const scope = list.status === 403 ? " The refresh token needs gmail.readonly." : "";
    return { ok: false, message: `Gmail list failed (${list.status}).${scope}` };
  }
  const messages =
    list.json && typeof list.json === "object" && "messages" in list.json
      ? ((list.json as { messages?: Array<{ id?: string; threadId?: string }> }).messages ?? [])
      : [];
  const threadIds = [...new Set(messages.map((message) => message.threadId).filter((id): id is string => Boolean(id)))];
  const threads = await loadThreads(token.accessToken, mailbox, store, threadIds);
  if (threadIds.length && !threads.length) {
    return { ok: false, message: "Gmail returned thread ids but none could be read. The cursor was left in place." };
  }
  await labelThreads(token.accessToken, threads);
  const next =
    list.json && typeof list.json === "object" && "nextPageToken" in list.json
      ? String((list.json as { nextPageToken?: string }).nextPageToken || "")
      : "";
  return {
    ok: true,
    batch: {
      threads,
      historyId: next ? cursor.historyId : currentHistory || null,
      pageToken: next || null,
      done: !next,
    },
  };
}

async function labelThreads(accessToken: string, threads: GmailThreadImport[]) {
  await Promise.all(
    threads.slice(0, 15).map((thread) =>
      applyInboxLabel(accessToken, thread.gmailThreadId, thread.status || "needs_reply", thread.category).catch(() => undefined),
    ),
  );
}

async function loadThreads(accessToken: string, mailbox: string, store: StoreDTO, threadIds: string[]): Promise<GmailThreadImport[]> {
  if (!threadIds.length) return [];
  const boundary = "hq_gmail_batch";
  const body =
    threadIds
      .map(
        (id, index) =>
          `--${boundary}\r\nContent-Type: application/http\r\nContent-ID: <item${index}>\r\n\r\nGET /gmail/v1/users/me/threads/${encodeURIComponent(id)}?format=metadata\r\n`,
      )
      .join("") + `--${boundary}--`;
  const response = await fetch("https://gmail.googleapis.com/batch/gmail/v1", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/mixed; boundary=${boundary}`,
    },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  const headerBoundary = /boundary="?([^";]+)"?/i.exec(response.headers.get("content-type") || "")?.[1];
  const threads = response.ok ? parseBatchThreads(text, headerBoundary || boundary, mailbox, store) : [];
  if (threads.length) return threads;
  const fallback: GmailThreadImport[] = [];
  for (const threadId of threadIds.slice(0, 10)) {
    const result = await gmailGet(accessToken, `threads/${encodeURIComponent(threadId)}?format=metadata`);
    if (!result.ok || !result.json || typeof result.json !== "object") continue;
    const rawMessages =
      "messages" in result.json && Array.isArray((result.json as { messages?: unknown[] }).messages)
        ? ((result.json as { messages: Array<Record<string, unknown>> }).messages)
        : [];
    const parsed = threadFromGmail(store, mailbox, threadId, rawMessages);
    if (parsed) fallback.push(parsed);
  }
  return fallback;
}

function firstJsonObject(chunk: string): { id?: string; messages?: Array<Record<string, unknown>> } | null {
  const start = chunk.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  for (let index = start; index < chunk.length; index += 1) {
    const char = chunk[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(chunk.slice(start, index + 1)) as { id?: string; messages?: Array<Record<string, unknown>> };
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function parseBatchThreads(text: string, boundary: string, mailbox: string, store: StoreDTO): GmailThreadImport[] {
  const threads: GmailThreadImport[] = [];
  for (const chunk of text.split(`--${boundary}`)) {
    const json = firstJsonObject(chunk);
    if (!json?.id || !json.messages) continue;
    const parsed = threadFromGmail(store, mailbox, json.id, json.messages);
    if (parsed) threads.push(parsed);
  }
  return threads;
}
