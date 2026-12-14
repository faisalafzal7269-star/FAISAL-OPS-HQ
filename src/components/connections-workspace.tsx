"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatWhen } from "@/lib/format";
import type { ConnectionPublic, MccPublic, Provider, StoreDTO } from "@/lib/types";
import { Button, Pill, api, cn } from "./ui";

type FormState = Record<string, string>;
type CardNotice = { ok: boolean; message: string; at?: string | null };

function formFromConnection(connection: ConnectionPublic, suggestedDomain: string | null, loginDefault = ""): FormState {
  return {
    environment: connection.fields.environment ?? "sandbox",
    senderAlias: connection.fields.senderAlias ?? "",
    domain: connection.fields.domain || (connection.provider === "shopify" ? suggestedDomain ?? "" : ""),
    customerId: connection.fields.customerId ?? "",
    loginCustomerId: connection.fields.loginCustomerId || loginDefault,
  };
}

const BLURBS: Record<Provider, string> = {
  gmail:
    "Connect the brand Gmail with Google. The same consent also grants Google Ads for this store. The sender alias is the From address. Manual tokens stay under Advanced.",
  google_ads:
    "Uses the Google account from Connect with Google. Customer ID is this store's Ads account. Login customer ID is the MCC, when calls go through a manager account.",
  shopify:
    "Store domain plus the Dev Dashboard client ID and secret. The HQ exchanges those for a short-lived Admin API token. A legacy permanent access token still works if you have one.",
  cj: "One CJ account is shared by every store. The key is saved encrypted for Phase 2 cost of goods. The inbox does not call CJ.",
  paypal: "Client ID and secret for dispute monitoring. Curvay only. Choose live or sandbox.",
};

export function ConnectionsWorkspace({
  store,
  stores,
  connections,
  ready,
  loadError,
  onRetry,
  mcc,
  onReload,
  onStores,
  onNotify,
  onSync,
}: {
  store: StoreDTO;
  stores: StoreDTO[];
  connections: ConnectionPublic[];
  ready: boolean;
  loadError: string | null;
  onRetry: () => void;
  mcc: MccPublic;
  onReload: () => Promise<void>;
  onStores: (stores: StoreDTO[]) => void;
  onNotify: (message: string, tone?: "ok" | "warn") => void;
  onSync: () => Promise<void>;
}) {
  return (
    <div className="h-full overflow-y-auto px-6 py-6" data-store-id={store.id}>
      <div className="mx-auto max-w-5xl">
        <h2 className="text-lg font-semibold text-slate-950">Connections</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">
          Credentials for {store.name} are encrypted with AES-256-GCM before they touch Postgres. The browser only ever sees masked values.
        </p>
        {loadError && !ready ? (
          <div className="mt-8 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-950 ring-1 ring-rose-200">
            <p>{loadError}</p>
            <button type="button" className="mt-2 font-medium underline" onClick={onRetry}>
              Try again
            </button>
          </div>
        ) : ready ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {connections
              .filter((connection) => connection.provider !== "paypal" || store.brandKey === "curvay")
              .map((connection) => (
              <ConnectionCard
                key={`${store.id}:${connection.provider}`}
                store={store}
                suggestedDomain={store.shopDomain}
                connection={connection}
                onReload={onReload}
                onNotify={onNotify}
                onSync={onSync}
              />
            ))}
          </div>
        ) : (
          <div className="mt-8 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading {store.name} connections
          </div>
        )}
        <MccCard stores={stores} mcc={mcc} onReload={onReload} onStores={onStores} onNotify={onNotify} />
      </div>
    </div>
  );
}

