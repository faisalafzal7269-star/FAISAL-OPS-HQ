import { randomBytes } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { ConfigError, decryptJson, encryptJson, hasEncryptionKey, maskSecret } from "./crypto";
import { isDatabaseConfigured } from "./demo";
import { getDemoDataset } from "./demo-data";
import { ensureDemoSeed } from "./seed-database";
import { refundWasPromised } from "./inbox-folders";
import { clip } from "./format";
import { getPrisma } from "./prisma";
import type {
  BrandKey,
  ConnectionFields,
  ConnectionPublic,
  ConnectionStatus,
  MccPublic,
  MccSecret,
  MessageDTO,
  OrderSnapshot,
  Provider,
  StorageKind,
  StoreDTO,
  TicketDTO,
  TicketRecord,
  TicketStatus,
} from "./types";
import { BRAND_KEYS, PROVIDERS, TICKET_STATUSES } from "./types";

type MemorySecret = {
  id: string;
  storeId: string | null;
  provider: string;
  ciphertext: string;
  iv: string;
  authTag: string;
  plaintext: Record<string, string> | null;
  status: ConnectionStatus;
  lastTestedAt: string | null;
  lastError: string | null;
  lastTestMessage: string | null;
  updatedAt: string;
};

type MemoryDB = {
  stores: StoreDTO[];
  tickets: TicketRecord[];
  secrets: MemorySecret[];
};

const globalMemory = globalThis as typeof globalThis & { __faisalOps?: MemoryDB };

function memory(): MemoryDB {
  if (!globalMemory.__faisalOps) {
    const data = getDemoDataset();
    globalMemory.__faisalOps = {
      stores: structuredClone(data.stores),
      tickets: [],
      secrets: [],
    };
  }
  return globalMemory.__faisalOps;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function toPublic(ticket: TicketRecord): TicketDTO {
  const { gmailThreadId: _thread, ...rest } = ticket;
  return clone(rest);
}

async function useDb<T>(fn: (db: PrismaClient) => Promise<T>): Promise<{ hit: true; value: T } | { hit: false }> {
  if (!isDatabaseConfigured()) return { hit: false };
  const db = getPrisma();
  if (!db) return { hit: false };
  try {
    await ensureDemoSeed(db);
    return { hit: true, value: await fn(db) };
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    const code =
      error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : "";
    const summary = error instanceof Error ? error.message.split("\n").find((line) => line.trim()) ?? "database error" : "database error";
    console.error(`Database request failed (${code || "unknown"}): ${summary.slice(0, 240)}`);
    if (error instanceof Error && error.message.startsWith("Cleanup refused")) throw error;
    if (code === "P2021" || code === "P2022") {
      throw new ConfigError(
        "The database schema is behind this deploy. Saved connections were left in place and were not loaded.",
      );
    }
    console.error("Postgres was unreachable. Preview data is being used.");
    return { hit: false };
  }
}

function asStatus(value: string): ConnectionStatus {
  if (value === "CONNECTED" || value === "ERROR" || value === "UNTESTED") return value;
  return "UNTESTED";
}

function asLanguage(value: string): TicketRecord["language"] {
  if (value === "DE" || value === "ES" || value === "EN") return value;
  return "EN";
}

function asRisk(value: string): TicketRecord["chargebackRisk"] {
  if (value === "High" || value === "Medium" || value === "Low") return value;
  return "Medium";
}

function asTicketStatus(value: string): TicketStatus {
  if ((TICKET_STATUSES as string[]).includes(value)) return value as TicketStatus;
  return "needs_reply";
}

function parseOrder(value: unknown): OrderSnapshot {
  const fallback: OrderSnapshot = {
    orderNumber: "",
    orderedAt: new Date().toISOString(),
    total: "0.00",
    currency: "GBP",
    paymentGateway: "Unknown",
    financialStatus: "PAID",
    fulfillmentStatus: "UNFULFILLED",
    carrier: null,
    trackingNumber: null,
    trackingUrl: null,
    lineItems: [],
    riskNotes: [],
  };
  if (!value || typeof value !== "object") return fallback;
  const order = value as Partial<OrderSnapshot>;
  const financial = order.financialStatus;
  const fulfillment = order.fulfillmentStatus;
  return {
    ...fallback,
    ...order,
    financialStatus:
      financial === "PAID" || financial === "PARTIALLY_REFUNDED" || financial === "REFUNDED"
        ? financial
        : "PAID",
    fulfillmentStatus:
      fulfillment === "DELIVERED" || fulfillment === "IN_TRANSIT" || fulfillment === "UNFULFILLED"
        ? fulfillment
        : "UNFULFILLED",
    lineItems: Array.isArray(order.lineItems) ? order.lineItems : [],
    riskNotes: Array.isArray(order.riskNotes) ? order.riskNotes.filter((note) => typeof note === "string") : [],
  };
}

function mapStore(row: {
  id: string;
  name: string;
  slug: string;
  brandKey: string;
  senderAlias: string;
  website?: string;
  currency?: string;
  shopDomain?: string | null;
  adsCustomerId: string | null;
  gmailHistoryId?: string | null;
  gmailPageToken?: string | null;
  gmailSyncedAt?: Date | string | null;
  gmailSyncError?: string | null;
}): StoreDTO {
  const brandKey = (BRAND_KEYS as string[]).includes(row.brandKey) ? (row.brandKey as BrandKey) : "custom";
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    brandKey,
    senderAlias: row.senderAlias,
    website: row.website ?? "",
    currency: row.currency ?? "GBP",
    shopDomain: row.shopDomain ?? null,
    adsCustomerId: row.adsCustomerId,
    gmailHistoryId: row.gmailHistoryId ?? null,
    gmailPageToken: row.gmailPageToken ?? null,
    gmailSyncedAt: row.gmailSyncedAt
      ? row.gmailSyncedAt instanceof Date
        ? row.gmailSyncedAt.toISOString()
        : row.gmailSyncedAt
      : null,
    gmailSyncError: row.gmailSyncError ?? null,
  };
}

