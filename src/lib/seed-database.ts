import type { Prisma, PrismaClient } from "@prisma/client";
import { isDemoMode } from "./demo";
import { buildDemoDataset, defaultStores } from "./demo-data";

export async function seedDatabase(prisma: PrismaClient) {
  const data = buildDemoDataset();
  for (const store of data.stores) {
    await prisma.store.upsert({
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

  await prisma.store.deleteMany({
    where: {
      OR: [
        { id: { in: ["store_valden", "store_noa"] } },
        { slug: { in: ["valden-atelier", "noa-paris"] } },
        { brandKey: { in: ["valden", "noa"] } },
      ],
    },
  });

  for (const ticket of data.tickets) {
    const messageData = ticket.messages.map((message) => ({
      id: message.id,
      direction: message.direction,
      fromName: message.fromName,
      fromEmail: message.fromEmail,
      body: message.body,
      sentAt: new Date(message.sentAt),
      gmailId: message.gmailId,
    }));
    const base = {
      storeId: ticket.storeId,
      gmailThreadId: ticket.gmailThreadId,
      customerName: ticket.customerName,
      customerEmail: ticket.customerEmail,
      orderNumber: ticket.orderNumber,
      subject: ticket.subject,
      language: ticket.language,
      paymentMethod: ticket.paymentMethod,
      chargebackRisk: ticket.chargebackRisk,
      status: ticket.status,
      category: ticket.category,
      draftSubject: ticket.draftSubject,
      draftBody: ticket.draftBody,
      draftTranslation: ticket.draftTranslation,
      draftLanguage: ticket.draftLanguage,
      lastMessageAt: new Date(ticket.lastMessageAt),
      orderSnapshot: ticket.order as Prisma.InputJsonValue,
    };
    await prisma.message.deleteMany({ where: { ticketId: ticket.id } });
    await prisma.ticket.upsert({
      where: { id: ticket.id },
      create: {
        id: ticket.id,
        ...base,
        messages: { create: messageData },
      },
      update: {
        ...base,
        messages: { create: messageData },
      },
    });
  }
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

export async function ensureDemoSeed(prisma: PrismaClient) {
  if (!isDemoMode()) {
    await ensureStoreRows(prisma);
    await fillMissingShopDomains(prisma);
    return;
  }
  await prisma.store.deleteMany({
    where: {
      OR: [
        { id: { in: ["store_valden", "store_noa"] } },
        { slug: { in: ["valden-atelier", "noa-paris"] } },
        { brandKey: { in: ["valden", "noa"] } },
      ],
    },
  });
  const curvay = await prisma.store.findUnique({ where: { id: "store_curvay" } });
  const blank19 = await prisma.store.findUnique({ where: { id: "store_blank19" } });
  if (!curvay || !blank19) await seedDatabase(prisma);
  await fillMissingShopDomains(prisma);
}
