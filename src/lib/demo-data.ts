import { composeDraft, defaultFlags, type DraftContext } from "./drafter";
import { hoursAgo, replySubject } from "./format";
import type { MessageDTO, OrderSnapshot, StoreDTO, TicketRecord } from "./types";

export function defaultStores(): StoreDTO[] {
  return [
    {
      id: "store_curvay",
      name: "Curvay",
      slug: "curvay",
      brandKey: "curvay",
      senderAlias: "hello@curvay.co.uk",
      website: "curvay.com",
      currency: "EUR",
      shopDomain: "thecurvay.myshopify.com",
      adsCustomerId: "851-674-0894",
    },
    {
      id: "store_drenn",
      name: "The Drenn",
      slug: "the-drenn",
      brandKey: "drenn",
      senderAlias: "hello@thedrenn.co.uk",
      website: "thedrenn.co.uk",
      currency: "GBP",
      shopDomain: "thedrenn-cnftwdyz.myshopify.com",
      adsCustomerId: "743-830-8445",
    },
    {
      id: "store_blank19",
      name: "BLANK19",
      slug: "blank19",
      brandKey: "blank19",
      senderAlias: "hello@blank19.com",
      website: "blank19.com",
      currency: "USD",
      shopDomain: "blank19-t3p1nd4r.myshopify.com",
      adsCustomerId: "948-725-8370",
    },
  ];
}

function policyDraft(ctx: DraftContext, language: TicketRecord["language"]) {
  const flags = defaultFlags({
    brandKey: ctx.brandKey,
    category: ctx.category,
    fulfillmentStatus: ctx.fulfillmentStatus,
    chargebackRisk: ctx.chargebackRisk,
    language,
  });
  return composeDraft(ctx, flags);
}

type SeedInput = {
  id: string;
  storeId: string;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  subject: string;
  language: TicketRecord["language"];
  paymentMethod: string;
  chargebackRisk: TicketRecord["chargebackRisk"];
  status: TicketRecord["status"];
  category: string;
  lastMessageAt: string;
  order: OrderSnapshot;
  messages: Array<Omit<MessageDTO, "gmailId">>;
  custom?: { body: string; translation: string | null; language: TicketRecord["language"] };
};

function finish(seed: SeedInput, store: StoreDTO): TicketRecord {
  const ctx: DraftContext = {
    brandKey: store.brandKey,
    storeName: store.name,
    senderAlias: store.senderAlias,
    customerName: seed.customerName,
    orderNumber: seed.orderNumber,
    category: seed.category,
    fulfillmentStatus: seed.order.fulfillmentStatus,
    carrier: seed.order.carrier,
    chargebackRisk: seed.chargebackRisk,
  };
  const composed = seed.custom
    ? { draft: seed.custom.body, translation: seed.custom.translation, language: seed.custom.language }
    : policyDraft(ctx, seed.language);
  return {
    id: seed.id,
    storeId: seed.storeId,
    gmailThreadId: null,
    customerName: seed.customerName,
    customerEmail: seed.customerEmail,
    orderNumber: seed.orderNumber,
    subject: seed.subject,
    language: seed.language,
    paymentMethod: seed.paymentMethod,
    chargebackRisk: seed.chargebackRisk,
    status: seed.status,
    category: seed.category,
    draftSubject: replySubject(seed.subject),
    draftBody: composed.draft,
    draftTranslation: composed.translation,
    draftLanguage: composed.language,
    lastMessageAt: seed.lastMessageAt,
    updatedAt: seed.lastMessageAt,
    order: seed.order,
    messages: seed.messages.map((message) => ({ ...message, gmailId: null })),
  };
}

