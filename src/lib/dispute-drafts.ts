import { getPrisma } from "./prisma";
import { ensureAppColumns } from "./seed-database";

export const DISPUTE_EVIDENCE_SCOPES = [
  "read_shopify_payments_dispute_evidences",
  "write_shopify_payments_dispute_evidences",
] as const;

export type DraftFields = Record<string, string>;

export type DraftTracking = {
  number: string;
  url: string;
  status: string;
  delivered: boolean;
  events: Array<{ at: string; status: string }>;
};

export type DisputeDraftRecord = {
  id: string;
  storeId: string;
  disputeId: string;
  orderName: string;
  fields: DraftFields;
  tracking: DraftTracking;
  caseNote: string;
};

type Starter = DisputeDraftRecord;

const DR1166_TRACKING = "https://thedrenn.co.uk/apps/17TRACK?nums=EQKPT8613431460YQ";
const DR1317_TRACKING = "https://thedrenn.co.uk/apps/17TRACK?nums=YT2633200708915704";
const CR1348_TRACKING = "https://www.curvay.co.uk/apps/17TRACK?nums=SF6049123423815";

const STARTERS: Starter[] = [
  {
    id: "draft_dr1166",
    storeId: "store_drenn",
    disputeId: "gid://shopify/ShopifyPaymentsDispute/16344973649",
    orderName: "#DR1166",
    caseNote: "Strong. Delivered 12 Dec 2026 12:25 UTC, and her 14 Dec email about the quality shows she has the item. This draft is stored in HQ only.",
    tracking: {
      number: "EQKPT8613431460YQ",
      url: DR1166_TRACKING,
      status: "DELIVERED",
      delivered: true,
      events: [
        { at: "2026-11-19T03:58:10Z", status: "CONFIRMED" },
        { at: "2026-11-23T17:38:05Z", status: "IN_TRANSIT" },
        { at: "2026-12-12T12:25:00Z", status: "DELIVERED" },
      ],
    },
    fields: {
      customerFirstName: "Polly",
      customerLastName: "Millen",
      customerEmailAddress: "pollie70@hotmail.com",
      productDescription:
        "Men's Oversized Tracksuit Set – Hooded Sweatshirt and Jogger Pants, Black / XL. Quantity 1. Order #DR1166 was placed on 18 November 2026 and paid in full, £34.95.",
      accessActivityLog:
        "The order was placed from IP 143.159.251.13. That IP geolocates to Battle, East Sussex, United Kingdom, within 1 mile of the shipping address. Billing and shipping are the same address: Polly Millen, 5 Prospect Cottages, Caldbec Hill, Battle, England, TN33 0JR, United Kingdom. Shopify's risk score is 0.1. The payment was a local payment method, so card AVS and CVV results are not available. There was one successful payment.",
      cancellationPolicyDisclosure: "A cancellation was requested only after the order had already been dispatched.",
      cancellationRebuttal:
        "On 29 November 2026 at 07:08 UTC, Polly Lewis (pollie70@hotmail.com) asked to cancel order #DR1166. We replied on 30 November 2026 at 08:00 UTC that the parcel was already in transit and could not be cancelled. On 8 December 2026 at 15:52 UTC we replied again that it was in transit, that it had been released at LGW on 6 December, and that delivery was expected in about 3 to 4 days. On 11 December 2026 at 09:16 UTC she asked again to cancel because it had not arrived by 10 December. We replied the same day at 18:16 UTC that it was at the local depot and could not be cancelled, and we sent the tracking page " +
        DR1166_TRACKING +
        ".",
      refundPolicyDisclosure:
        "Returns are accepted for 30 days. The policy is at https://thedrenn.co.uk/policies/refund-policy. The customer has not started a return.",
      refundRefusalExplanation:
        "We are not refusing a return. No return has been opened. The dispute reason is goods not received. On 14 December 2026 at 10:53 UK time she emailed hello@thedrenn.co.uk with the subject Return. She wrote that the quality of the item was absolutely awful and asked to return it for a refund. That email is after the 12 December delivery scan and shows she received the goods.",
      uncategorizedText:
        "Order #DR1166 is an inquiry for goods not received. The goods were delivered.\n\n" +
        "Fulfillment: tracking number EQKPT8613431460YQ. Store tracking page: " +
        DR1166_TRACKING +
        ".\n" +
        "19 November 2026, 03:58 UTC: confirmed.\n" +
        "23 November 2026, 17:38 UTC: in transit.\n" +
        "12 December 2026, 12:25 UTC: delivered.\n\n" +
        "Billing and shipping match: Polly Millen, 5 Prospect Cottages, Caldbec Hill, Battle, England, TN33 0JR, United Kingdom. The checkout IP 143.159.251.13 geolocates to Battle, within 1 mile of that address. Risk score 0.1.\n\n" +
        "Customer communication with hello@thedrenn.co.uk:\n" +
        "29 November 2026, 07:08 UTC: she asked to cancel. The order had already been dispatched.\n" +
        "30 November 2026, 08:00 UTC: we replied that the parcel was already in transit and could not be cancelled.\n" +
        "8 December 2026, 15:52 UTC: we replied with the transit update (released at LGW on 6 December, delivery expected in about 3 to 4 days).\n" +
        "11 December 2026, 09:16 UTC: she asked again to cancel because it had not arrived by 10 December.\n" +
        "11 December 2026, 18:16 UTC: we replied that it was at the local depot, could not be cancelled, and sent " +
        DR1166_TRACKING +
        ".\n" +
        "14 December 2026, 10:53 UK time: she replied with the subject Return and complained about the quality of the item, asking to return it for a refund. That message shows she has the tracksuit.\n\n" +
        "Product: Men's Oversized Tracksuit Set – Hooded Sweatshirt and Jogger Pants, Black / XL, £34.95.\n" +
        "Refund policy: 30-day returns at https://thedrenn.co.uk/policies/refund-policy. She has not started a return.",
    },
  },
  {
    id: "draft_dr1317",
    storeId: "store_drenn",
    disputeId: "gid://shopify/ShopifyPaymentsDispute/16331080017",
    orderName: "#DR1317",
    caseNote:
      "Weak. The carrier status is still in transit. There is no delivery scan. On 14 December 2026 she wrote that she has not received the order. This draft records the real tracking and does not say the parcel was delivered. It is stored in HQ only.",
    tracking: {
      number: "YT2633200708915704",
      url: DR1317_TRACKING,
      status: "IN_TRANSIT",
      delivered: false,
      events: [
        { at: "2026-11-28T13:13:07Z", status: "CONFIRMED" },
        { at: "2026-12-01T20:57:56Z", status: "IN_TRANSIT" },
      ],
    },
    fields: {
      customerFirstName: "Tracy",
      customerLastName: "Mooney",
      customerEmailAddress: "tracymooney08@gmail.com",
      productDescription:
        "Men's 3D Print Sweater, Black / XL. Quantity 1. Order #DR1317 was placed on 26 November 2026 and paid in full, £42.95.",
      accessActivityLog:
        "The order was placed from IP 86.132.242.20. Shopify places that IP in Antrim, United Kingdom, 6 miles from the shipping address. Billing and shipping match: Tracy Mooney, 17 Glenavy Road, Crumlin, Northern Ireland, BT29 4LE, United Kingdom. Risk score 0.16. The payment was a local payment method, so card AVS and CVV results are not available. There was one successful payment. This is the customer's only order.",
      cancellationPolicyDisclosure: "No cancellation was requested before dispatch.",
      cancellationRebuttal: "There is no cancellation thread on this order.",
      refundPolicyDisclosure:
        "Returns are accepted for 30 days from delivery. The policy is at https://thedrenn.co.uk/policies/refund-policy. No return has been started. The carrier has not recorded a delivery, so the return window has not started.",
      refundRefusalExplanation:
        "We are not refusing a refund. The parcel has not been marked delivered, and the customer has not started a return. On 14 December 2026 at 11:00 UTC she emailed hello@thedrenn.co.uk, subject Order 1317, and wrote that she still has not received order #DR1317 and that the tracking information says it is in Derby.",
      uncategorizedText:
        "Order #DR1317 is an inquiry for goods not received, £42.95. The store has fulfilled the order. The carrier has not marked it delivered.\n\n" +
        "Tracking number YT2633200708915704. Store tracking page: " +
        DR1317_TRACKING +
        ".\n" +
        "28 November 2026, 13:13 UTC: confirmed.\n" +
        "1 December 2026, 20:57 UTC: in transit.\n" +
        "There is no delivery event.\n\n" +
        "Billing and shipping match: Tracy Mooney, 17 Glenavy Road, Crumlin, Northern Ireland, BT29 4LE, United Kingdom. Checkout IP 86.132.242.20 is in Antrim, 6 miles from that address. Risk score 0.16.\n\n" +
        "On 14 December 2026 at 11:00 UTC Tracy Mooney emailed hello@thedrenn.co.uk that she still has not received the order and that tracking says it is in Derby.\n\n" +
        "Product: Men's 3D Print Sweater, Black / XL, £42.95.\n" +
        "Refund policy: https://thedrenn.co.uk/policies/refund-policy. No return has been started.",
    },
  },
  {
    id: "draft_cr1348",
    storeId: "store_curvay",
    disputeId: "gid://shopify/ShopifyPaymentsDispute/15551496521",
    orderName: "#CR1348",
    caseNote:
      "Weak. This is a chargeback, not an inquiry, and the carrier status is still in transit with no delivery scan. No customer email about this order is in the Curvay inbox. AVS result is U and CVV is unavailable. Risk score 1.72. This draft is stored in HQ only and does not say the parcel was delivered.",
    tracking: {
      number: "SF6049123423815",
      url: CR1348_TRACKING,
      status: "IN_TRANSIT",
      delivered: false,
      events: [
        { at: "2026-12-02T15:10:01Z", status: "CONFIRMED" },
        { at: "2026-12-02T23:10:01Z", status: "IN_TRANSIT" },
      ],
    },
    fields: {
      customerFirstName: "Daisy",
      customerLastName: "Round",
      customerEmailAddress: "dlr141602@gmail.com",
      productDescription:
        "Men's Oversized Deconstructed Streetwear Hoodie, Black / M. Quantity 1. Order #CR1348 was placed on 1 December 2026. The order total is €41.88. The Shopify Payments dispute amount is £34.95.",
      accessActivityLog:
        "The order was placed from IP 2a06:5902:2404:c700:db7:4833:d115:ff17. Shopify places that IP in Wolverhampton, United Kingdom, 16 km from the shipping address. Billing and shipping match: Daisy Round, 34 Beckman Road, Dudley, England, DY9 0TZ, United Kingdom. Risk score 1.72. The payment was a Visa card in the name Daisy Round. AVS result code is U (address data was not available to match). CVV is not available. There was one successful payment. This is the customer's only order.",
      cancellationPolicyDisclosure:
        "Curvay accepts a free cancellation by email within 24 hours of the order. After dispatch, the order cannot be cancelled. No cancellation email for #CR1348 is in the Curvay inbox.",
      cancellationRebuttal: "The order was dispatched on 2 December 2026. We have no cancellation request from the customer.",
      refundPolicyDisclosure:
        "Curvay accepts returns for 30 days from delivery: https://curvay.com/pages/return-and-refund-policy. The customer has not contacted hello@curvay.co.uk about a return, and the carrier has not recorded a delivery.",
      refundRefusalExplanation:
        "We are not refusing a refund. No return has been requested, and the tracking page has no delivery scan. The chargeback reason is product not received (network reason 13.1).",
      uncategorizedText:
        "Order #CR1348 is a chargeback for product not received. The dispute amount is £34.95. The order total on the store is €41.88. The store has fulfilled the order. The carrier has not marked it delivered.\n\n" +
        "Tracking number SF6049123423815. Store tracking page: " +
        CR1348_TRACKING +
        ".\n" +
        "2 December 2026, 15:10 UTC: confirmed.\n" +
        "2 December 2026, 23:10 UTC: in transit.\n" +
        "There is no delivery event.\n\n" +
        "Billing and shipping match: Daisy Round, 34 Beckman Road, Dudley, England, DY9 0TZ, United Kingdom. Checkout IP 2a06:5902:2404:c700:db7:4833:d115:ff17 is in Wolverhampton, 16 km from that address. Risk score 1.72. Visa, AVS U, CVV not available.\n\n" +
        "No email from dlr141602@gmail.com about this order is in the Curvay inbox.\n\n" +
        "Product: Men's Oversized Deconstructed Streetwear Hoodie, Black / M.\n" +
        "Refund policy: 30 days from delivery, https://curvay.com/pages/return-and-refund-policy. No return has been started.",
    },
  },
];

