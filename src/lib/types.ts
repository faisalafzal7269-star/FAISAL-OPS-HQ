export type BrandKey = "curvay" | "drenn" | "blank19" | "custom";
export type Language = "EN" | "DE" | "ES";
export type Risk = "High" | "Medium" | "Low";
export type TicketStatus =
  | "urgent"
  | "needs_reply"
  | "return_request"
  | "refund_pending"
  | "payments"
  | "subscriptions"
  | "marketing"
  | "waiting"
  | "resolved"
  | "other";
export type FinancialStatus = "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED";
export type FulfillmentStatus = "DELIVERED" | "IN_TRANSIT" | "UNFULFILLED";
export type WorkspaceId =
  | "overview"
  | "disputes"
  | "support"
  | "connections"
  | "listing"
  | "pnl"
  | "research"
  | "technician";
export type Provider = "gmail" | "shopify" | "cj" | "paypal" | "google_ads";
export type ConnectionStatus = "UNTESTED" | "CONNECTED" | "ERROR";
export type StorageKind = "postgres" | "memory" | "none";
export type PayPalEnvironment = "live" | "sandbox";

export type LineItem = {
  title: string;
  variant: string;
  quantity: number;
  price: string;
};

export type OrderSnapshot = {
  orderNumber: string;
  orderedAt: string;
  total: string;
  currency: string;
  paymentGateway: string;
  financialStatus: FinancialStatus;
  fulfillmentStatus: FulfillmentStatus;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  lineItems: LineItem[];
  riskNotes: string[];
  adminUrl?: string | null;
};

export type MessageDTO = {
  id: string;
  direction: "inbound" | "outbound";
  fromName: string;
  fromEmail: string;
  body: string;
  sentAt: string;
  gmailId: string | null;
  rfcMessageId?: string | null;
  attachments?: Array<{ filename: string; mimeType: string; size: number }>;
};

export type TicketDTO = {
  id: string;
  storeId: string;
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  subject: string;
  language: Language;
  paymentMethod: string;
  chargebackRisk: Risk;
  status: TicketStatus;
  category: string;
  draftSubject: string;
  draftBody: string;
  draftTranslation: string | null;
  draftLanguage: Language;
  lastMessageAt: string;
  updatedAt: string;
  snippet?: string;
  unread?: boolean;
  labels?: string[];
  order: OrderSnapshot;
  messages: MessageDTO[];
};

export type TicketRecord = TicketDTO & {
  gmailThreadId: string | null;
};

export type StoreDTO = {
  id: string;
  name: string;
  slug: string;
  brandKey: BrandKey;
  senderAlias: string;
  website: string;
  currency: string;
  shopDomain: string | null;
  adsCustomerId: string | null;
  gmailSyncedAt?: string | null;
  gmailSyncError?: string | null;
  gmailHistoryId?: string | null;
  gmailPageToken?: string | null;
};

export type ConnectionFields = {
  senderAlias: string | null;
  domain: string | null;
  environment: PayPalEnvironment | null;
  clientIdMasked: string | null;
  accessTokenMasked: string | null;
  apiKeyMasked: string | null;
  hasClientSecret: boolean;
  hasRefreshToken: boolean;
  hasAccessToken: boolean;
  hasApiKey: boolean;
  connectedEmail: string | null;
  useAppClient: boolean;
  customerId: string | null;
  loginCustomerId: string | null;
  hasDeveloperToken: boolean;
  developerTokenStored: boolean;
  sendAsVerified: boolean | null;
  sendAsAlias: string | null;
  sendAsWarning: string | null;
};

export type ConnectionPublic = {
  provider: Provider;
  status: ConnectionStatus;
  lastTestedAt: string | null;
  lastError: string | null;
  lastTestMessage: string | null;
  storage: StorageKind;
  fields: ConnectionFields;
};

export type MccPublic = {
  status: ConnectionStatus;
  lastTestedAt: string | null;
  lastError: string | null;
  storage: StorageKind;
  managerAccountId: string | null;
  clientIdMasked: string | null;
  hasClientSecret: boolean;
  hasDeveloperToken: boolean;
  hasRefreshToken: boolean;
};

export type GmailSecret = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  senderAlias: string;
};

export type ShopifySecret = {
  domain: string;
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  /** Short-lived client-credentials token, encrypted with the rest of the secret. Never sent to the browser. */
  tokenCache?: string;
};

export type CjSecret = {
  apiKey: string;
};

export type PayPalSecret = {
  clientId: string;
  clientSecret: string;
  environment: PayPalEnvironment;
};

export type MccSecret = {
  managerAccountId: string;
  developerToken: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
};

export const BRAND_KEYS: BrandKey[] = ["curvay", "drenn", "blank19", "custom"];
export const PROVIDERS: Provider[] = ["gmail", "shopify", "cj", "paypal", "google_ads"];
export const TICKET_STATUSES: TicketStatus[] = [
  "urgent",
  "needs_reply",
  "return_request",
  "refund_pending",
  "payments",
  "subscriptions",
  "marketing",
  "waiting",
  "resolved",
  "other",
];