function mapTicket(row: {
  id: string;
  storeId: string;
  gmailThreadId: string | null;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  subject: string;
  language: string;
  paymentMethod: string;
  chargebackRisk: string;
  status: string;
  category: string;
  draftSubject: string;
  draftBody: string;
  draftTranslation: string | null;
  draftLanguage: string;
  lastMessageAt: Date;
  updatedAt: Date;
  snippet?: string;
  unread?: boolean;
  labels?: Prisma.JsonValue;
  orderSnapshot: Prisma.JsonValue;
  messages: Array<{
    id: string;
    direction: string;
    fromName: string;
    fromEmail: string;
    body: string;
    sentAt: Date;
    gmailId: string | null;
    rfcMessageId?: string | null;
    attachments?: Prisma.JsonValue;
  }>;
}): TicketRecord {
  const messages: MessageDTO[] = [...row.messages]
    .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
    .map((message) => ({
      id: message.id,
      direction: message.direction === "outbound" ? "outbound" : "inbound",
      fromName: message.fromName,
      fromEmail: message.fromEmail,
      body: message.body,
      sentAt: message.sentAt.toISOString(),
      gmailId: message.gmailId,
      rfcMessageId: message.rfcMessageId ?? null,
      attachments: Array.isArray(message.attachments)
        ? message.attachments.flatMap((item) => {
            if (!item || typeof item !== "object") return [];
            const file = item as { filename?: unknown; mimeType?: unknown; size?: unknown };
            return [{ filename: String(file.filename ?? "file"), mimeType: String(file.mimeType ?? ""), size: Number(file.size ?? 0) }];
          })
        : [],
    }));
  return {
    id: row.id,
    storeId: row.storeId,
    gmailThreadId: row.gmailThreadId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    orderNumber: row.orderNumber,
    subject: row.subject,
    language: asLanguage(row.language),
    paymentMethod: row.paymentMethod,
    chargebackRisk: asRisk(row.chargebackRisk),
    status: asTicketStatus(row.status),
    category: row.category,
    draftSubject: row.draftSubject,
    draftBody: row.draftBody,
    draftTranslation: row.draftTranslation,
    draftLanguage: asLanguage(row.draftLanguage),
    lastMessageAt: row.lastMessageAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    snippet: row.snippet ?? "",
    unread: Boolean(row.unread),
    labels: Array.isArray(row.labels) ? row.labels.filter((label): label is string => typeof label === "string") : [],
    order: parseOrder(row.orderSnapshot),
    messages,
  };
}

const ticketInclude = { messages: true } as const;

export async function listStores(): Promise<StoreDTO[]> {
  const fromDb = await useDb(async (db) => {
    const rows = await db.store.findMany({ orderBy: { name: "asc" } });
    return rows.map(mapStore);
  });
  if (fromDb.hit) return fromDb.value;
  return clone(memory().stores);
}

export async function getStore(id: string): Promise<StoreDTO | null> {
  const stores = await listStores();
  return stores.find((store) => store.id === id) ?? null;
}

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "store";
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}

export async function createStore(input: {
  name: string;
  brandKey: BrandKey;
  senderAlias: string;
}): Promise<StoreDTO> {
  const name = clip(input.name, 80);
  const senderAlias = clip(input.senderAlias, 120).toLowerCase();
  if (name.length < 2) throw new Error("Store name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderAlias)) {
    throw new Error("Sender alias must be an email address.");
  }
  if (!(BRAND_KEYS as string[]).includes(input.brandKey)) throw new Error("Unknown brand.");
  const store: StoreDTO = {
    id: newId("store"),
    name,
    slug: `${slugify(name)}-${randomBytes(2).toString("hex")}`,
    brandKey: input.brandKey,
    senderAlias,
    website: "",
    currency: "USD",
    shopDomain: null,
    adsCustomerId: null,
  };
  const saved = await useDb(async (db) => {
    const row = await db.store.create({ data: store });
    return mapStore(row);
  });
  if (saved.hit) return saved.value;
  memory().stores.push(store);
  return clone(store);
}