function asRecord(value: unknown): DisputeDraftRecord | null {
  if (!value || typeof value !== "object") return null;
  const row = value as DisputeDraftRecord;
  if (!row.id || !row.storeId || !row.disputeId) return null;
  return row;
}

export async function ensureDisputeDrafts() {
  const prisma = getPrisma();
  if (!prisma) return;
  await ensureAppColumns(prisma);
  for (const starter of STARTERS) {
    const existing = await prisma.disputeDraft.findUnique({
      where: { storeId_disputeId: { storeId: starter.storeId, disputeId: starter.disputeId } },
    });
    if (existing) continue;
    await prisma.disputeDraft.create({
      data: {
        id: starter.id,
        storeId: starter.storeId,
        disputeId: starter.disputeId,
        orderName: starter.orderName,
        fields: starter.fields,
        tracking: starter.tracking,
        caseNote: starter.caseNote,
      },
    });
  }
}

export async function readDisputeDraft(storeId: string, disputeId: string): Promise<DisputeDraftRecord | null> {
  const prisma = getPrisma();
  if (!prisma) return null;
  await ensureDisputeDrafts();
  const row = await prisma.disputeDraft.findUnique({
    where: { storeId_disputeId: { storeId, disputeId } },
  });
  return asRecord(row);
}

export async function saveDisputeDraft(storeId: string, disputeId: string, fields: DraftFields): Promise<DisputeDraftRecord> {
  const prisma = getPrisma();
  if (!prisma) throw new Error("A database is required to store a dispute draft.");
  await ensureDisputeDrafts();
  const existing = await prisma.disputeDraft.findUnique({
    where: { storeId_disputeId: { storeId, disputeId } },
  });
  if (!existing) throw new Error("There is no HQ draft for this dispute yet.");
  const current = (existing.fields && typeof existing.fields === "object" ? existing.fields : {}) as DraftFields;
  const next: DraftFields = { ...current };
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "string") next[key] = value.slice(0, 20000);
  }
  const saved = await prisma.disputeDraft.update({
    where: { storeId_disputeId: { storeId, disputeId } },
    data: { fields: next, updatedAt: new Date() },
  });
  const record = asRecord(saved);
  if (!record) throw new Error("Could not store the draft.");
  return record;
}
