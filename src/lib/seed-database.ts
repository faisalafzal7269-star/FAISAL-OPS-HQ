import type { Prisma, PrismaClient } from "@prisma/client";
import { buildDemoDataset } from "./demo-data";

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
        adsCustomerId: store.adsCustomerId,
      },
      update: {
        name: store.name,
        slug: store.slug,
        brandKey: store.brandKey,
        senderAlias: store.senderAlias,
      },
    });
  }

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

export async function ensureDemoSeed(prisma: PrismaClient) {
  const existing = await prisma.store.findUnique({ where: { id: "store_curvay" } });
  if (!existing) await seedDatabase(prisma);
}
