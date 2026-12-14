import { readProviderSecret } from "./repository";
import { shopifyAdminGet, shopifyCredentialsReady, shopifyGraphql } from "./shopify";
import type { ShopifySecret } from "./types";

const LIST_QUERY = `query DisputeList {
  shopifyPaymentsAccount {
    disputes(first: 50, reverse: true) {
      nodes {
        id
        status
        type
        initiatedAt
        evidenceDueBy
        evidenceSentOn
        amount { amount currencyCode }
        reasonDetails { reason networkReasonCode }
        order { id name }
      }
    }
  }
}`;

const DETAIL_QUERY = `query DisputeDetail($id: ID!) {
  dispute(id: $id) {
    id
    status
    type
    initiatedAt
    evidenceDueBy
    evidenceSentOn
    finalizedOn
    amount { amount currencyCode }
    reasonDetails { reason networkReasonCode }
    disputeEvidence {
      id
      submitted
      accessActivityLog
      billingAddress { name address1 address2 city province zip country }
      shippingAddress { name address1 address2 city province zip country }
      cancellationPolicyDisclosure
      cancellationRebuttal
      customerEmailAddress
      customerFirstName
      customerLastName
      customerPurchaseIp
      productDescription
      refundPolicyDisclosure
      refundRefusalExplanation
      uncategorizedText
      fulfillments { id shippingCarrier shippingDate shippingTrackingNumber }
      disputeFileUploads { id }
    }
    order {
      id
      name
      email
      createdAt
      displayFinancialStatus
      displayFulfillmentStatus
      currentTotalPriceSet { shopMoney { amount currencyCode } }
      billingAddress { name address1 address2 city province zip country phone }
      shippingAddress { name address1 address2 city province zip country phone }
      customer {
        numberOfOrders
        orders(first: 15, sortKey: CREATED_AT, reverse: true) {
          nodes {
            name
            createdAt
            displayFinancialStatus
            currentTotalPriceSet { shopMoney { amount currencyCode } }
          }
        }
      }
      transactions {
        id
        kind
        status
        gateway
        amountSet { shopMoney { amount currencyCode } }
        paymentDetails {
          __typename
          ... on CardPaymentDetails {
            avsResultCode
            cvvResultCode
            paymentMethodName
            name
            company
          }
        }
      }
      fulfillments {
        status
        displayStatus
        trackingInfo { number company url }
        events(first: 25) { nodes { status happenedAt message city province country } }
      }
      risks { level message }
    }
  }
}`;

const ORDER_QUERY = `query OrderByName($query: String!) {
  orders(first: 1, query: $query) {
    nodes { id name }
  }
}`;

const SAVE_MUTATION = `mutation SaveDisputeEvidence($id: ID!, $input: ShopifyPaymentsDisputeEvidenceUpdateInput!) {
  disputeEvidenceUpdate(id: $id, input: $input) {
    disputeEvidence { id submitted uncategorizedText dispute { status evidenceSentOn } }
    userErrors { field message }
  }
}`;

export type DisputeSummary = {
  id: string;
  orderName: string | null;
  orderId: string | null;
  reason: string | null;
  networkReasonCode: string | null;
  status: string | null;
  type: string | null;
  amount: string | null;
  currency: string | null;
  evidenceDueBy: string | null;
  evidenceSentOn: string | null;
  evidenceSubmitted: boolean;
  evidenceId: string | null;
};

async function secretFor(storeId: string): Promise<ShopifySecret> {
  const raw = await readProviderSecret(storeId, "shopify");
  if (!raw || !shopifyCredentialsReady(raw)) throw new Error("Shopify is not connected for this store.");
  return {
    domain: raw.domain,
    accessToken: raw.accessToken,
    clientId: raw.clientId,
    clientSecret: raw.clientSecret,
    tokenCache: raw.tokenCache,
  };
}

function graphqlErrors(json: unknown): string {
  if (!json || typeof json !== "object" || !("errors" in json)) return "";
  const errors = (json as { errors?: Array<{ message?: string }> }).errors || [];
  return errors.map((error) => error.message).filter(Boolean).join(" ");
}

async function run<T>(storeId: string, query: string, variables?: Record<string, unknown>): Promise<T> {
  const secret = await secretFor(storeId);
  const result = await shopifyGraphql(storeId, secret, query, variables);
  if (!result.ok) throw new Error(result.errorText || `Shopify returned ${result.status}.`);
  const message = graphqlErrors(result.json);
  if (message) throw new Error(message);
  return ((result.json as { data?: T } | null)?.data || {}) as T;
}

function mapSummary(node: Record<string, unknown>): DisputeSummary {
  const amount = node.amount as { amount?: string; currencyCode?: string } | null;
  const reason = node.reasonDetails as { reason?: string; networkReasonCode?: string } | null;
  const order = node.order as { id?: string; name?: string } | null;
  const evidence = node.disputeEvidence as { id?: string; submitted?: boolean } | null;
  return {
    id: String(node.id || ""),
    orderName: order?.name || null,
    orderId: order?.id || null,
    reason: reason?.reason || null,
    networkReasonCode: reason?.networkReasonCode || null,
    status: (node.status as string) || null,
    type: (node.type as string) || null,
    amount: amount?.amount || null,
    currency: amount?.currencyCode || null,
    evidenceDueBy: (node.evidenceDueBy as string) || null,
    evidenceSentOn: (node.evidenceSentOn as string) || null,
    evidenceSubmitted: Boolean(evidence?.submitted || node.evidenceSentOn),
    evidenceId: evidence?.id || null,
  };
}