function ConnectionCard({
  store,
  suggestedDomain,
  connection,
  onReload,
  onNotify,
  onSync,
}: {
  store: StoreDTO;
  suggestedDomain: string | null;
  connection: ConnectionPublic;
  onReload: () => Promise<void>;
  onNotify: (message: string, tone?: "ok" | "warn") => void;
  onSync: () => Promise<void>;
}) {
  const storeId = store.id;
  const [form, setForm] = useState<FormState>(() =>
    formFromConnection(connection, suggestedDomain, store.brandKey === "curvay" || store.brandKey === "blank19" ? "115-308-4478" : ""),
  );
  const [status, setStatus] = useState(connection.status);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<CardNotice | null>(() =>
    connection.lastTestMessage
      ? { ok: connection.status !== "ERROR", message: connection.lastTestMessage, at: connection.lastTestedAt }
      : connection.lastError
        ? { ok: false, message: connection.lastError, at: connection.lastTestedAt }
        : null,
  );
  const [advanced, setAdvanced] = useState(false);
  const [shareCj, setShareCj] = useState(true);

  useEffect(() => {
    setStatus(connection.status);
  }, [connection.status, connection.lastTestedAt]);

  function set(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(action: "save" | "test") {
    setBusy(action);
    try {
      const credentials: Record<string, string> = {};
      if (action === "save") {
        for (const [key, value] of Object.entries(form)) {
          if (value.trim()) credentials[key] = value.trim();
        }
      }
      const response = await api<{ message?: string; test?: { ok: boolean; message: string } | null }>("/api/connections", {
        method: "POST",
        body: JSON.stringify({
          storeId,
          provider: connection.provider,
          action,
          credentials,
          applyToAllStores: connection.provider === "cj" ? shareCj : undefined,
        }),
      });
      const message = response.test?.message || response.message || (action === "save" ? "Saved." : "Done.");
      const ok = response.test ? response.test.ok : true;
      setNotice({ ok, message, at: new Date().toISOString() });
      if (ok) setStatus("CONNECTED");
      onNotify(message, ok ? "ok" : "warn");
      await onReload();
      setForm((current) => ({
        environment: current.environment,
        senderAlias: current.senderAlias,
        domain: current.domain,
        customerId: current.customerId,
        loginCustomerId: current.loginCustomerId,
      }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      setNotice({ ok: false, message, at: new Date().toISOString() });
      onNotify(message, "warn");
    } finally {
      setBusy(null);
    }
  }

  const title = {
    gmail: "Gmail",
    shopify: "Shopify Admin API",
    cj: "CJ Dropshipping",
    paypal: "PayPal",
    google_ads: "Google Ads",
  }[connection.provider];

  return (
    <article className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-slate-950">{title}</h3>
        <StatusPill status={status} />
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-500">{BLURBS[connection.provider]}</p>
      <div className="mt-3 space-y-2">
        {connection.provider === "gmail" && (
          <>
            {connection.fields.connectedEmail && (
              <p className="text-sm font-medium text-emerald-800">Connected as {connection.fields.connectedEmail}</p>
            )}
            {connection.fields.sendAsVerified && connection.fields.sendAsAlias ? (
              <p className="text-sm font-medium text-emerald-800">Sends as {connection.fields.sendAsAlias} ✓</p>
            ) : connection.fields.sendAsWarning ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">{connection.fields.sendAsWarning}</p>
            ) : null}
            <a
              href={`/api/connections/gmail/start?storeId=${encodeURIComponent(storeId)}`}
              className="inline-flex items-center justify-center rounded-lg bg-slate-950 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Connect with Google
            </a>
              <Field
              label="Sender alias"
              value={form.senderAlias ?? ""}
              onChange={(value) => set("senderAlias", value)}
              placeholder={store.brandKey === "blank19" ? "hello@blank19.com" : "hello@brand.com"}
              inputProps={{ "data-sender-alias": store.id }}
            />
            <button type="button" className="text-xs font-medium text-slate-500 underline" onClick={() => setAdvanced((open) => !open)}>
              {advanced ? "Hide advanced" : "Advanced"}
            </button>
            {advanced && (
              <>
                <Field label="OAuth client ID" value={form.clientId ?? ""} onChange={(value) => set("clientId", value)} placeholder={connection.fields.clientIdMasked ?? "Uses the HQ Google client"} />
                <SecretField label="OAuth client secret" saved={connection.fields.hasClientSecret && !connection.fields.useAppClient} value={form.clientSecret ?? ""} onChange={(value) => set("clientSecret", value)} />
                <SecretField label="Refresh token" saved={connection.fields.hasRefreshToken} value={form.refreshToken ?? ""} onChange={(value) => set("refreshToken", value)} />
              </>
            )}
          </>
        )}
        {connection.provider === "shopify" && (
          <>
            <Field label="Store domain" value={form.domain ?? ""} onChange={(value) => set("domain", value)} placeholder="your-store.myshopify.com" />
            <Field label="Client ID" value={form.clientId ?? ""} onChange={(value) => set("clientId", value)} placeholder={connection.fields.clientIdMasked ?? ""} />
            <SecretField label="Client secret" saved={connection.fields.hasClientSecret} value={form.clientSecret ?? ""} onChange={(value) => set("clientSecret", value)} />
            <SecretField label="Legacy Admin API access token" saved={connection.fields.hasAccessToken} value={form.accessToken ?? ""} onChange={(value) => set("accessToken", value)} hint={connection.fields.accessTokenMasked} />
          </>
        )}
        {connection.provider === "google_ads" && (
          <>
            {connection.fields.connectedEmail ? (
              <p className="text-sm font-medium text-emerald-800">Connected via Google ({connection.fields.connectedEmail})</p>
            ) : (
              <p className="text-sm text-slate-600">Connect Gmail with Google to grant Ads access for this store.</p>
            )}
            <Field label="Customer ID" value={form.customerId ?? connection.fields.customerId ?? ""} onChange={(value) => set("customerId", value)} placeholder="123-456-7890" />
            <Field
              label="Login customer ID (MCC)"
              value={form.loginCustomerId ?? connection.fields.loginCustomerId ?? (store.brandKey === "curvay" || store.brandKey === "blank19" ? "115-308-4478" : "")}
              onChange={(value) => set("loginCustomerId", value)}
              placeholder="115-308-4478"
            />
            <SecretField
              label="Developer token"
              saved={connection.fields.developerTokenStored}
              value={form.developerToken ?? ""}
              onChange={(value) => set("developerToken", value)}
            />
            <p className="text-xs text-slate-500">A developer token is optional. Google ignores it. Ads access comes from the Cloud project that owns the OAuth client. The value is never shown again.</p>
          </>
        )}
        {connection.provider === "cj" && (
          <>
            <SecretField label="API key" saved={connection.fields.hasApiKey} value={form.apiKey ?? ""} onChange={(value) => set("apiKey", value)} hint={connection.fields.apiKeyMasked} />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={shareCj} onChange={(event) => setShareCj(event.target.checked)} />
              Use for all stores
            </label>
          </>
        )}
        {connection.provider === "paypal" && store.brandKey !== "curvay" && (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">Not used. PayPal dispute monitoring is only set up for Curvay.</p>
        )}
        {connection.provider === "paypal" && store.brandKey === "curvay" && (
          <>
            <Field label="Client ID" value={form.clientId ?? ""} onChange={(value) => set("clientId", value)} placeholder={connection.fields.clientIdMasked ?? ""} />
            <SecretField label="Secret" saved={connection.fields.hasClientSecret} value={form.clientSecret ?? ""} onChange={(value) => set("clientSecret", value)} />
            <div className="flex gap-2">
              {(["sandbox", "live"] as const).map((environment) => (
                <button
                  key={environment}
                  type="button"
                  onClick={() => set("environment", environment)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm capitalize",
                    (form.environment ?? "sandbox") === environment ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600",
                  )}
                >
                  {environment}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {connection.storage === "memory" && (
        <p className="mt-2 text-xs text-amber-800">Held in this server process only. Add Postgres to encrypt it at rest.</p>
      )}
      {notice && (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-sm leading-5",
            notice.ok ? "bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200" : "bg-rose-50 text-rose-950 ring-1 ring-rose-200",
          )}
          data-test-result={store.id}
        >
          {notice.message}
          {notice.at ? <span className="mt-1 block text-xs opacity-70">{formatWhen(notice.at)}</span> : null}
        </p>
      )}
      {connection.provider === "paypal" && store.brandKey !== "curvay" ? (
        <div className="mt-3">
          <Pill>Not used</Pill>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" type="button" disabled={busy !== null} onClick={() => void submit("save")}>
            {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save
          </Button>
          {connection.provider === "gmail" ? (
            <Button type="button" disabled={busy !== null} onClick={() => void submit("test")}>
              {busy === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Test connection
            </Button>
          ) : null}
          {connection.provider === "gmail" && (
            <Button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setBusy("sync");
                void onSync().finally(() => setBusy(null));
              }}
            >
              {busy === "sync" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Sync inbox now
            </Button>
          )}
          {connection.provider === "google_ads" && (
            <Button type="button" disabled={busy !== null} onClick={() => void submit("test")}>
              {busy === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Test
            </Button>
          )}
          {connection.provider !== "gmail" && connection.provider !== "google_ads" && (
            <Button type="button" disabled={busy !== null} onClick={() => void submit("test")}>
              {busy === "test" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Test connection
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

function MccCard({
  stores,
  mcc,
  onReload,
  onStores,
  onNotify,
}: {
  stores: StoreDTO[];
  mcc: MccPublic;
  onReload: () => Promise<void>;
  onStores: (stores: StoreDTO[]) => void;
  onNotify: (message: string, tone?: "ok" | "warn") => void;
}) {
  const [form, setForm] = useState<FormState>({});
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<CardNotice | null>(() =>
    mcc.lastError ? { ok: false, message: mcc.lastError } : null,
  );

  useEffect(() => {
    setForm({ managerAccountId: mcc.managerAccountId || "115-308-4478" });
    setMapping(Object.fromEntries(stores.map((store) => [store.id, store.adsCustomerId ?? ""])));
  }, [mcc, stores]);

  async function submit(action: "save" | "test") {
    setBusy(action);
    try {
      const credentials: Record<string, string> = {};
      for (const [key, value] of Object.entries(form)) {
        if (value.trim()) credentials[key] = value.trim();
      }
      const response = await api<{ message?: string; test?: { ok: boolean; message: string } | null; mcc: MccPublic }>("/api/connections", {
        method: "POST",
        body: JSON.stringify({
          provider: "google_ads_mcc",
          action,
          credentials,
          mappings: stores.map((store) => ({ storeId: store.id, adsCustomerId: mapping[store.id] ?? "" })),
        }),
      });
      const storesResponse = await api<{ stores: StoreDTO[] }>("/api/stores");
      onStores(storesResponse.stores);
      const message = response.test?.message || response.message || "Saved.";
      const ok = response.test ? response.test.ok : true;
      setNotice({ ok, message });
      onNotify(message, ok ? "ok" : "warn");
      await onReload();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      setNotice({ ok: false, message });
      onNotify(message, "warn");
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="mt-4 rounded-2xl bg-white p-4 shadow-card ring-1 ring-slate-200">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-950">Google Ads MCC</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Shared across every store. Map each brand to its child customer ID. Conversion goals, including which actions are primary or secondary, stay in the Google Ads UI.
          </p>
        </div>
        <StatusPill status={mcc.status} />
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <Field label="Manager account ID" value={form.managerAccountId ?? ""} onChange={(value) => setForm((current) => ({ ...current, managerAccountId: value }))} placeholder="123-456-7890" />
        <Field label="OAuth client ID" value={form.clientId ?? ""} onChange={(value) => setForm((current) => ({ ...current, clientId: value }))} placeholder={mcc.clientIdMasked ?? ""} />
        <SecretField label="Developer token" saved={mcc.hasDeveloperToken} value={form.developerToken ?? ""} onChange={(value) => setForm((current) => ({ ...current, developerToken: value }))} />
        <SecretField label="OAuth client secret" saved={mcc.hasClientSecret} value={form.clientSecret ?? ""} onChange={(value) => setForm((current) => ({ ...current, clientSecret: value }))} />
        <SecretField label="Refresh token" saved={mcc.hasRefreshToken} value={form.refreshToken ?? ""} onChange={(value) => setForm((current) => ({ ...current, refreshToken: value }))} />
      </div>
      <div className="mt-4 overflow-hidden rounded-xl ring-1 ring-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Store</th>
              <th className="px-3 py-2 font-medium">Child customer ID</th>
            </tr>
          </thead>
          <tbody>
            {stores.map((store) => (
              <tr key={store.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium text-slate-800">{store.name}</td>
                <td className="px-3 py-2">
                  <input
                    value={mapping[store.id] ?? ""}
                    onChange={(event) => setMapping((current) => ({ ...current, [store.id]: event.target.value }))}
                    placeholder="123-456-7890"
                    className="w-full rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mcc.storage === "memory" && <p className="mt-2 text-xs text-amber-800">MCC secrets are in this server process only.</p>}
      {notice && (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-sm leading-5",
            notice.ok ? "bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200" : "bg-rose-50 text-rose-950 ring-1 ring-rose-200",
          )}
        >
          {notice.message}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button variant="secondary" type="button" disabled={busy !== null} onClick={() => void submit("save")}>
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save MCC
        </Button>
        <Button type="button" disabled={busy !== null} onClick={() => void submit("test")}>
          Test MCC credentials
        </Button>
      </div>
    </article>
  );
}

function StatusPill({ status }: { status: string }) {
  if (status === "CONNECTED") return <Pill tone="emerald">Connected</Pill>;
  if (status === "ERROR") return <Pill tone="rose">Error</Pill>;
  return <Pill>Not connected</Pill>;
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  inputProps,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputProps?: Record<string, string>;
}) {
  return (
    <label className="block text-xs font-medium text-slate-600">
      {label}
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        {...inputProps}
        className="mt-1 w-full rounded-lg bg-slate-50 px-2.5 py-2 text-sm font-normal text-slate-900 ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
      />
    </label>
  );
}

function SecretField({
  label,
  value,
  onChange,
  saved,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  saved: boolean;
  hint?: string | null;
}) {
  return (
    <label className="block text-xs font-medium text-slate-600">
      {label}
      <input
        type="password"
        value={value}
        autoComplete="off"
        placeholder={saved ? `Saved ${hint ? `· ${hint}` : ""} · leave blank to keep` : "Not saved"}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg bg-slate-50 px-2.5 py-2 text-sm font-normal text-slate-900 ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
      />
    </label>
  );
}