export function buildDemoDataset(): { stores: StoreDTO[]; tickets: TicketRecord[] } {
  const stores = defaultStores();
  const curvay = stores.find((store) => store.id === "store_curvay")!;
  const drenn = stores.find((store) => store.id === "store_drenn")!;
  const blank19 = stores.find((store) => store.id === "store_blank19")!;

  const lenaAt = hoursAgo(5);
  const martaAt = hoursAgo(0.4);
  const emilyAt = hoursAgo(2);
  const hannahIn = hoursAgo(26);
  const hannahOut = hoursAgo(22);
  const priyaIn = hoursAgo(96);
  const priyaOut = hoursAgo(90);
  const priyaThanks = hoursAgo(70);
  const sophieAt = hoursAgo(3);
  const oliverAt = hoursAgo(0.7);
  const marcusAt = hoursAgo(1.2);
  const aaliyahAt = hoursAgo(0.5);

  const tickets: TicketRecord[] = [
    finish(
      {
        id: "tck_lena_size",
        storeId: curvay.id,
        customerName: "Lena Hoffmann",
        customerEmail: "lena.hoffmann@example.com",
        orderNumber: "CV-10482",
        subject: "Größe passt nicht – Bestellung CV-10482",
        language: "DE",
        paymentMethod: "Shopify Payments",
        chargebackRisk: "Medium",
        status: "return_request",
        category: "size_return",
        lastMessageAt: lenaAt,
        order: {
          orderNumber: "CV-10482",
          orderedAt: hoursAgo(24 * 9),
          total: "54.00",
          currency: "EUR",
          paymentGateway: "Shopify Payments",
          financialStatus: "PAID",
          fulfillmentStatus: "DELIVERED",
          carrier: "DHL",
          trackingNumber: "DEMO10482",
          trackingUrl: "https://www.dhl.com/gb-en/home/tracking.html?tracking-id=DEMO10482",
          lineItems: [{ title: "Sculpt Knit Dress", variant: "Size M / Black", quantity: 1, price: "54.00" }],
          riskNotes: [
            "Delivered size return. Curvay offers 110% store credit as a percentage only — do not type a euro amount.",
            "Reply in German. The English preview stays in the composer and is not sent.",
          ],
        },
        messages: [
          {
            id: "msg_lena_1",
            direction: "inbound",
            fromName: "Lena Hoffmann",
            fromEmail: "lena.hoffmann@example.com",
            sentAt: lenaAt,
            body: "Guten Tag,\n\ndie Größe des Kleides aus Bestellung CV-10482 passt leider nicht. Es ist zu klein. Ich möchte es zurückgeben.\n\nKönnen Sie mir sagen, wie die Rücksendung funktioniert?\n\nViele Grüße\nLena Hoffmann",
          },
        ],
      },
      curvay,
    ),
    finish(
      {
        id: "tck_marta_quality",
        storeId: curvay.id,
        customerName: "Marta Ruiz",
        customerEmail: "marta.ruiz@example.com",
        orderNumber: "CV-10510",
        subject: "Costura descosida en el vestido",
        language: "ES",
        paymentMethod: "Klarna",
        chargebackRisk: "High",
        status: "urgent",
        category: "quality",
        lastMessageAt: martaAt,
        order: {
          orderNumber: "CV-10510",
          orderedAt: hoursAgo(24 * 6),
          total: "48.00",
          currency: "EUR",
          paymentGateway: "Klarna",
          financialStatus: "PAID",
          fulfillmentStatus: "DELIVERED",
          carrier: "DHL",
          trackingNumber: "DEMO10510",
          trackingUrl: "https://www.dhl.com/gb-en/home/tracking.html?tracking-id=DEMO10510",
          lineItems: [{ title: "Soft Tailored Blazer", variant: "Size S / Stone", quantity: 1, price: "48.00" }],
          riskNotes: [
            "Quality complaint paid with Klarna. Ask for photos before offering a remedy.",
            "High dispute risk. A vague reply can be escalated in the Klarna app.",
          ],
        },
        messages: [
          {
            id: "msg_marta_1",
            direction: "inbound",
            fromName: "Marta Ruiz",
            fromEmail: "marta.ruiz@example.com",
            sentAt: martaAt,
            body: "Hola,\n\nel vestido del pedido CV-10510 ha llegado con la costura descosida. No es aceptable.\n\nSi no me dais una solución hoy, lo reclamaré en Klarna.\n\nMarta Ruiz",
          },
        ],
      },
      curvay,
    ),
    finish(
      {
        id: "tck_emily_transit",
        storeId: curvay.id,
        customerName: "Emily Clarke",
        customerEmail: "emily.clarke@example.com",
        orderNumber: "CV-10421",
        subject: "Please cancel order CV-10421",
        language: "EN",
        paymentMethod: "PayPal",
        chargebackRisk: "High",
        status: "needs_reply",
        category: "in_transit_cancel",
        lastMessageAt: emilyAt,
        order: {
          orderNumber: "CV-10421",
          orderedAt: hoursAgo(24 * 4),
          total: "62.00",
          currency: "GBP",
          paymentGateway: "PayPal",
          financialStatus: "PAID",
          fulfillmentStatus: "IN_TRANSIT",
          carrier: "Evri",
          trackingNumber: "DEMO10421",
          trackingUrl: "https://www.evri.com/track/parcel/DEMO10421",
          lineItems: [{ title: "Everyday Column Dress", variant: "Size L / Navy", quantity: 1, price: "62.00" }],
          riskNotes: [
            "PayPal payment and the parcel is still in transit. Do not treat this as a delivered return.",
            "High chargeback risk if the reply sends return instructions before delivery.",
          ],
        },
        messages: [
          {
            id: "msg_emily_1",
            direction: "inbound",
            fromName: "Emily Clarke",
            fromEmail: "emily.clarke@example.com",
            sentAt: emilyAt,
            body: "Hello,\n\nplease cancel order CV-10421. I have changed my mind and I do not want the dress anymore.\n\nIt still shows as in transit. If you cannot stop it today I will open a PayPal case.\n\nThanks,\nEmily Clarke",
          },
        ],
      },
      curvay,
    ),
    finish(
      {
        id: "tck_hannah_waiting",
        storeId: curvay.id,
        customerName: "Hannah Brooks",
        customerEmail: "hannah.brooks@example.com",
        orderNumber: "CV-10388",
        subject: "Mark on the hem",
        language: "EN",
        paymentMethod: "Shopify Payments",
        chargebackRisk: "Low",
        status: "waiting",
        category: "quality",
        lastMessageAt: hannahOut,
        custom: {
          language: "EN",
          translation: null,
          body: "Hello Hannah,\n\nWe are just checking whether you were able to send the photos of the hem and the label for order CV-10388. Once we have them, we will review it and write straight back.\n\nKind regards,\nCurvay Customer Care\nhello@curvay.co.uk",
        },
        order: {
          orderNumber: "CV-10388",
          orderedAt: hoursAgo(24 * 14),
          total: "39.00",
          currency: "GBP",
          paymentGateway: "Shopify Payments",
          financialStatus: "PARTIALLY_REFUNDED",
          fulfillmentStatus: "DELIVERED",
          carrier: "Royal Mail",
          trackingNumber: "DEMO10388",
          trackingUrl: "https://www.royalmail.com/track-your-item#/tracking-results/DEMO10388",
          lineItems: [{ title: "Ribbed Midi Skirt", variant: "Size 10 / Ivory", quantity: 1, price: "39.00" }],
          riskNotes: [
            "Waiting on photos. A partial refund is already recorded — do not promise another amount in the reply.",
          ],
        },
        messages: [
          {
            id: "msg_hannah_1",
            direction: "inbound",
            fromName: "Hannah Brooks",
            fromEmail: "hannah.brooks@example.com",
            sentAt: hannahIn,
            body: "Hello,\n\nthere is a mark on the hem of the skirt from order CV-10388. Can you help?\n\nHannah",
          },
          {
            id: "msg_hannah_2",
            direction: "outbound",
            fromName: "Curvay",
            fromEmail: "hello@curvay.co.uk",
            sentAt: hannahOut,
            body: "Hello Hannah,\n\nThank you for writing to us about order CV-10388. Please reply with clear photos of the item, including the mark on the hem and the label, so we can review it properly.\n\nKind regards,\nCurvay Customer Care",
          },
        ],
      },
      curvay,
    ),
    finish(
      {
        id: "tck_priya_resolved",
        storeId: curvay.id,
        customerName: "Priya Shah",
        customerEmail: "priya.shah@example.com",
        orderNumber: "CV-10210",
        subject: "Return received — thank you",
        language: "EN",
        paymentMethod: "Shopify Payments",
        chargebackRisk: "Low",
        status: "resolved",
        category: "size_return",
        lastMessageAt: priyaThanks,
        custom: {
          language: "EN",
          translation: null,
          body: "Hello Priya,\n\nThank you for confirming everything is settled on order CV-10210. We are glad we could help.\n\nKind regards,\nCurvay Customer Care\nhello@curvay.co.uk",
        },
        order: {
          orderNumber: "CV-10210",
          orderedAt: hoursAgo(24 * 21),
          total: "58.00",
          currency: "GBP",
          paymentGateway: "Shopify Payments",
          financialStatus: "PAID",
          fulfillmentStatus: "DELIVERED",
          carrier: "Evri",
          trackingNumber: "DEMO10210",
          trackingUrl: "https://www.evri.com/track/parcel/DEMO10210",
          lineItems: [{ title: "Tailored Wide Trouser", variant: "Size 12 / Chocolate", quantity: 1, price: "58.00" }],
          riskNotes: ["Resolved. 110% store credit was the outcome. No further refund is due."],
        },
        messages: [
          {
            id: "msg_priya_1",
            direction: "inbound",
            fromName: "Priya Shah",
            fromEmail: "priya.shah@example.com",
            sentAt: priyaIn,
            body: "Hi,\n\nthe trousers from CV-10210 are too big. How do I send them back?\n\nPriya",
          },
          {
            id: "msg_priya_2",
            direction: "outbound",
            fromName: "Curvay",
            fromEmail: "hello@curvay.co.uk",
            sentAt: priyaOut,
            body: "Hello Priya,\n\nThank you for writing to us about order CV-10210. We are sorry the size was not right. Once the return reaches us and has been checked, we will add 110% store credit to your account.\n\nKind regards,\nCurvay Customer Care",
          },
          {
            id: "msg_priya_3",
            direction: "inbound",
            fromName: "Priya Shah",
            fromEmail: "priya.shah@example.com",
            sentAt: priyaThanks,
            body: "Thanks, the credit has shown up. All sorted.\n\nPriya",
          },
        ],
      },
      curvay,
    ),
    finish(
      {
        id: "tck_sophie_delivery",
        storeId: drenn.id,
        customerName: "Sophie Bennett",
        customerEmail: "sophie.bennett@example.com",
        orderNumber: "DR-22014",
        subject: "Where is my order?",
        language: "EN",
        paymentMethod: "Shopify Payments",
        chargebackRisk: "Medium",
        status: "needs_reply",
        category: "delivery",
        lastMessageAt: sophieAt,
        order: {
          orderNumber: "DR-22014",
          orderedAt: hoursAgo(24 * 8),
          total: "78.00",
          currency: "GBP",
          paymentGateway: "Shopify Payments",
          financialStatus: "PAID",
          fulfillmentStatus: "IN_TRANSIT",
          carrier: "Royal Mail",
          trackingNumber: "DEMO22014",
          trackingUrl: "https://www.royalmail.com/track-your-item#/tracking-results/DEMO22014",
          lineItems: [{ title: "Merino Crew", variant: "Size M / Forest", quantity: 1, price: "78.00" }],
          riskNotes: [
            "In transit. Reassure her and keep watching tracking. Do not suggest she open a dispute.",
            "Jamie replies from hello@thedrenn.co.uk.",
          ],
        },
        messages: [
          {
            id: "msg_sophie_1",
            direction: "inbound",
            fromName: "Sophie Bennett",
            fromEmail: "sophie.bennett@example.com",
            sentAt: sophieAt,
            body: "Hi,\n\nwhere is order DR-22014? It has been moving for days and I am worried it is lost.\n\nI do not want to open a dispute, but I need to know someone is actually looking at this.\n\nSophie Bennett",
          },
        ],
      },
      drenn,
    ),
    finish(
      {
        id: "tck_oliver_cancel",
        storeId: drenn.id,
        customerName: "Oliver Grant",
        customerEmail: "oliver.grant@example.com",
        orderNumber: "DR-21980",
        subject: "Cancel this order now",
        language: "EN",
        paymentMethod: "PayPal",
        chargebackRisk: "High",
        status: "urgent",
        category: "cancellation",
        lastMessageAt: oliverAt,
        order: {
          orderNumber: "DR-21980",
          orderedAt: hoursAgo(20),
          total: "96.00",
          currency: "GBP",
          paymentGateway: "PayPal",
          financialStatus: "PAID",
          fulfillmentStatus: "UNFULFILLED",
          carrier: null,
          trackingNumber: null,
          trackingUrl: null,
          lineItems: [{ title: "Wool Overshirt", variant: "Size L / Camel", quantity: 1, price: "96.00" }],
          riskNotes: [
            "Unfulfilled, so it can still be cancelled before dispatch.",
            "He has threatened a PayPal dispute. Confirm the cancellation and ask him to hold the case while it processes.",
          ],
        },
        messages: [
          {
            id: "msg_oliver_1",
            direction: "inbound",
            fromName: "Oliver Grant",
            fromEmail: "oliver.grant@example.com",
            sentAt: oliverAt,
            body: "Cancel order DR-21980 now.\n\nIf this ships I will open a PayPal dispute today. I do not want the overshirt anymore.\n\nOliver Grant",
          },
        ],
      },
      drenn,
    ),
    finish(
      {
        id: "tck_marcus_hoodie",
        storeId: blank19.id,
        customerName: "Marcus Reed",
        customerEmail: "marcus.reed@example.com",
        orderNumber: "BL-4418",
        subject: "Hoodie fits small — BL-4418",
        language: "EN",
        paymentMethod: "Shopify Payments",
        chargebackRisk: "Medium",
        status: "return_request",
        category: "size_return",
        lastMessageAt: marcusAt,
        order: {
          orderNumber: "BL-4418",
          orderedAt: hoursAgo(24 * 6),
          total: "78.00",
          currency: "USD",
          paymentGateway: "Shopify Payments",
          financialStatus: "PAID",
          fulfillmentStatus: "DELIVERED",
          carrier: "USPS",
          trackingNumber: "DEMO4418",
          trackingUrl: "https://tools.usps.com/go/TrackConfirmAction?tLabels=DEMO4418",
          lineItems: [{ title: "Box Logo Heavyweight Hoodie", variant: "Size L / Black", quantity: 1, price: "78.00" }],
          riskNotes: [
            "Delivered size exchange on BLANK19. Offer another size, not Curvay’s 110% store credit.",
            "Keep the reply in USD and do not quote a new charge.",
          ],
        },
        messages: [
          {
            id: "msg_marcus_1",
            direction: "inbound",
            fromName: "Marcus Reed",
            fromEmail: "marcus.reed@example.com",
            sentAt: marcusAt,
            body: "Hey,\n\nthe Box Logo hoodie from BL-4418 just landed and the L is tight across the chest. I need an XL.\n\nCan you swap it?\n\nMarcus Reed",
          },
        ],
      },
      blank19,
    ),
    finish(
      {
        id: "tck_aaliyah_transit",
        storeId: blank19.id,
        customerName: "Aaliyah Brooks",
        customerEmail: "aaliyah.brooks@example.com",
        orderNumber: "BL-4382",
        subject: "Tee still not here",
        language: "EN",
        paymentMethod: "PayPal",
        chargebackRisk: "High",
        status: "needs_reply",
        category: "delivery",
        lastMessageAt: aaliyahAt,
        order: {
          orderNumber: "BL-4382",
          orderedAt: hoursAgo(24 * 5),
          total: "42.00",
          currency: "USD",
          paymentGateway: "PayPal",
          financialStatus: "PAID",
          fulfillmentStatus: "IN_TRANSIT",
          carrier: "UPS",
          trackingNumber: "DEMO4382",
          trackingUrl: "https://www.ups.com/track?tracknum=DEMO4382",
          lineItems: [{ title: "Archive Graphic Tee", variant: "Size M / White", quantity: 1, price: "42.00" }],
          riskNotes: [
            "PayPal and still in transit. Do not start a return or quote a refund amount.",
            "BLANK19 orders are USD. Shopify admin is blank19-t3p1nd4r.myshopify.com.",
          ],
        },
        messages: [
          {
            id: "msg_aaliyah_1",
            direction: "inbound",
            fromName: "Aaliyah Brooks",
            fromEmail: "aaliyah.brooks@example.com",
            sentAt: aaliyahAt,
            body: "Hi,\n\norder BL-4382 has said in transit for days and the tee still is not here.\n\nIf it does not move today I am opening a PayPal case.\n\nAaliyah Brooks",
          },
        ],
      },
      blank19,
    ),
  ];

  return { stores, tickets };
}

let cached: { stores: StoreDTO[]; tickets: TicketRecord[] } | null = null;

export function getDemoDataset(): { stores: StoreDTO[]; tickets: TicketRecord[] } {
  if (!cached) cached = buildDemoDataset();
  return cached;
}