export async function listDisputes(storeId: string): Promise<DisputeSummary[]> {
  const data = await run<{ shopifyPaymentsAccount?: { disputes?: { nodes?: Array<Record<string, unknown>> } } | null }>(storeId, LIST_QUERY);
  const nodes = data.shopifyPaymentsAccount?.disputes?.nodes || [];
  return nodes.map(mapSummary);
}

const DETAIL_WITHOUT_EVIDENCE = `query DisputeDetail($id: ID!) {
  dispute(id: $id) {
    id
    status
    type
    initiatedAt
    evidenceDueBy
    evidenceSentOn
    finalizedOn
    amount { amount currencyCode }
    reasonDetails { reason networkReasonCode }
    order {
      id
      name
      email
      createdAt
      displayFinancialStatus
      displayFulfillmentStatus
      currentTotalPriceSet { shopMoney { amount currencyCode } }
      billingAddress { name address1 address2 city province zip country phone }
      shippingAddress { name address1 address2 city province zip country phone }
      customer {
        numberOfOrders
        orders(first: 15, sortKey: CREATED_AT, reverse: true) {
          nodes { name createdAt displayFinancialStatus currentTotalPriceSet { shopMoney { amount currencyCode } } }
        }
      }
      transactions {
        id
        kind
        status
        gateway
        amountSet { shopMoney { amount currencyCode } }
        paymentDetails { __typename ... on CardPaymentDetails { avsResultCode cvvResultCode paymentMethodName name company } }
      }
      fulfillments { status displayStatus trackingInfo { number company url } events(first: 25) { nodes { status happenedAt message city province country } } }
      risks { level message }
    }
  }
}`;

function numericId(gid: string): string {
  return gid.match(/(\d+)$/)?.[1] || "";
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function mapRestEvidence(row: Record<string, unknown>) {
  return {
    id: row.id != null ? `gid://shopify/ShopifyPaymentsDisputeEvidence/${row.id}` : "",
    submitted: Boolean(row.submitted),
    accessActivityLog: textOrNull(row.access_activity_log),
    billingAddress: row.billing_address && typeof row.billing_address === "object" ? row.billing_address : null,
    shippingAddress: row.shipping_address && typeof row.shipping_address === "object" ? row.shipping_address : null,
    cancellationPolicyDisclosure: textOrNull(row.cancellation_policy_disclosure),
    cancellationRebuttal: textOrNull(row.cancellation_rebuttal),
    customerEmailAddress: textOrNull(row.customer_email_address),
    customerFirstName: textOrNull(row.customer_first_name),
    customerLastName: textOrNull(row.customer_last_name),
    customerPurchaseIp: textOrNull(row.customer_purchase_ip),
    productDescription: textOrNull(row.product_description),
    refundPolicyDisclosure: textOrNull(row.refund_policy_disclosure),
    refundRefusalExplanation: textOrNull(row.refund_refusal_explanation),
    uncategorizedText: textOrNull(row.uncategorized_text),
    fulfillments: Array.isArray(row.fulfillments) ? row.fulfillments : [],
    disputeFileUploads: [] as Array<{ id: string; filename: string | null }>,
  };
}

async function restEvidence(storeId: string, disputeGid: string) {
  const disputeId = numericId(disputeGid);
  if (!disputeId) return { evidence: null as ReturnType<typeof mapRestEvidence> | null, files: [] as Array<Record<string, unknown>>, note: "" };
  const secret = await secretFor(storeId);
  const result = await shopifyAdminGet(storeId, secret, `shopify_payments/disputes/${disputeId}/dispute_evidences.json`);
  if (!result.ok) {
    return { evidence: null, files: [], note: `The saved Shopify token cannot read the evidence package (GraphQL requires read_shopify_payments_dispute_evidences; the REST record returned ${result.status}). Any draft Disputifier already saved stays in Shopify until that scope is on the app.` };
  }
  const rows = (result.json as { dispute_evidences?: Array<Record<string, unknown>> } | null)?.dispute_evidences || [];
  const filesResult = await shopifyAdminGet(storeId, secret, `shopify_payments/disputes/${disputeId}/dispute_file_uploads.json`);
  const files = filesResult.ok
    ? ((filesResult.json as { dispute_file_uploads?: Array<Record<string, unknown>> } | null)?.dispute_file_uploads || [])
    : [];
  const evidence = rows[0] ? mapRestEvidence(rows[0]) : null;
  if (evidence) {
    evidence.disputeFileUploads = files.map((file) => ({
      id: String(file.id || ""),
      filename: typeof file.file_name === "string" ? file.file_name : typeof file.filename === "string" ? file.filename : null,
    }));
  }
  return { evidence, files, note: rows[0] ? "" : "Shopify returned no saved evidence for this dispute." };
}

async function orderClient(storeId: string, orderGid: string) {
  const orderId = numericId(orderGid);
  if (!orderId) return null;
  const secret = await secretFor(storeId);
  const result = await shopifyAdminGet(storeId, secret, `orders/${orderId}.json?fields=id,browser_ip,client_details,payment_gateway_names`);
  if (!result.ok) return null;
  const order = (result.json as { order?: { browser_ip?: string | null; client_details?: Record<string, unknown> | null; payment_gateway_names?: string[] } } | null)?.order;
  if (!order) return null;
  return {
    browserIp: order.browser_ip || (typeof order.client_details?.browser_ip === "string" ? order.client_details.browser_ip : null),
    clientDetails: order.client_details || null,
    paymentGatewayNames: order.payment_gateway_names || [],
  };
}

async function withOrderClient(storeId: string, dispute: Record<string, unknown>) {
  const order = dispute.order as { id?: string } | null;
  if (!order?.id) return dispute;
  const client = await orderClient(storeId, order.id);
  if (!client) return dispute;
  return { ...dispute, order: { ...order, browserIp: client.browserIp, clientDetails: client.clientDetails, paymentGatewayNames: client.paymentGatewayNames } };
}

export async function getDispute(storeId: string, id: string) {
  try {
    const data = await run<{ dispute?: Record<string, unknown> | null }>(storeId, DETAIL_QUERY, { id });
    if (!data.dispute) throw new Error("Dispute not found.");
    return withOrderClient(storeId, data.dispute);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!/access denied|read_shopify_payments_dispute_evidences/i.test(message)) throw error;
    const data = await run<{ dispute?: Record<string, unknown> | null }>(storeId, DETAIL_WITHOUT_EVIDENCE, { id });
    if (!data.dispute) throw new Error("Dispute not found.");
    const packed = await restEvidence(storeId, id);
    const dispute = await withOrderClient(storeId, {
      ...data.dispute,
      disputeEvidence: packed.evidence,
      evidenceAccess: packed.note || (packed.evidence ? "Evidence was read from the Shopify Payments REST record because the GraphQL evidence scope is missing. Saving still needs that scope." : "The Shopify app token is missing read_shopify_payments_dispute_evidences, so the saved evidence text could not be read."),
    });
    return dispute;
  }
}