export async function updateStore(
  id: string,
  patch: { name?: string; senderAlias?: string; adsCustomerId?: string | null; brandKey?: BrandKey },
): Promise<StoreDTO> {
  const saved = await useDb(async (db) => {
    const existing = await db.store.findUnique({ where: { id } });
    if (!existing) return null;
    const row = await db.store.update({
      where: { id },
      data: {
        name: patch.name ? clip(patch.name, 80) : undefined,
        senderAlias: patch.senderAlias ? clip(patch.senderAlias, 120).toLowerCase() : undefined,
        brandKey: patch.brandKey,
        adsCustomerId: patch.adsCustomerId === undefined ? undefined : patch.adsCustomerId,
      },
    });
    return mapStore(row);
  });
  if (saved.hit) {
    if (!saved.value) throw new Error("Store not found.");
    return saved.value;
  }
  const store = memory().stores.find((item) => item.id === id);
  if (!store) throw new Error("Store not found.");
  if (patch.name) store.name = clip(patch.name, 80);
  if (patch.senderAlias) store.senderAlias = clip(patch.senderAlias, 120).toLowerCase();
  if (patch.brandKey) store.brandKey = patch.brandKey;
  if (patch.adsCustomerId !== undefined) store.adsCustomerId = patch.adsCustomerId;
  return clone(store);
}

const GMAIL_LOCK_MS = 20_000;

export async function claimGmailSyncLock(storeId: string): Promise<"claimed" | "busy"> {
  const claimed = await useDb(async (db) => {
    const staleBefore = new Date(Date.now() - GMAIL_LOCK_MS);
    const count = await db.store.updateMany({
      where: {
        id: storeId,
        OR: [{ gmailSyncLockedAt: null }, { gmailSyncLockedAt: { lt: staleBefore } }],
      },
      data: { gmailSyncLockedAt: new Date() },
    });
    return count.count > 0 ? ("claimed" as const) : ("busy" as const);
  });
  return claimed.hit ? claimed.value : "claimed";
}

export async function releaseGmailSyncLock(storeId: string): Promise<void> {
  await useDb(async (db) => {
    await db.store.update({ where: { id: storeId }, data: { gmailSyncLockedAt: null } });
    return true;
  });
}

export async function updateGmailSync(
  storeId: string,
  patch: { historyId: string | null; pageToken: string | null; error: string | null },
): Promise<void> {
  const syncedAt = new Date();
  const saved = await useDb(async (db) => {
    await db.store.update({
      where: { id: storeId },
      data: {
        gmailHistoryId: patch.historyId,
        gmailPageToken: patch.pageToken,
        gmailSyncedAt: syncedAt,
        gmailSyncError: patch.error,
      },
    });
    return true;
  });
  if (saved.hit) return;
  const store = memory().stores.find((item) => item.id === storeId);
  if (!store) return;
  store.gmailHistoryId = patch.historyId;
  store.gmailPageToken = patch.pageToken;
  store.gmailSyncedAt = syncedAt.toISOString();
  store.gmailSyncError = patch.error;
}

export async function listTickets(storeId?: string): Promise<TicketDTO[]> {
  const fromDb = await useDb(async (db) => {
    const rows = await db.ticket.findMany({
      where: storeId ? { storeId } : undefined,
      include: ticketInclude,
      orderBy: { lastMessageAt: "desc" },
    });
    return rows.map((row) => toPublic(mapTicket(row)));
  });
  if (fromDb.hit) return fromDb.value;
  return [];
}

export async function getTicket(id: string): Promise<TicketDTO | null> {
  const record = await getTicketRecord(id);
  return record ? toPublic(record) : null;
}

export async function getTicketRecord(id: string): Promise<TicketRecord | null> {
  const fromDb = await useDb(async (db) => {
    const row = await db.ticket.findUnique({ where: { id }, include: ticketInclude });
    return row ? mapTicket(row) : null;
  });
  if (fromDb.hit) return fromDb.value;
  const ticket = memory().tickets.find((item) => item.id === id);
  return ticket ? clone(ticket) : null;
}

