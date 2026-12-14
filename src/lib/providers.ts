import { googleAccessToken } from "./google";
import { requestJson } from "./remote";
import { testGmail } from "./gmail";
import { normalizeShopDomain, testShopify } from "./shopify";
import type { CjSecret, GmailSecret, MccSecret, PayPalSecret, ShopifySecret } from "./types";

export async function testGmailConnection(secret: GmailSecret) {
  return testGmail(secret);
}

export async function testShopifyConnection(storeId: string, secret: ShopifySecret) {
  const domain = normalizeShopDomain(secret.domain);
  return testShopify(storeId, { ...secret, domain });
}

export async function testCj(secret: CjSecret): Promise<{ ok: boolean; message: string }> {
  try {
    const result = await requestJson(
      "https://developers.cjdropshipping.com/api2.0/v1/authentication/getAccessToken",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: secret.apiKey }),
      },
      [secret.apiKey],
    );
    const code =
      result.json && typeof result.json === "object" && "code" in result.json
        ? Number((result.json as { code?: number }).code)
        : 0;
    if (!result.ok || (code && code !== 200)) {
      return { ok: false, message: `CJ did not accept the API key (${result.status || code}). ${result.errorText}` };
    }
    return { ok: true, message: "CJ accepted the API key. It is stored for Phase 2 COGS and is not used by the inbox." };
  } catch {
    return { ok: false, message: "Could not reach CJ Dropshipping." };
  }
}