export async function findDisputeByOrderName(storeId: string, orderName: string) {
  const listed = await listDisputes(storeId);
  const needle = orderName.replace(/^#/, "").toLowerCase();
  return listed.find((item) => (item.orderName || "").replace(/^#/, "").toLowerCase() === needle) || null;
}

export async function orderIdByName(storeId: string, orderName: string) {
  const data = await run<{ orders?: { nodes?: Array<{ id?: string; name?: string }> } }>(storeId, ORDER_QUERY, {
    query: `name:${orderName.replace(/^#/, "")}`,
  });
  return data.orders?.nodes?.[0] || null;
}

const TEXT_FIELDS = [
  "accessActivityLog",
  "cancellationPolicyDisclosure",
  "cancellationRebuttal",
  "customerEmailAddress",
  "customerFirstName",
  "customerLastName",
  "productDescription",
  "refundPolicyDisclosure",
  "refundRefusalExplanation",
  "uncategorizedText",
] as const;

export async function saveDisputeEvidence(storeId: string, evidenceId: string, fields: Record<string, unknown>) {
  const input: Record<string, string> = {};
  for (const key of TEXT_FIELDS) {
    if (typeof fields[key] === "string") input[key] = String(fields[key]).slice(0, 20000);
  }
  const data = await run<{
    disputeEvidenceUpdate?: { disputeEvidence?: { id?: string; submitted?: boolean }; userErrors?: Array<{ message?: string }> };
  }>(storeId, SAVE_MUTATION, { id: evidenceId, input });
  const errors = data.disputeEvidenceUpdate?.userErrors?.map((error) => error.message).filter(Boolean) || [];
  if (errors.length) throw new Error(errors.join(" "));
  return data.disputeEvidenceUpdate?.disputeEvidence || null;
}

export async function submitDisputeEvidence(storeId: string, evidenceId: string) {
  const data = await run<{
    disputeEvidenceUpdate?: {
      disputeEvidence?: { id?: string; submitted?: boolean; dispute?: { status?: string | null; evidenceSentOn?: string | null } };
      userErrors?: Array<{ message?: string }>;
    };
  }>(storeId, SAVE_MUTATION, { id: evidenceId, input: { submitEvidence: true } });
  const errors = data.disputeEvidenceUpdate?.userErrors?.map((error) => error.message).filter(Boolean) || [];
  if (errors.length) throw new Error(errors.join(" "));
  const evidence = data.disputeEvidenceUpdate?.disputeEvidence || null;
  const sent = Boolean(evidence?.submitted || evidence?.dispute?.evidenceSentOn);
  if (!sent) {
    throw new Error("Shopify did not submit this evidence. Save still works, but the card network only accepts the final submit from the Shopify admin.");
  }
  return evidence;
}
