import type { TicketStatus } from "./types";
import { isAutomatedMail } from "./mail-address";

export type MarketingChild = "google_ads" | "google_merchant" | "klaviyo" | "meta" | "other_marketing";

export type InboxFolder = {
  id: TicketStatus | "urgent" | MarketingChild;
  label: string;
  gmailName: string;
  color: string;
  text: string;
  parent?: "marketing";
};

/** Names and colours already used on Curvay Gmail. Waiting and Resolved are added where missing. */
export const INBOX_FOLDERS: InboxFolder[] = [
  { id: "urgent", label: "Urgent / Dispute risk", gmailName: "", color: "#fb4c2f", text: "#ffffff" },
  { id: "needs_reply", label: "Need Reply", gmailName: "Need Reply", color: "#ffad47", text: "#000000" },
  { id: "return_request", label: "New Return Request", gmailName: "New Return Request", color: "#a46a21", text: "#ffffff" },
  { id: "refund_pending", label: "⭐ Refund Pending", gmailName: "⭐ Refund Pending", color: "#fb4c2f", text: "#ffffff" },
  { id: "payments", label: "Payments", gmailName: "Payments", color: "#98d7e4", text: "#0d3b44" },
  { id: "subscriptions", label: "Subscriptions", gmailName: "Subscriptions", color: "#1e53b8", text: "#ffffff" },
  { id: "marketing", label: "Marketing", gmailName: "Marketing", color: "#c2185b", text: "#ffffff" },
  { id: "google_ads", label: "Google Ads", gmailName: "Marketing/Google Ads", color: "#c2185b", text: "#ffffff", parent: "marketing" },
  { id: "google_merchant", label: "Google Merchant", gmailName: "Marketing/Google Merchant", color: "#c2185b", text: "#ffffff", parent: "marketing" },
  { id: "klaviyo", label: "Klaviyo", gmailName: "Marketing/Klaviyo", color: "#c2185b", text: "#ffffff", parent: "marketing" },
  { id: "meta", label: "Meta for Business", gmailName: "Marketing/Meta for Business", color: "#c2185b", text: "#ffffff", parent: "marketing" },
  { id: "other_marketing", label: "Other marketing", gmailName: "Marketing/Other marketing", color: "#c2185b", text: "#ffffff", parent: "marketing" },
  { id: "waiting", label: "Waiting", gmailName: "Waiting", color: "#fad165", text: "#000000" },
  { id: "resolved", label: "Resolved", gmailName: "Resolved", color: "#16a765", text: "#ffffff" },
];

export function gmailNamesFor(status: TicketStatus, category: string): string[] {
  const folder = INBOX_FOLDERS.find((item) => item.gmailName && item.id === status);
  const names = folder?.gmailName ? [folder.gmailName] : [];
  if (status === "marketing") {
    const child = INBOX_FOLDERS.find((item) => item.parent === "marketing" && item.id === category);
    names.push(child?.gmailName || "Marketing/Other marketing");
  }
  return names;
}

export function refundWasPromised(text: string): boolean {
  return /refund (has been|will be|is being|agreed)|we('ll| will) refund|issued a refund|agreed to (a )?refund|refund of \d/i.test(text);
}

export function classifyInbox(input: {
  email: string;
  subject: string;
  body: string;
  lastDirection: "inbound" | "outbound";
  ourReply?: string;
}): { status: TicketStatus; category: string; urgent: boolean } {
  const text = `${input.subject}\n${input.body}\n${input.ourReply || ""}`;
  const email = input.email.toLowerCase();
  const domain = email.split("@")[1] || "";
  const urgent = /dispute|chargeback|paypal case|klarna dispute/i.test(text) && !isAutomatedMail(email, input.subject, input.body);
  const promised = refundWasPromised(input.ourReply || "") || refundWasPromised(input.body);
  if (promised && input.lastDirection === "outbound") {
    return { status: "refund_pending", category: "refund", urgent };
  }

  if (isPayment(email, domain, text)) return { status: "payments", category: "payments", urgent: false };
  if (isSubscription(email, domain, text)) return { status: "subscriptions", category: "subscriptions", urgent: false };
  const marketing = marketingChild(email, domain, text);
  if (marketing && isAutomatedMail(email, input.subject, input.body)) {
    return { status: "marketing", category: marketing, urgent: false };
  }
  if (isAutomatedMail(email, input.subject, input.body)) {
    return { status: "marketing", category: marketing || "other_marketing", urgent: false };
  }

  const wantsReturn = /return request|start a return|want to return|send (it|this) back|exchange|too (small|big|tight)|doesn'?t fit|wrong size/i.test(text);
  if (input.lastDirection === "outbound") return { status: "waiting", category: wantsReturn ? "size_return" : "general", urgent };
  if (wantsReturn) return { status: "return_request", category: "size_return", urgent };
  return { status: "needs_reply", category: "general", urgent };
}

function isPayment(email: string, domain: string, text: string): boolean {
  if (/(paypal|stripe|shopify payments|shopify\.com)/i.test(domain) && /payout|disbursement|payment received|dispute|chargeback notice|shopify payments/i.test(text)) {
    return true;
  }
  if (/^(payments?|payouts?|billing)@/.test(email) && /paypal|stripe|shopify payments/i.test(text)) return true;
  return /paypal\.com$|stripe\.com$/i.test(domain) && !/customer/i.test(email);
}

function isSubscription(email: string, domain: string, text: string): boolean {
  if (/(^|\.)x\.ai$|paddle\.com$|paddle\.net$/i.test(domain)) return true;
  return /grok|xai|paddle|saas|subscription receipt|your receipt from/i.test(`${email}\n${text}`) && isAutomatedMail(email, text, "");
}

function marketingChild(email: string, domain: string, text: string): MarketingChild | null {
  const blob = `${email}\n${domain}\n${text}`;
  if (/klaviyo/i.test(blob)) return "klaviyo";
  if (/merchant center|google merchant/i.test(blob)) return "google_merchant";
  if (/google ads|ads\.google|googleadservices/i.test(blob)) return "google_ads";
  if (/meta for business|facebookmail|business\.facebook|instagram\.com/i.test(blob)) return "meta";
  if (/how to drive traffic|your buyer is waiting|dianxiaomi|generate \$\s?\d/i.test(blob)) return "other_marketing";
  return null;
}