function applyTicketPatch(ticket: TicketRecord, patch: {
  draftBody?: string;
  draftTranslation?: string | null;
  draftLanguage?: TicketRecord["language"];
  draftSubject?: string;
  status?: TicketStatus;
  paymentMethod?: string;
  order?: OrderSnapshot;
}) {
  if (patch.draftBody !== undefined) ticket.draftBody = clip(patch.draftBody, 20000);
  if (patch.draftTranslation !== undefined) {
    ticket.draftTranslation = patch.draftTranslation ? clip(patch.draftTranslation, 20000) : null;
  }
  if (patch.draftLanguage) ticket.draftLanguage = patch.draftLanguage;
  if (patch.draftSubject) ticket.draftSubject = clip(patch.draftSubject, 300);
  if (patch.status) ticket.status = patch.status;
  if (patch.paymentMethod) ticket.paymentMethod = clip(patch.paymentMethod, 80);
  if (patch.order) ticket.order = patch.order;
  ticket.updatedAt = new Date().toISOString();
}

export async function updateTicket(
  id: string,
  patch: {
    draftBody?: string;
    draftTranslation?: string | null;
    draftLanguage?: TicketRecord["language"];
    draftSubject?: string;
    status?: TicketStatus;
    category?: string;
    paymentMethod?: string;
    order?: OrderSnapshot;
  },
): Promise<TicketDTO> {
  if (patch.status && !(TICKET_STATUSES as string[]).includes(patch.status)) {
    throw new Error("Unknown ticket status.");
  }
  const fromDb = await useDb(async (db) => {
    const existing = await db.ticket.findUnique({ where: { id } });
    if (!existing) return null;
    const row = await db.ticket.update({
      where: { id },
      data: {
        draftBody: patch.draftBody !== undefined ? clip(patch.draftBody, 20000) : undefined,
        draftTranslation:
          patch.draftTranslation === undefined
            ? undefined
            : patch.draftTranslation
              ? clip(patch.draftTranslation, 20000)
              : null,
        draftLanguage: patch.draftLanguage,
        draftSubject: patch.draftSubject ? clip(patch.draftSubject, 300) : undefined,
        status: patch.status,
        category: patch.category ? clip(patch.category, 80) : undefined,
        paymentMethod: patch.paymentMethod ? clip(patch.paymentMethod, 80) : undefined,
        orderSnapshot: patch.order ? (patch.order as Prisma.InputJsonValue) : undefined,
      },
      include: ticketInclude,
    });
    return toPublic(mapTicket(row));
  });
  if (fromDb.hit) {
    if (!fromDb.value) throw new Error("Ticket not found.");
    return fromDb.value;
  }
  const ticket = memory().tickets.find((item) => item.id === id);
  if (!ticket) throw new Error("Ticket not found.");
  applyTicketPatch(ticket, patch);
  return toPublic(ticket);
}

export async function addOutboundMessage(
  id: string,
  message: { fromName: string; fromEmail: string; body: string; subject: string },
): Promise<TicketDTO> {
  const sentAt = new Date();
  const fromDb = await useDb(async (db) => {
    const existing = await db.ticket.findUnique({ where: { id } });
    if (!existing) return null;
    await db.message.create({
      data: {
        id: newId("msg"),
        ticketId: id,
        direction: "outbound",
        fromName: message.fromName,
        fromEmail: message.fromEmail,
        body: message.body,
        sentAt,
      },
    });
    const row = await db.ticket.update({
      where: { id },
      data: {
        status: refundWasPromised(message.body) || existing.status === "refund_pending" ? "refund_pending" : "waiting",
        draftBody: message.body,
        draftSubject: message.subject,
        lastMessageAt: sentAt,
      },
      include: ticketInclude,
    });
    return toPublic(mapTicket(row));
  });
  if (fromDb.hit) {
    if (!fromDb.value) throw new Error("Ticket not found.");
    return fromDb.value;
  }
  const ticket = memory().tickets.find((item) => item.id === id);
  if (!ticket) throw new Error("Ticket not found.");
  ticket.messages.push({
    id: newId("msg"),
    direction: "outbound",
    fromName: message.fromName,
    fromEmail: message.fromEmail,
    body: message.body,
    sentAt: sentAt.toISOString(),
    gmailId: null,
  });
  ticket.status = refundWasPromised(message.body) || ticket.status === "refund_pending" ? "refund_pending" : "waiting";
  ticket.draftBody = message.body;
  ticket.draftSubject = message.subject;
  ticket.lastMessageAt = sentAt.toISOString();
  ticket.updatedAt = sentAt.toISOString();
  return toPublic(ticket);
}

