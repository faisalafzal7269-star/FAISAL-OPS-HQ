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

export async function testStoreGoogleAds(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  developerToken: string;
  loginCustomerId?: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!input.developerToken.trim()) return { ok: false, message: "Needs developer token" };
  if (!input.refreshToken.trim()) return { ok: false, message: "Connect with Google before testing Google Ads." };
  const token = await googleAccessToken({
    clientId: input.clientId,
    clientSecret: input.clientSecret,
    refreshToken: input.refreshToken,
  });
  if (!token.ok) return token;
  const version = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v18";
  const loginCustomerId = (input.loginCustomerId || "").replace(/\D/g, "");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token.accessToken}`,
    "developer-token": input.developerToken,
  };
  if (loginCustomerId) headers["login-customer-id"] = loginCustomerId;
  try {
    const result = await requestJson(
      `https://googleads.googleapis.com/${version}/customers:listAccessibleCustomers`,
      { headers },
      [token.accessToken, input.developerToken, input.clientSecret, input.refreshToken],
    );
    if (!result.ok) {
      return { ok: false, message: `Google Ads returned ${result.status}. Check the developer token and GOOGLE_ADS_API_VERSION.` };
    }
    const names =
      result.json && typeof result.json === "object" && "resourceNames" in result.json
        ? ((result.json as { resourceNames?: string[] }).resourceNames ?? [])
        : [];
    return {
      ok: true,
      message: `Google Ads returned ${names.length} accessible customer${names.length === 1 ? "" : "s"}.`,
    };
  } catch {
    return { ok: false, message: "Could not reach the Google Ads API." };
  }
}

export async function testMcc(secret: MccSecret): Promise<{ ok: boolean; message: string }> {
  const token = await googleAccessToken(secret);
  if (!token.ok) return token;
  const version = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v18";
  try {
    const result = await requestJson(
      `https://googleads.googleapis.com/${version}/customers:listAccessibleCustomers`,
      {
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          "developer-token": secret.developerToken,
        },
      },
      [token.accessToken, secret.developerToken, secret.clientSecret, secret.refreshToken],
    );
    if (!result.ok) {
      return {
        ok: false,
        message: `Google OAuth succeeded, but the Ads API returned ${result.status}. Check the developer token and GOOGLE_ADS_API_VERSION. ${result.errorText}`,
      };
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
