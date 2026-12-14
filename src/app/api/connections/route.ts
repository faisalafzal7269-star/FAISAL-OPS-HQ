import { aiVendor } from "@/lib/demo";
import { ConfigError } from "@/lib/crypto";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { aliasOwnedByAnotherStore, resolveStoredGmail, saveSendAsStatus, senderAliasForStore } from "@/lib/gmail";
import { saveAdsAutoSpend } from "@/lib/pnl/service";
import { loginCustomerIdForStore, testCj, testGmailConnection, testMcc, testPayPal, testShopifyConnection, testStoreGoogleAds } from "@/lib/providers";
import {
  getMcc,
  getStore,
  listConnections,
  listStores,
  markMccTest,
  markProviderTest,
  readMccSecret,
  readProviderSecret,
  updateStore,
  writeMccSecret,
  writeProviderSecret,
} from "@/lib/repository";
import { normalizeShopDomain, shopifyCredentialsReady } from "@/lib/shopify";
import type { MccSecret, PayPalEnvironment, Provider, StoreDTO } from "@/lib/types";
import { PROVIDERS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(error: unknown) {
  if (error instanceof ConfigError) return jsonError(error.message, 400);
  const message = error instanceof Error ? error.message : "Request failed.";
  return jsonError(message, 400);
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.replace(/\0/g, "").trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

function keep(incoming: string | undefined, previous: string | undefined): string {
  return incoming || previous || "";
}

function normalizeOptionalAdsId(incoming: string | undefined, previous: string | undefined): string {
  if (!incoming) return previous || "";
  const digits = incoming.replace(/\D/g, "");
  if (digits.length !== 10) throw new Error("Use a 10-digit id in the form XXX-XXX-XXXX.");
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function normalizeAdsId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length !== 10) throw new Error("Use a 10-digit id in the form XXX-XXX-XXXX.");
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
    if (!storeId) return jsonError("storeId is required.");
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const [connections, mcc] = await Promise.all([listConnections(storeId), getMcc()]);
    return jsonOk({
      connections,
      mcc,
      ai: { configured: Boolean(aiVendor()), provider: aiVendor() },
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const action = body.action === "test" ? "test" : "save";
    const provider = String(body.provider ?? "");
    const credentials =
      body.credentials && typeof body.credentials === "object" && !Array.isArray(body.credentials)
        ? (body.credentials as Record<string, unknown>)
        : {};

    if (provider === "google_ads_mcc") {
      return jsonOk(await handleMcc(action, credentials, body.mappings));
    }
    if (!(PROVIDERS as string[]).includes(provider)) return jsonError("Unknown provider.");
    const storeId = String(body.storeId ?? "");
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const applyToAllStores = body.applyToAllStores !== false;
    return jsonOk(await handleStoreProvider(action, store, provider as Provider, credentials, applyToAllStores));
  } catch (error) {
    return fail(error);
  }
}

/** Test reads the secret already stored for this store. Client fields are ignored. */
function applyStoredTestSecret(
  provider: Provider,
  store: StoreDTO,
  previous: Record<string, string>,
  next: Record<string, string>,
) {
  if (provider === "gmail") {
    next.senderAlias = senderAliasForStore(store, previous.senderAlias);
    return;
  }
  if (provider === "shopify" && !next.domain?.trim() && store.shopDomain) {
    next.domain = store.shopDomain;
  }
}

async function handleStoreProvider(
  action: "save" | "test",
  store: StoreDTO,
  provider: Provider,
  credentials: Record<string, unknown>,
  applyToAllStores: boolean,
) {
  const storeId = store.id;
  const previous = (await readProviderSecret(storeId, provider)) ?? {};
  const next = { ...previous };

  if (action === "test") {
    applyStoredTestSecret(provider, store, previous, next);
  } else if (provider === "gmail") {
    const incomingAlias = text(credentials.senderAlias, 160);
    if (incomingAlias && aliasOwnedByAnotherStore(incomingAlias, storeId, await listStores())) {
      throw new Error("That sender alias belongs to another store. Nothing was saved.");
    }
    next.clientId = keep(text(credentials.clientId, 300), previous.clientId);
    next.clientSecret = keep(text(credentials.clientSecret, 500), previous.clientSecret);
    next.refreshToken = keep(text(credentials.refreshToken, 2000), previous.refreshToken);
    next.senderAlias = keep(incomingAlias, senderAliasForStore(store, previous.senderAlias));
    if (text(credentials.clientId, 300) || text(credentials.clientSecret, 500)) next.useAppClient = "false";
    if (!resolveStoredGmail(next)) {
      throw new Error("Connect with Google, or add a client ID, secret, and refresh token under Advanced.");
    }
    if (next.senderAlias && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.senderAlias)) {
      throw new Error("Sender alias must be an email address.");
    }
  } else if (provider === "shopify") {
    const domain = text(credentials.domain, 200);
    next.domain = domain ? normalizeShopDomain(domain) : previous.domain || "";
    next.clientId = keep(text(credentials.clientId, 300), previous.clientId);
    next.clientSecret = keep(text(credentials.clientSecret, 500), previous.clientSecret);
    next.accessToken = keep(text(credentials.accessToken, 500), previous.accessToken);
    delete next.tokenCache;
    if (!shopifyCredentialsReady(next)) {
      throw new Error("Shopify needs a myshopify.com domain and either a client ID and secret, or a legacy Admin API access token.");
    }
  } else if (provider === "google_ads") {
    next.customerId = normalizeOptionalAdsId(text(credentials.customerId, 40), previous.customerId);
    next.loginCustomerId = normalizeOptionalAdsId(text(credentials.loginCustomerId, 40), previous.loginCustomerId);
    next.developerToken = keep(text(credentials.developerToken, 500), previous.developerToken);
    if (!next.refreshToken) {
      throw new Error("Connect with Google on the Gmail card before saving Google Ads settings.");
    }
  } else if (provider === "cj") {
    next.apiKey = keep(text(credentials.apiKey, 2000), previous.apiKey);
    if (!next.apiKey) throw new Error("CJ needs an API key.");
  } else {
    next.clientId = keep(text(credentials.clientId, 300), previous.clientId);
    next.clientSecret = keep(text(credentials.clientSecret, 500), previous.clientSecret);
    const environment = text(credentials.environment, 20);
    next.environment = environment === "live" || environment === "sandbox" ? environment : previous.environment || "sandbox";
    if (!next.clientId || !next.clientSecret) throw new Error("PayPal needs a client ID and secret.");
  }

  let storage: "postgres" | "memory" | "none" = "none";
  if (action === "save") {
    storage = await writeProviderSecret(storeId, provider, next);
    if (provider === "cj" && applyToAllStores) {
      const all = await listStores();
      for (const other of all) {
        if (other.id === storeId) continue;
        await writeProviderSecret(other.id, "cj", next);
      }
    }
    if (provider === "gmail" && next.senderAlias) {
      await updateStore(storeId, { senderAlias: next.senderAlias });
    }
  }

  let test: { ok: boolean; message: string } | null = null;
  if (action === "test") {
    test = await runStoreTest(storeId, provider, next);
    await markProviderTest(storeId, provider, test.ok, test.message);
  }

  const connections = await listConnections(storeId);
  const connection = connections.find((item) => item.provider === provider);
  return {
    connection,
    storage: action === "save" ? storage : connection?.storage ?? "none",
    test,
    message:
      action === "save"
        ? storage === "postgres"
          ? "Saved and encrypted in Postgres."
          : "Held in this server process only. Connect Postgres and ENCRYPTION_KEY before you rely on it."
        : test?.message,
  };
}

async function runStoreTest(storeId: string, provider: Provider, secret: Record<string, string>) {
  if (provider === "gmail") {
    const gmail = resolveStoredGmail(secret);
    if (!gmail) return { ok: false, message: "Gmail is missing a refresh token or the app OAuth client." };
    const tested = await testGmailConnection(gmail);
    if (tested.sendAs) await saveSendAsStatus(storeId, tested.sendAs);
    return { ok: tested.ok, message: tested.message };
  }
  if (provider === "shopify") {
    return testShopifyConnection(storeId, {
      domain: secret.domain,
      accessToken: secret.accessToken,
      clientId: secret.clientId,
      clientSecret: secret.clientSecret,
    });
  }
  if (provider === "google_ads") {
    const developerToken = secret.developerToken?.trim() || process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() || "";
    const refreshToken = secret.refreshToken?.trim() || "";
    const useApp = secret.useAppClient === "true";
    const clientId = (useApp ? process.env.GOOGLE_CLIENT_ID : secret.clientId)?.trim() ?? "";
    const clientSecret = (useApp ? process.env.GOOGLE_CLIENT_SECRET : secret.clientSecret)?.trim() ?? "";
    if (!refreshToken || !clientId || !clientSecret) {
      return { ok: false, message: "Connect with Google before testing Google Ads." };
    }
    const mcc = await readMccSecret();
    const loginCustomerId = loginCustomerIdForStore(await getStore(storeId).then((store) => store || { id: storeId, brandKey: "" }), secret.loginCustomerId, mcc?.managerAccountId);
    if (loginCustomerId && secret.loginCustomerId !== loginCustomerId) {
      await writeProviderSecret(storeId, "google_ads", { ...secret, loginCustomerId });
    }
    const tested = await testStoreGoogleAds({
      clientId,
      clientSecret,
      refreshToken,
      developerToken,
      loginCustomerId,
      customerId: secret.customerId,
    });
    if (tested.ok && tested.spend) await saveAdsAutoSpend(storeId, [tested.spend]).catch(() => undefined);
    return { ok: tested.ok, message: tested.message };
  }
  if (provider === "cj") return testCj({ apiKey: secret.apiKey });
  return testPayPal({
    clientId: secret.clientId,
    clientSecret: secret.clientSecret,
    environment: (secret.environment === "live" ? "live" : "sandbox") as PayPalEnvironment,
  });
}

async function handleMcc(action: "save" | "test", credentials: Record<string, unknown>, mappings: unknown) {
  if (Array.isArray(mappings)) {
    for (const mapping of mappings) {
      if (!mapping || typeof mapping !== "object") continue;
      const record = mapping as { storeId?: unknown; adsCustomerId?: unknown };
      const storeId = String(record.storeId ?? "");
      if (!storeId) continue;
      const adsCustomerId = normalizeAdsId(typeof record.adsCustomerId === "string" ? record.adsCustomerId : "");
      await updateStore(storeId, { adsCustomerId });
    }
  }

  const previous = (await readMccSecret()) ?? {
    managerAccountId: "",
    developerToken: "",
    clientId: "",
    clientSecret: "",
    refreshToken: "",
  };
  const manager = text(credentials.managerAccountId, 40);
  const next: MccSecret = {
    managerAccountId: manager ? normalizeAdsId(manager) || "" : previous.managerAccountId,
    developerToken: keep(text(credentials.developerToken, 500), previous.developerToken),
    clientId: keep(text(credentials.clientId, 300), previous.clientId),
    clientSecret: keep(text(credentials.clientSecret, 500), previous.clientSecret),
    refreshToken: keep(text(credentials.refreshToken, 2000), previous.refreshToken),
  };

  const hasSecrets = Boolean(next.clientId && next.clientSecret && next.refreshToken && next.managerAccountId);
  let storage: "postgres" | "memory" | "none" = "none";
  if (action === "save" && next.managerAccountId) storage = await writeMccSecret(next);

  let test: { ok: boolean; message: string } | null = null;
  if (action === "test") {
    if (!hasSecrets) throw new Error("MCC needs a manager account ID, client ID, client secret, and refresh token. A developer token is optional.");
    test = await testMcc(next);
    await markMccTest(test.ok, test.message);
  }

  const mcc = await getMcc();
  return {
    mcc,
    storage: action === "save" ? (hasSecrets ? storage : mcc.storage) : mcc.storage,
    test,
    message:
      action === "test"
        ? test?.message
        : next.managerAccountId
          ? storage === "postgres"
            ? "Manager account ID saved."
            : "Manager account ID held in this server process only."
          : "Child account IDs saved.",
  };
}