export async function upsertGmailThread(input: {
  storeId: string;
  gmailThreadId: string;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  subject: string;
  language: TicketRecord["language"];
  paymentMethod: string;
  chargebackRisk: TicketRecord["chargebackRisk"];
  category: string;
  draftSubject: string;
  draftBody: string;
  draftTranslation: string | null;
  draftLanguage: TicketRecord["language"];
  order: OrderSnapshot;
  messages: MessageDTO[];
  snippet?: string;
  unread?: boolean;
  labels?: string[];
  status?: TicketStatus;
}): Promise<"created" | "updated"> {
  const fromDb = await useDb(async (db) => {
    const existing = await db.ticket.findFirst({
      where: { storeId: input.storeId, gmailThreadId: input.gmailThreadId },
      include: ticketInclude,
    });
    if (!existing) {
      await db.ticket.create({
        data: {
          id: newId("tck"),
          storeId: input.storeId,
          gmailThreadId: input.gmailThreadId,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          orderNumber: input.orderNumber,
          subject: input.subject,
          language: input.language,
          paymentMethod: input.paymentMethod,
          chargebackRisk: input.chargebackRisk,
          status: input.status ?? "needs_reply",
          category: input.category,
          draftSubject: input.draftSubject,
          draftBody: input.draftBody,
          draftTranslation: input.draftTranslation,
          draftLanguage: input.draftLanguage,
          lastMessageAt: new Date(input.messages[input.messages.length - 1]?.sentAt ?? Date.now()),
          snippet: input.snippet ?? "",
          unread: Boolean(input.unread),
          labels: (input.labels ?? []) as Prisma.InputJsonValue,
          orderSnapshot: input.order as Prisma.InputJsonValue,
          messages: {
            create: input.messages.map((message) => ({
              id: message.id,
              direction: message.direction,
              fromName: message.fromName,
              fromEmail: message.fromEmail,
              body: message.body,
              sentAt: new Date(message.sentAt),
              gmailId: message.gmailId,
              rfcMessageId: message.rfcMessageId ?? null,
              attachments: (message.attachments ?? []) as Prisma.InputJsonValue,
            })),
          },
        },
      });
      return "created" as const;
    }
    const known = new Set(existing.messages.map((message) => message.gmailId).filter(Boolean));
    const fresh = input.messages.filter((message) => message.gmailId && !known.has(message.gmailId));
    if (fresh.length) {
      await db.message.createMany({
        data: fresh.map((message) => ({
          id: message.id,
          ticketId: existing.id,
          direction: message.direction,
          fromName: message.fromName,
          fromEmail: message.fromEmail,
          body: message.body,
          sentAt: new Date(message.sentAt),
          gmailId: message.gmailId,
          rfcMessageId: message.rfcMessageId ?? null,
          attachments: (message.attachments ?? []) as Prisma.InputJsonValue,
        })),
      });
    }
    const latest = input.messages[input.messages.length - 1];
    const customerWrote = fresh.some((message) => message.direction === "inbound");
    const keepRefund = existing.status === "refund_pending" && input.status !== "resolved";
    const keepResolved = existing.status === "resolved" && !customerWrote;
    await db.ticket.update({
      where: { id: existing.id },
      data: {
        lastMessageAt: latest ? new Date(latest.sentAt) : undefined,
        status: keepRefund ? "refund_pending" : keepResolved ? undefined : input.status,
        subject: input.subject,
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        orderNumber: input.orderNumber,
        category: input.category,
        snippet: input.snippet ?? "",
        unread: Boolean(input.unread),
        labels: (input.labels ?? []) as Prisma.InputJsonValue,
      },
    });
    return "updated" as const;
  });
  if (fromDb.hit) return fromDb.value;

  const db = memory();
  const existing = db.tickets.find(
    (ticket) => ticket.storeId === input.storeId && ticket.gmailThreadId === input.gmailThreadId,
  );
  if (!existing) {
    db.tickets.push({
      id: newId("tck"),
      storeId: input.storeId,
      gmailThreadId: input.gmailThreadId,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      orderNumber: input.orderNumber,
      subject: input.subject,
      language: input.language,
      paymentMethod: input.paymentMethod,
      chargebackRisk: input.chargebackRisk,
      status: input.status ?? "needs_reply",
      category: input.category,
      draftSubject: input.draftSubject,
      draftBody: input.draftBody,
      draftTranslation: input.draftTranslation,
      draftLanguage: input.draftLanguage,
      lastMessageAt: input.messages[input.messages.length - 1]?.sentAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      snippet: input.snippet ?? "",
      unread: Boolean(input.unread),
      labels: input.labels ?? [],
      order: input.order,
      messages: input.messages,
    });
    return "created";
  }
  const known = new Set(existing.messages.map((message) => message.gmailId).filter(Boolean));
  const fresh = input.messages.filter((message) => message.gmailId && !known.has(message.gmailId));
  existing.messages.push(...fresh);
  existing.subject = input.subject;
  existing.snippet = input.snippet ?? existing.snippet;
  existing.unread = Boolean(input.unread);
  existing.labels = input.labels ?? existing.labels;
  if (fresh.length) {
    existing.lastMessageAt = fresh[fresh.length - 1].sentAt;
    existing.updatedAt = new Date().toISOString();
    const customerWrote = fresh.some((message) => message.direction === "inbound");
    if (existing.status === "refund_pending") existing.status = "refund_pending";
    else if (existing.status === "resolved" && !customerWrote) existing.status = "resolved";
    else if (input.status) existing.status = input.status;
    existing.category = input.category;
  }
  return "updated";
}

