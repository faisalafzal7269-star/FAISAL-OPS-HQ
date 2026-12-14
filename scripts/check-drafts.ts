import { buildDemoDataset } from "../src/lib/demo-data";
import { composeDraft, defaultFlags, resolveFlags, violatesBrandVoice, type DraftContext } from "../src/lib/drafter";
import { decryptString, encryptString } from "../src/lib/crypto";
import type { BrandKey, Language } from "../src/lib/types";

process.env.ENCRYPTION_KEY = "ab".repeat(32);

const sample = "store-token-should-roundtrip";
const encrypted = encryptString(sample);
if (decryptString(encrypted) !== sample) {
  throw new Error("Encryption roundtrip failed.");
}
if (encrypted.ciphertext.includes(sample)) {
  throw new Error("Ciphertext leaked the plaintext.");
}

const data = buildDemoDataset();
const brands = new Map(data.stores.map((store) => [store.id, store.brandKey]));

for (const ticket of data.tickets) {
  const brand = brands.get(ticket.storeId);
  const texts = [ticket.draftBody, ticket.draftTranslation].filter((value): value is string => Boolean(value));
  for (const text of texts) {
    if (/[€£$]\s?\d|asian sizing|made in china/i.test(text)) {
      throw new Error(`Draft leaked a forbidden phrase on ${ticket.id}`);
    }
    if (brand && brand !== "drenn" && violatesBrandVoice(text, brand, text === ticket.draftTranslation ? "EN" : ticket.draftLanguage)) {
      throw new Error(`Draft broke brand voice on ${ticket.id}`);
    }
  }
  if (brand === "drenn" && !ticket.draftBody.includes("Jamie")) {
    throw new Error(`Drenn draft is missing Jamie on ${ticket.id}`);
  }
  if (ticket.order.fulfillmentStatus === "IN_TRANSIT") {
    const guard = ticket.draftLanguage === "DE" ? "noch unterwegs" : ticket.draftLanguage === "ES" ? "en camino" : "still in transit";
    if (!ticket.draftBody.toLowerCase().includes(guard)) {
      throw new Error(`In-transit guard missing on ${ticket.id}`);
    }
  }
  if (
    ticket.storeId === "store_curvay" &&
    ticket.category === "size_return" &&
    ticket.order.fulfillmentStatus === "DELIVERED" &&
    ticket.status !== "resolved" &&
    ticket.status !== "waiting"
  ) {
    if (!ticket.draftBody.includes("110%")) throw new Error(`Size return is missing 110% on ${ticket.id}`);
  }
}

const languages: Language[] = ["EN", "DE", "ES"];
const brandKeys: BrandKey[] = ["curvay", "blank19", "custom"];
for (const brandKey of brandKeys) {
  for (const language of languages) {
    const ctx: DraftContext = {
      brandKey,
      storeName: "Sample",
      senderAlias: "hello@example.com",
      customerName: "Alex Example",
      orderNumber: "CV-10001",
      category: "size_return",
      fulfillmentStatus: "IN_TRANSIT",
      carrier: "Evri",
      chargebackRisk: "High",
    };
    const flags = defaultFlags({ ...ctx, language });
    flags.credit = true;
    flags.photos = true;
    flags.warmer = true;
    flags.reassure = true;
    const composed = composeDraft(ctx, flags);
    if (violatesBrandVoice(composed.draft, brandKey, language)) {
      throw new Error(`Composed ${brandKey} ${language} draft broke voice.`);
    }
    if (!composed.draft.includes("110%")) throw new Error(`Composed draft missing 110% (${brandKey} ${language}).`);
    const guard = language === "DE" ? "noch unterwegs" : language === "ES" ? "en camino" : "still in transit";
    if (!composed.draft.toLowerCase().includes(guard)) throw new Error(`Composed draft missing guard (${language}).`);
  }
}

const emily = data.tickets.find((ticket) => ticket.id === "tck_emily_transit");
if (!emily) throw new Error("Missing Emily ticket.");
const store = data.stores.find((item) => item.id === emily.storeId);
if (!store) throw new Error("Missing store.");
const ctx: DraftContext = {
  brandKey: store.brandKey,
  storeName: store.name,
  senderAlias: store.senderAlias,
  customerName: emily.customerName,
  orderNumber: emily.orderNumber,
  category: emily.category,
  fulfillmentStatus: emily.order.fulfillmentStatus,
  carrier: emily.order.carrier,
  chargebackRisk: emily.chargebackRisk,
};
const credited = resolveFlags({
  ctx,
  customerLanguage: emily.language,
  instruction: "Offer 110% store credit and mention Asian sizing and refund €40",
  applied: ["Offer 110% store credit"],
});
if (!credited.refused.includes("origin") || !credited.refused.includes("amount")) {
  throw new Error("Unsafe instructions were not refused.");
}
const rewritten = composeDraft(ctx, credited.flags);
if (/asian sizing|€|£\d/i.test(rewritten.draft) || !rewritten.draft.includes("110%") || !rewritten.draft.toLowerCase().includes("still in transit")) {
  throw new Error("Chip rewrite did not keep the in-transit credit rules.");
}

const names = data.stores.map((store) => store.name);
if (names.includes("Valden Atelier") || names.includes("Noa Paris") || names.length !== 3) {
  throw new Error(`Store roster is wrong: ${names.join(", ")}`);
}
const marcus = data.tickets.find((ticket) => ticket.id === "tck_marcus_hoodie");
const aaliyah = data.tickets.find((ticket) => ticket.id === "tck_aaliyah_transit");
if (!marcus || marcus.order.currency !== "USD" || marcus.draftBody.includes("110%") || !/exchange/i.test(marcus.draftBody)) {
  throw new Error("BLANK19 size ticket should be a USD exchange without 110% credit.");
}
if (
  !aaliyah ||
  aaliyah.order.currency !== "USD" ||
  !aaliyah.draftBody.toLowerCase().includes("still in transit") ||
  aaliyah.draftBody.includes("order stopped")
) {
  throw new Error("BLANK19 delivery ticket should warn that it is in transit without treating it as a cancellation.");
}
const expectedDomains: Record<string, string> = {
  store_curvay: "thecurvay.myshopify.com",
  store_drenn: "thedrenn-cnftwdyz.myshopify.com",
  store_blank19: "blank19-t3p1nd4r.myshopify.com",
};
for (const [id, domain] of Object.entries(expectedDomains)) {
  if (data.stores.find((store) => store.id === id)?.shopDomain !== domain) {
    throw new Error(`Shopify domain for ${id} should be ${domain}.`);
  }
}

console.log("Draft policy checks passed.");