export async function testPayPal(secret: PayPalSecret): Promise<{ ok: boolean; message: string }> {
  const host = secret.environment === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  const basic = Buffer.from(`${secret.clientId}:${secret.clientSecret}`).toString("base64");
  try {
    const result = await requestJson(
      `${host}/v1/oauth2/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      },
      [secret.clientId, secret.clientSecret, basic],
    );
    if (!result.ok) {
      return { ok: false, message: `PayPal rejected the ${secret.environment} credentials (${result.status}).` };
    }
    return { ok: true, message: `PayPal ${secret.environment} credentials were accepted.` };
  } catch {
    return { ok: false, message: "Could not reach PayPal." };
  }
}

export const TECH_HIKERS_MCC = "115-308-4478";

function googleAdsVersion(): string {
  return process.env.GOOGLE_ADS_API_VERSION?.trim() || "v26";
}

export function loginCustomerIdForStore(
  store: { id: string; brandKey: string },
  saved?: string | null,
  mccSaved?: string | null,
): string {
  const explicit = (saved || "").replace(/\D/g, "");
  if (explicit.length === 10) return `${explicit.slice(0, 3)}-${explicit.slice(3, 6)}-${explicit.slice(6)}`;
  const managed =
    store.id === "store_curvay" ||
    store.brandKey === "curvay" ||
    store.id === "store_blank19" ||
    store.brandKey === "blank19";
  if (!managed) return "";
  const mcc = (mccSaved || "").replace(/\D/g, "");
  const digits = mcc.length === 10 ? mcc : TECH_HIKERS_MCC.replace(/\D/g, "");
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function customerIdsFromResourceNames(names: string[]): string[] {
  return names
    .map((name) => name.replace(/^customers\//, "").replace(/\D/g, ""))
    .filter((id) => id.length === 10);
}

/** Use the MCC header only when this token cannot see the child account directly. */
export function loginHeaderForCustomer(customerId: string, accessibleIds: string[], mccLoginId: string): string {
  if (accessibleIds.includes(customerId)) return "";
  return mccLoginId.replace(/\D/g, "");
}

function googleAdsHeaders(accessToken: string, developerToken: string, loginCustomerId: string): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
  const token = developerToken.trim();
  if (token) headers["developer-token"] = token;
  const login = loginCustomerId.replace(/\D/g, "");
  if (login) headers["login-customer-id"] = login;
  return headers;
}

function googleAdsError(status: number, json: unknown, fallback: string): string {
  const error =
    json && typeof json === "object" && "error" in json ? (json as { error?: { status?: string; message?: string } }).error : undefined;
  const code = error?.status || "";
  const detail = error?.message || fallback;
  const access =
    code === "PERMISSION_DENIED" || /PERMISSION_DENIED|access level|DEVELOPER_TOKEN/i.test(detail)
      ? " The Cloud project that owns this OAuth client does not have a high enough Google Ads API access level."
      : "";
  return `Google Ads ${code || status}.${access} ${detail}`.replace(/\s+/g, " ").trim();
}

export async function testStoreGoogleAds(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  developerToken?: string;
  loginCustomerId?: string;
  customerId?: string;
}): Promise<{ ok: boolean; message: string; spend?: { date: string; amount: number } }> {
  if (!input.refreshToken.trim()) return { ok: false, message: "Connect with Google before testing Google Ads." };
  const customerId = (input.customerId || "").replace(/\D/g, "");
  if (customerId.length !== 10) return { ok: false, message: "Save a 10-digit customer ID before testing Google Ads." };
  const token = await googleAccessToken({
    clientId: input.clientId,
    clientSecret: input.clientSecret,
    refreshToken: input.refreshToken,
  });
  if (!token.ok) return token;
  const version = googleAdsVersion();
  const mccDigits = (input.loginCustomerId || "").replace(/\D/g, "");
  const listHeaders = googleAdsHeaders(token.accessToken, input.developerToken || "", "");
  const secrets = [token.accessToken, input.developerToken, input.clientSecret, input.refreshToken];
  try {
    const listed = await requestJson(
      `https://googleads.googleapis.com/${version}/customers:listAccessibleCustomers`,
      { headers: listHeaders },
      secrets,
    );
    if (!listed.ok) {
      return {
        ok: false,
        message: `${googleAdsError(listed.status, listed.json, listed.errorText)} Request: GET /${version}/customers:listAccessibleCustomers login-customer-id=none.`,
      };
    }
    const names =
      listed.json && typeof listed.json === "object" && "resourceNames" in listed.json
        ? ((listed.json as { resourceNames?: string[] }).resourceNames ?? [])
        : [];
    const accessible = customerIdsFromResourceNames(names);
    const loginDigits = loginHeaderForCustomer(customerId, accessible, mccDigits);
    const searchHeaders = googleAdsHeaders(token.accessToken, input.developerToken || "", loginDigits);
    const loginNote = loginDigits ? `login-customer-id=${loginDigits}` : "login-customer-id=none";
    const accessNote = `Accessible customers: ${accessible.join(", ") || "none"}.`;
    const query = await requestJson(
      `https://googleads.googleapis.com/${version}/customers/${customerId}/googleAds:search`,
      {
        method: "POST",
        headers: searchHeaders,
        body: JSON.stringify({
          query:
            "SELECT customer.descriptive_name, metrics.cost_micros FROM customer WHERE segments.date DURING YESTERDAY",
        }),
      },
      secrets,
    );
    if (!query.ok) {
      return {
        ok: false,
        message: `${accessNote} ${googleAdsError(query.status, query.json, query.errorText)} Request: POST /${version}/customers/${customerId}/googleAds:search ${loginNote}.`,
      };
    }
    const row =
      query.json && typeof query.json === "object" && "results" in query.json
        ? ((query.json as { results?: Array<{ customer?: { descriptiveName?: string }; metrics?: { costMicros?: string } }> }).results ?? [])[0]
        : undefined;
    const account = row?.customer?.descriptiveName || `customer ${customerId}`;
    const micros = Number(row?.metrics?.costMicros ?? "0");
    const spend = Number.isFinite(micros) ? (micros / 1_000_000).toFixed(2) : "0.00";
    const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(Date.now() - 24 * 60 * 60 * 1000));
    return {
      ok: true,
      message: `Google Ads account ${account}. ${accessNote} Yesterday's cost ${spend}. Request: POST /${version}/customers/${customerId}/googleAds:search ${loginNote}.`,
      spend: { date: yesterday, amount: Number(spend) },
    };
  } catch {
    return { ok: false, message: "Could not reach the Google Ads API." };
  }
}

export async function testMcc(secret: MccSecret): Promise<{ ok: boolean; message: string }> {
  const token = await googleAccessToken(secret);
  if (!token.ok) return token;
  const version = googleAdsVersion();
  try {
    const result = await requestJson(
      `https://googleads.googleapis.com/${version}/customers:listAccessibleCustomers`,
      { headers: googleAdsHeaders(token.accessToken, secret.developerToken || "", "") },
      [token.accessToken, secret.developerToken, secret.clientSecret, secret.refreshToken],
    );
    if (!result.ok) {
      return { ok: false, message: googleAdsError(result.status, result.json, result.errorText) };
    }
    const names =
      result.json && typeof result.json === "object" && "resourceNames" in result.json
        ? ((result.json as { resourceNames?: string[] }).resourceNames ?? [])
        : [];
    return {
      ok: true,
      message: `MCC OAuth succeeded for ${secret.managerAccountId}. Google Ads returned ${names.length} accessible customer${names.length === 1 ? "" : "s"}.`,
    };
  } catch {
    return { ok: false, message: "Could not reach the Google Ads API." };
  }
}