function blankFields(provider: Provider, store: StoreDTO | null): ConnectionFields {
  return {
    senderAlias: provider === "gmail" ? store?.senderAlias || null : null,
    domain: null,
    environment: provider === "paypal" ? "sandbox" : null,
    clientIdMasked: null,
    accessTokenMasked: null,
    apiKeyMasked: null,
    hasClientSecret: false,
    hasRefreshToken: false,
    hasAccessToken: false,
    hasApiKey: false,
    connectedEmail: null,
    useAppClient: false,
    customerId: null,
    loginCustomerId: null,
    hasDeveloperToken: Boolean(process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim()),
    developerTokenStored: false,
    sendAsVerified: null,
    sendAsAlias: null,
    sendAsWarning: null,
  };
}

function fieldsFromSecret(provider: Provider, secret: Record<string, string>, store: StoreDTO | null): ConnectionFields {
  const base = blankFields(provider, store);
  if (provider === "gmail") {
    return {
      ...base,
      senderAlias: secret.senderAlias || store?.senderAlias || null,
      clientIdMasked: secret.useAppClient === "true" ? null : maskSecret(secret.clientId),
      hasClientSecret: secret.useAppClient === "true" || Boolean(secret.clientSecret),
      hasRefreshToken: Boolean(secret.refreshToken),
      connectedEmail: secret.connectedEmail || null,
      useAppClient: secret.useAppClient === "true",
      sendAsVerified: secret.sendAsVerified === "true" ? true : secret.sendAsVerified === "false" ? false : null,
      sendAsAlias: secret.sendAsAlias || null,
      sendAsWarning: secret.sendAsWarning || null,
    };
  }
  if (provider === "google_ads") {
    return {
      ...base,
      connectedEmail: secret.connectedEmail || null,
      useAppClient: secret.useAppClient === "true",
      hasRefreshToken: Boolean(secret.refreshToken),
      customerId: secret.customerId || null,
      loginCustomerId:
        secret.loginCustomerId ||
        (store && (store.brandKey === "curvay" || store.brandKey === "blank19") ? "115-308-4478" : null),
      hasDeveloperToken: Boolean(secret.developerToken?.trim() || process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim()),
      developerTokenStored: Boolean(secret.developerToken?.trim()),
    };
  }
  if (provider === "shopify") {
    return {
      ...base,
      domain: secret.domain || null,
      clientIdMasked: maskSecret(secret.clientId),
      hasClientSecret: Boolean(secret.clientSecret),
      accessTokenMasked: maskSecret(secret.accessToken),
      hasAccessToken: Boolean(secret.accessToken),
    };
  }
  if (provider === "cj") {
    return {
      ...base,
      apiKeyMasked: maskSecret(secret.apiKey),
      hasApiKey: Boolean(secret.apiKey),
    };
  }
  return {
    ...base,
    clientIdMasked: maskSecret(secret.clientId),
    hasClientSecret: Boolean(secret.clientSecret),
    environment: secret.environment === "live" ? "live" : "sandbox",
  };
}

function emptyConnection(provider: Provider, store: StoreDTO | null): ConnectionPublic {
  return {
    provider,
    status: "UNTESTED",
    lastTestedAt: null,
    lastError: null,
    lastTestMessage: null,
    storage: "none",
    fields: blankFields(provider, store),
  };
}

function presentSecret(
  provider: Provider,
  store: StoreDTO | null,
  row: {
    ciphertext: string;
    iv: string;
    authTag: string;
    plaintext?: Record<string, string> | null;
    status: string;
    lastTestedAt: Date | string | null;
    lastError: string | null;
    meta?: unknown;
    lastTestMessage?: string | null;
  },
  storage: StorageKind,
): ConnectionPublic {
  const lastTestedAt =
    row.lastTestedAt instanceof Date
      ? row.lastTestedAt.toISOString()
      : row.lastTestedAt;
  const meta =
    row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
      ? (row.meta as { lastTestMessage?: unknown; lastTestOk?: unknown })
      : null;
  const lastTestOk = meta?.lastTestOk === true;
  const lastTestMessage =
    (typeof row.lastTestMessage === "string" && row.lastTestMessage) ||
    (typeof meta?.lastTestMessage === "string" && meta.lastTestMessage) ||
    row.lastError ||
    null;
  const storedStatus = asStatus(row.status);
  const status = storedStatus === "UNTESTED" && lastTestOk ? "CONNECTED" : storedStatus;
  try {
    const secret = row.plaintext ?? decryptJson<Record<string, string>>(row);
    return {
      provider,
      status,
      lastTestedAt,
      lastError: row.lastError,
      lastTestMessage,
      storage,
      fields: fieldsFromSecret(provider, secret, store),
    };
  } catch {
    return {
      provider,
      status: "ERROR",
      lastTestedAt,
      lastError: "Saved credentials could not be decrypted. Check ENCRYPTION_KEY.",
      lastTestMessage: "Saved credentials could not be decrypted. Check ENCRYPTION_KEY.",
      storage,
      fields: blankFields(provider, store),
    };
  }
}

