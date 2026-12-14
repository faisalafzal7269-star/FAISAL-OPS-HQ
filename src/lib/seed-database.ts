import type { PrismaClient } from "@prisma/client";
import { blockCredentialTables } from "./credential-guard";
import { isDemoMode } from "./demo";
import { buildDemoDataset, defaultStores } from "./demo-data";

const APP_COLUMNS = [
  `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailHistoryId" TEXT`,
  `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailPageToken" TEXT`,
  `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailSyncedAt" TIMESTAMP(3)`,
  `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailSyncError" TEXT`,
  `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "snippet" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "unread" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "Ticket" ADD COLUMN IF NOT EXISTS "labels" JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "rfcMessageId" TEXT`,
  `ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "attachments" JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "gmailSyncLockedAt" TIMESTAMP(3)`,
  `CREATE TABLE IF NOT EXISTS "UploadJob" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "sheetUrl" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'New',
    "activity" JSONB NOT NULL DEFAULT '[]',
    "results" JSONB NOT NULL DEFAULT '[]',
    "questions" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UploadJob_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "UploadJob_status_createdAt_idx" ON "UploadJob"("status", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS "TechnicianMessage" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicianMessage_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "TechnicianMessage_storeId_createdAt_idx" ON "TechnicianMessage"("storeId", "createdAt")`,
  `CREATE TABLE IF NOT EXISTS "TechnicianProposal" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "diff" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "result" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicianProposal_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "TechnicianProposal_storeId_status_idx" ON "TechnicianProposal"("storeId", "status")`,
  `CREATE TABLE IF NOT EXISTS "DisputeDraft" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "disputeId" TEXT NOT NULL,
    "orderName" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "tracking" JSONB NOT NULL,
    "caseNote" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DisputeDraft_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "DisputeDraft_storeId_disputeId_key" ON "DisputeDraft"("storeId", "disputeId")`,
];

let columnsReady = false;

/** Add inbox columns the Prisma client selects. Does not read or write credentials. */
export async function ensureAppColumns(prisma: PrismaClient) {
  if (columnsReady) return;
  for (const sql of APP_COLUMNS) {
    await prisma.$executeRawUnsafe(sql);
  }
  columnsReady = true;
}

export async function seedDatabase(prisma: PrismaClient) {
  const db = blockCredentialTables(prisma);
  const data = buildDemoDataset();
  for (const store of data.stores) {
    await db.store.upsert({
      where: { id: store.id },
      create: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        brandKey: store.brandKey,
        senderAlias: store.senderAlias,
        website: store.website,
        currency: store.currency,
        shopDomain: store.shopDomain,
        adsCustomerId: store.adsCustomerId,
      },
      update: {
        name: store.name,
        slug: store.slug,
        brandKey: store.brandKey,
        senderAlias: store.senderAlias,
        website: store.website,
        currency: store.currency,
        shopDomain: store.shopDomain,
      },
    });
  }

  await db.store.deleteMany({
    where: {
      OR: [
        { id: { in: ["store_valden", "store_noa"] } },
        { slug: { in: ["valden-atelier", "noa-paris"] } },
        { brandKey: { in: ["valden", "noa"] } },
      ],
    },
  });

}

/** Create any missing brand row. Does not write tickets or delete stores. */
async function ensureStoreRows(prisma: PrismaClient) {
  for (const store of defaultStores()) {
    const existing = await prisma.store.findUnique({ where: { id: store.id } });
    if (existing) continue;
    await prisma.store.create({
      data: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        brandKey: store.brandKey,
        senderAlias: store.senderAlias,
        website: store.website,
        currency: store.currency,
        shopDomain: store.shopDomain,
        adsCustomerId: store.adsCustomerId,
      },
    });
  }
}

const blank19AliasFilled = new Set<string>();

function blank19SenderAlias(): string {
  return defaultStores().find((store) => store.id === "store_blank19")?.senderAlias || "hello@blank19.com";
}

/** Set the BLANK19 store sender when the column is empty. Does not rewrite the Gmail secret. */
async function fillBlank19GmailAlias(prisma: PrismaClient) {
  const alias = blank19SenderAlias();
  const stores = await prisma.store.findMany({
    where: { OR: [{ id: "store_blank19" }, { brandKey: "blank19" }] },
    select: { id: true, senderAlias: true },
  });
  for (const store of stores) {
    if (blank19AliasFilled.has(store.id)) continue;
    if (!store.senderAlias.trim()) {
      await prisma.store.update({ where: { id: store.id }, data: { senderAlias: alias } });
    }
    blank19AliasFilled.add(store.id);
  }
}

const CHILD_ADS_IDS: Record<string, string> = {
  store_curvay: "851-674-0894",
  store_drenn: "743-830-8445",
  store_blank19: "948-725-8370",
};

async function correctCurvayCurrency(prisma: PrismaClient) {
  await prisma.store.updateMany({
    where: { id: "store_curvay", currency: "GBP" },
    data: { currency: "EUR" },
  });
}

/** Fill the published Google Ads child ids when a store has none. Does not touch secrets. */
async function fillAdsCustomerIds(prisma: PrismaClient) {
  for (const [id, adsCustomerId] of Object.entries(CHILD_ADS_IDS)) {
    await prisma.store.updateMany({
      where: { id, OR: [{ adsCustomerId: null }, { adsCustomerId: "" }] },
      data: { adsCustomerId },
    });
  }
}

/** Set the known myshopify domain only when the row has none. Does not touch tickets. */
async function fillMissingShopDomains(prisma: PrismaClient) {
  for (const store of defaultStores()) {
    if (!store.shopDomain) continue;
    await prisma.store.updateMany({
      where: { id: store.id, OR: [{ shopDomain: null }, { shopDomain: "" }] },
      data: { shopDomain: store.shopDomain },
    });
  }
}

/** Remove sample inbox rows so they cannot come back on the next boot. */
export async function purgeSampleTickets(prisma: PrismaClient) {
  const db = blockCredentialTables(prisma);
  await db.ticket.deleteMany({
    where: {
      OR: [
        { customerEmail: { endsWith: "@example.com", mode: "insensitive" } },
        { orderNumber: { startsWith: "DEMO", mode: "insensitive" } },
        { id: { in: ["tck_lena_size", "tck_marta_quality", "tck_emily_transit", "tck_hannah_photos", "tck_priya_resolved", "tck_sophie_delivery", "tck_oliver_size", "tck_marcus_hoodie", "tck_aaliyah_transit"] } },
      ],
    },
  });
}

export async function ensureDemoSeed(prisma: PrismaClient) {
  await ensureAppColumns(prisma);
  const db = blockCredentialTables(prisma);
  await purgeSampleTickets(db);
  if (!isDemoMode()) {
    await ensureStoreRows(db);
    await fillMissingShopDomains(db);
    await fillAdsCustomerIds(db);
    await correctCurvayCurrency(db);
    await fillBlank19GmailAlias(db);
    return;
  }
  await db.store.deleteMany({
    where: {
      OR: [
        { id: { in: ["store_valden", "store_noa"] } },
        { slug: { in: ["valden-atelier", "noa-paris"] } },
        { brandKey: { in: ["valden", "noa"] } },
      ],
    },
  });
  const curvay = await db.store.findUnique({ where: { id: "store_curvay" } });
  const blank19 = await db.store.findUnique({ where: { id: "store_blank19" } });
  if (!curvay || !blank19) await seedDatabase(db);
  await fillMissingShopDomains(db);
  await fillAdsCustomerIds(db);
  await correctCurvayCurrency(db);
  await fillBlank19GmailAlias(db);
}