function seal(secret: Record<string, string>): { ciphertext: string; iv: string; authTag: string; plaintext: Record<string, string> | null } {
  if (hasEncryptionKey()) {
    const encrypted = encryptJson(secret);
    return { ...encrypted, plaintext: null };
  }
  if (isDatabaseConfigured()) {
    throw new ConfigError("ENCRYPTION_KEY must be 64 hex characters. Generate one with: openssl rand -hex 32");
  }
  return { ciphertext: "", iv: "", authTag: "", plaintext: secret };
}

export async function listConnections(storeId: string): Promise<ConnectionPublic[]> {
  const store = await getStore(storeId);
  const fromDb = await useDb(async (db) => {
    const rows = await db.connection.findMany({ where: { storeId } });
    return PROVIDERS.map((provider) => {
      const row = rows.find((item) => item.provider === provider);
      if (!row) return emptyConnection(provider, store);
      return presentSecret(provider, store, row, "postgres");
    });
  });
  if (fromDb.hit) return fromDb.value;
  return PROVIDERS.map((provider) => {
    const row = memory().secrets.find((item) => item.storeId === storeId && item.provider === provider);
    if (!row) return emptyConnection(provider, store);
    return presentSecret(provider, store, row, "memory");
  });
}

export async function readProviderSecret(storeId: string, provider: Provider): Promise<Record<string, string> | null> {
  const fromDb = await useDb(async (db) => {
    const row = await db.connection.findUnique({ where: { storeId_provider: { storeId, provider } } });
    if (!row) return null;
    return decryptJson<Record<string, string>>(row);
  });
  if (fromDb.hit) return fromDb.value;
  const row = memory().secrets.find((item) => item.storeId === storeId && item.provider === provider);
  if (!row) return null;
  if (row.plaintext) return { ...row.plaintext };
  if (!row.ciphertext) return null;
  return decryptJson<Record<string, string>>(row);
}

export async function writeProviderSecret(
  storeId: string,
  provider: Provider,
  secret: Record<string, string>,
): Promise<StorageKind> {
  const sealed = seal(secret);
  const saved = await useDb(async (db) => {
    await db.connection.upsert({
      where: { storeId_provider: { storeId, provider } },
      create: {
        storeId,
        provider,
        ciphertext: sealed.ciphertext,
        iv: sealed.iv,
        authTag: sealed.authTag,
        status: "UNTESTED",
      },
      update: {
        ciphertext: sealed.ciphertext,
        iv: sealed.iv,
        authTag: sealed.authTag,
        lastError: null,
      },
    });
    return "postgres" as const;
  });
  if (saved.hit) return saved.value;
  const db = memory();
  const existing = db.secrets.find((item) => item.storeId === storeId && item.provider === provider);
  const next: MemorySecret = {
    id: existing?.id ?? newId("con"),
    storeId,
    provider,
    ciphertext: sealed.ciphertext,
    iv: sealed.iv,
    authTag: sealed.authTag,
    plaintext: sealed.plaintext,
    status: existing?.status ?? "UNTESTED",
    lastTestedAt: existing?.lastTestedAt ?? null,
    lastError: null,
    lastTestMessage: existing?.lastTestMessage ?? null,
    updatedAt: new Date().toISOString(),
  };
  if (existing) Object.assign(existing, next);
  else db.secrets.push(next);
  return "memory";
}

export async function markProviderTest(storeId: string, provider: Provider, ok: boolean, message: string) {
  const status: ConnectionStatus = ok ? "CONNECTED" : "ERROR";
  const tested = new Date();
  const text = clip(message, 500);
  const saved = await useDb(async (db) => {
    const existing = await db.connection.findUnique({ where: { storeId_provider: { storeId, provider } } });
    if (!existing) return false;
    const previousMeta =
      existing.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
        ? (existing.meta as Record<string, unknown>)
        : {};
    await db.connection.update({
      where: { id: existing.id },
      data: {
        status,
        lastTestedAt: tested,
        lastError: ok ? null : text,
        meta: { ...previousMeta, lastTestMessage: text, lastTestOk: ok },
      },
    });
    return true;
  });
  if (saved.hit) return;
  const row = memory().secrets.find((item) => item.storeId === storeId && item.provider === provider);
  if (!row) return;
  row.status = status;
  row.lastTestedAt = tested.toISOString();
  row.lastError = ok ? null : text;
  row.lastTestMessage = text;
}

function blankMcc(): MccPublic {
  return {
    status: "UNTESTED",
    lastTestedAt: null,
    lastError: null,
    storage: "none",
    managerAccountId: null,
    clientIdMasked: null,
    hasClientSecret: false,
    hasDeveloperToken: false,
    hasRefreshToken: false,
  };
}

function presentMcc(
  row: { ciphertext: string; iv: string; authTag: string; plaintext?: Record<string, string> | null; status: string; lastTestedAt: Date | string | null; lastError: string | null },
  storage: StorageKind,
): MccPublic {
  const lastTestedAt = row.lastTestedAt instanceof Date ? row.lastTestedAt.toISOString() : row.lastTestedAt;
  try {
    const secret = (row.plaintext ?? decryptJson<MccSecret>(row)) as MccSecret;
    return {
      status: asStatus(row.status),
      lastTestedAt,
      lastError: row.lastError,
      storage,
      managerAccountId: secret.managerAccountId || null,
      clientIdMasked: maskSecret(secret.clientId),
      hasClientSecret: Boolean(secret.clientSecret),
      hasDeveloperToken: Boolean(secret.developerToken),
      hasRefreshToken: Boolean(secret.refreshToken),
    };
  } catch {
    return {
      ...blankMcc(),
      status: "ERROR",
      storage,
      lastError: "Saved MCC credentials could not be decrypted. Check ENCRYPTION_KEY.",
      lastTestedAt,
    };
  }
}

const MCC_ID = "google_ads_mcc";

export async function getMcc(): Promise<MccPublic> {
  const fromDb = await useDb(async (db) => {
    const row = await db.sharedSecret.findUnique({ where: { id: MCC_ID } });
    if (!row) return blankMcc();
    return presentMcc(row, "postgres");
  });
  if (fromDb.hit) return fromDb.value;
  const row = memory().secrets.find((item) => item.id === MCC_ID);
  if (!row) return blankMcc();
  return presentMcc(row, "memory");
}

export async function readMccSecret(): Promise<MccSecret | null> {
  const fromDb = await useDb(async (db) => {
    const row = await db.sharedSecret.findUnique({ where: { id: MCC_ID } });
    if (!row) return null;
    return decryptJson<MccSecret>(row);
  });
  if (fromDb.hit) return fromDb.value;
  const row = memory().secrets.find((item) => item.id === MCC_ID);
  if (!row) return null;
  if (row.plaintext) return row.plaintext as MccSecret;
  if (!row.ciphertext) return null;
  return decryptJson<MccSecret>(row);
}

export async function writeMccSecret(secret: MccSecret): Promise<StorageKind> {
  const sealed = seal(secret as unknown as Record<string, string>);
  const saved = await useDb(async (db) => {
    await db.sharedSecret.upsert({
      where: { id: MCC_ID },
      create: {
        id: MCC_ID,
        ciphertext: sealed.ciphertext,
        iv: sealed.iv,
        authTag: sealed.authTag,
        status: "UNTESTED",
      },
      update: {
        ciphertext: sealed.ciphertext,
        iv: sealed.iv,
        authTag: sealed.authTag,
        lastError: null,
      },
    });
    return "postgres" as const;
  });
  if (saved.hit) return saved.value;
  const db = memory();
  const existing = db.secrets.find((item) => item.id === MCC_ID);
  const next: MemorySecret = {
    id: MCC_ID,
    storeId: null,
    provider: MCC_ID,
    ciphertext: sealed.ciphertext,
    iv: sealed.iv,
    authTag: sealed.authTag,
    plaintext: sealed.plaintext,
    status: existing?.status ?? "UNTESTED",
    lastTestedAt: existing?.lastTestedAt ?? null,
    lastError: null,
    lastTestMessage: existing?.lastTestMessage ?? null,
    updatedAt: new Date().toISOString(),
  };
  if (existing) Object.assign(existing, next);
  else db.secrets.push(next);
  return "memory";
}

export async function markMccTest(ok: boolean, message: string) {
  const status: ConnectionStatus = ok ? "CONNECTED" : "ERROR";
  const tested = new Date();
  const saved = await useDb(async (db) => {
    const existing = await db.sharedSecret.findUnique({ where: { id: MCC_ID } });
    if (!existing) return false;
    await db.sharedSecret.update({
      where: { id: MCC_ID },
      data: { status, lastTestedAt: tested, lastError: ok ? null : clip(message, 500) },
    });
    return true;
  });
  if (saved.hit) return;
  const row = memory().secrets.find((item) => item.id === MCC_ID);
  if (!row) return;
  row.status = status;
  row.lastTestedAt = tested.toISOString();
  row.lastError = ok ? null : clip(message, 500);
}
