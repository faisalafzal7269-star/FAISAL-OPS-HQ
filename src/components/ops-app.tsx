"use client";

import {
  BarChart3,
  Cable,
  ChevronDown,
  Inbox,
  LineChart,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Tags,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ConnectionPublic, MccPublic, StoreDTO, TicketDTO, WorkspaceId } from "@/lib/types";
import { SignOutControl } from "./auth-buttons";
import { ConnectionsWorkspace } from "./connections-workspace";
import { OverviewWorkspace } from "./overview-workspace";
import { PnlWorkspace } from "./pnl-workspace";
import { RoadmapWorkspace } from "./roadmap-workspace";
import { UploadWorkspace } from "./upload-workspace";
import { SupportInbox } from "./support-inbox";
import { TechnicianWorkspace } from "./technician-workspace";
import { ACCENT, BrandMark, Button, Modal, Pill, api, cn } from "./ui";

const NAV: Array<{ id: WorkspaceId; label: string; phase: string; icon: typeof Inbox }> = [
  { id: "overview", label: "Store Overview", phase: "Live", icon: BarChart3 },
  { id: "support", label: "Customer Support", phase: "Live", icon: Inbox },
  { id: "connections", label: "Connections & MCC", phase: "Live", icon: Cable },
  { id: "listing", label: "Product Listing", phase: "Phase 2", icon: Tags },
  { id: "pnl", label: "P&L & COGS", phase: "Phase 2", icon: LineChart },
  { id: "research", label: "Product Uploader", phase: "Live", icon: Search },
  { id: "technician", label: "Store Technician", phase: "Live", icon: Wrench },
];

const CACHE_KEY = "faisal-ops-hq-v3";

function storeLine(store: { website: string; senderAlias: string }) {
  return store.website ? `${store.website} · ${store.senderAlias}` : store.senderAlias;
}

function keepStore(store: StoreDTO) {
  const retired = new Set(["store_valden", "store_noa", "valden-atelier", "noa-paris", "valden", "noa"]);
  return !retired.has(store.id) && !retired.has(store.slug) && !retired.has(store.brandKey);
}

type Toast = { id: number; message: string; tone: "ok" | "warn" };
type Cache = { tickets?: TicketDTO[]; stores?: StoreDTO[]; activeId?: string };

function readCache(): Cache {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_KEY) || "{}") as Cache;
  } catch {
    return {};
  }
}

function liveTickets(server: TicketDTO[]) {
  return server.filter((ticket) => !ticket.customerEmail.toLowerCase().endsWith("@example.com") && !ticket.orderNumber.toUpperCase().startsWith("DEMO"));
}

function mergeStores(server: StoreDTO[], local: StoreDTO[]) {
  const map = new Map(server.filter(keepStore).map((store) => [store.id, store]));
  for (const store of local) if (keepStore(store) && !map.has(store.id)) map.set(store.id, store);
  return [...map.values()];
}

export function OpsApp({
  demo,
  demoReason,
  ownerEmail,
  initialWorkspace = "support",
}: {
  demo: boolean;
  demoReason: "missing" | "forced";
  ownerEmail: string;
  initialWorkspace?: WorkspaceId;
}) {
  const [workspace, setWorkspace] = useState<WorkspaceId>(initialWorkspace);
  const [stores, setStores] = useState<StoreDTO[]>([]);
  const [tickets, setTickets] = useState<TicketDTO[]>([]);
  const [activeId, setActiveId] = useState("");
  const [connections, setConnections] = useState<ConnectionPublic[]>([]);
  const [connectionsFor, setConnectionsFor] = useState("");
  const [connectionsError, setConnectionsError] = useState<string | null>(null);
  const [mcc, setMcc] = useState<MccPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [demoSignOut, setDemoSignOut] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const hydrated = useRef(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef("");
  const connectionLoad = useRef(0);
  const connectionAbort = useRef<AbortController | null>(null);

  const active = stores.find((store) => store.id === activeId) ?? stores[0];
  if (activeId && activeIdRef.current !== activeId) activeIdRef.current = activeId;

  function notify(message: string, tone: "ok" | "warn" = "ok") {
    const id = Date.now();
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4500);
  }

  async function loadConnections(storeId: string) {
    if (!storeId || activeIdRef.current !== storeId) return;
    const requestId = ++connectionLoad.current;
    connectionAbort.current?.abort();
    const controller = new AbortController();
    connectionAbort.current = controller;
    setConnectionsError(null);
    try {
      const result = await api<{ connections: ConnectionPublic[]; mcc: MccPublic; ai: { configured: boolean } }>(
        `/api/connections?storeId=${encodeURIComponent(storeId)}`,
        { signal: controller.signal },
      );
      if (requestId !== connectionLoad.current || activeIdRef.current !== storeId) return;
      setConnections(result.connections);
      setConnectionsFor(storeId);
      setMcc(result.mcc);
      setConnectionsError(null);
    } catch (error) {
      if (controller.signal.aborted || requestId !== connectionLoad.current || activeIdRef.current !== storeId) return;
      const message = error instanceof Error ? error.message : "Could not load connections.";
      setConnectionsError(message);
      setConnections([]);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [storeResult, ticketResult] = await Promise.all([
          api<{ stores: StoreDTO[] }>("/api/stores"),
          api<{ tickets: TicketDTO[] }>("/api/tickets"),
        ]);
        if (cancelled) return;
        const cache = readCache();
        const nextStores = mergeStores(storeResult.stores, cache.stores ?? []);
        const nextTickets = liveTickets(ticketResult.tickets);
        const params = new URLSearchParams(window.location.search);
        const gmailStore = params.get("gmail") === "ok" || params.get("gmail") === "error" ? params.get("storeId") ?? "" : "";
        const nextActive =
          gmailStore && nextStores.some((store) => store.id === gmailStore)
            ? gmailStore
            : cache.activeId && nextStores.some((store) => store.id === cache.activeId)
              ? cache.activeId
              : nextStores[0]?.id ?? "";
        setStores(nextStores);
        setTickets(nextTickets);
        activeIdRef.current = nextActive;
        setActiveId(nextActive);
        if (nextActive) await loadConnections(nextActive);
        hydrated.current = true;
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load the HQ.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ stores, activeId }));
  }, [tickets, stores, activeId]);

  useEffect(() => {
    if (loading) return;
    const params = new URLSearchParams(window.location.search);
    const gmail = params.get("gmail");
    if (gmail !== "ok" && gmail !== "error") return;
    const storeId = params.get("storeId");
    if (storeId && storeId !== activeIdRef.current) {
      activeIdRef.current = storeId;
      setActiveId(storeId);
      setConnections([]);
      setConnectionsFor("");
      void loadConnections(storeId);
    } else if (storeId) {
      void loadConnections(storeId);
    }
    setWorkspace("connections");
    const message = params.get("message") || (gmail === "ok" ? "Gmail connected." : "Gmail connection failed.");
    notify(message, gmail === "ok" ? "ok" : "warn");
    window.history.replaceState(null, "", window.location.pathname);
  }, [loading]);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!switcherRef.current?.contains(event.target as Node)) setSwitcherOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, []);

  async function chooseStore(id: string) {
    setSwitcherOpen(false);
    if (id === activeIdRef.current && connectionsFor === id) return;
    activeIdRef.current = id;
    setActiveId(id);
    setConnections([]);
    setConnectionsFor("");
    try {
      await loadConnections(id);
    } catch (loadError) {
      notify(loadError instanceof Error ? loadError.message : "Could not load connections.", "warn");
    }
  }

  function replaceTicket(ticket: TicketDTO) {
    setTickets((current) => {
      const exists = current.some((item) => item.id === ticket.id);
      const next = exists ? current.map((item) => (item.id === ticket.id ? { ...item, ...ticket } : item)) : [...current, ticket];
      return next;
    });
  }

  async function syncInbox() {
    if (!active) return;
    const storeId = active.id;
    setSyncing(true);
    const started = Date.now();
    let stalls = 0;
    try {
      let done = false;
      while (!done && Date.now() - started < 8 * 60 * 1000 && stalls < 6) {
        const result = await api<{
          message: string;
          mode: string;
          tickets?: TicketDTO[];
          syncedAt?: string | null;
          syncError?: string | null;
          done?: boolean;
          busy?: boolean;
          imported?: number;
          updated?: number;
        }>(`/api/gmail/sync?storeId=${encodeURIComponent(storeId)}`, {
          method: "POST",
          body: "{}",
          signal: AbortSignal.timeout(25_000),
        });
        if (result.busy) {
          stalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 3000));
          continue;
        }
        stalls = 0;
        done = Boolean(result.done || result.mode === "demo" || result.syncError);
        if ((result.imported ?? 0) > 0 || (result.updated ?? 0) > 0 || result.tickets) {
          const listed = result.tickets
            ? { tickets: result.tickets }
            : await api<{ tickets: TicketDTO[] }>(`/api/tickets?storeId=${encodeURIComponent(storeId)}`);
          setTickets((current) => [...current.filter((ticket) => ticket.storeId !== storeId), ...listed.tickets]);
        }
        setStores((current) =>
          current.map((store) =>
            store.id === storeId
              ? { ...store, gmailSyncedAt: result.syncedAt ?? store.gmailSyncedAt, gmailSyncError: result.syncError ?? null }
              : store,
          ),
        );
        if (done || result.syncError) notify(result.message, result.mode === "demo" || result.syncError ? "warn" : "ok");
      }
      if (!done) notify("Inbox sync is still catching up. Open the store again to continue.", "ok");
    } catch (syncError) {
      notify(syncError instanceof Error ? syncError.message : "Sync failed.", "warn");
    } finally {
      setSyncing(false);
    }
  }

  const syncedStores = useRef(new Set<string>());
  useEffect(() => {
    if (loading || !active || workspace !== "support") return;
    if (syncedStores.current.has(active.id)) return;
    syncedStores.current.add(active.id);
    void syncInbox();
  }, [loading, active?.id, workspace]);

  const connectionsReady = Boolean(active && connectionsFor === active.id);
  const gmail = connectionsReady ? connections.find((item) => item.provider === "gmail") : undefined;
  const shopify = connectionsReady ? connections.find((item) => item.provider === "shopify") : undefined;

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      {demo && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950">
          {demoReason === "forced"
            ? "DEMO_MODE=true. Sign-in is bypassed so you can preview the HQ. Set DEMO_MODE=false to lock it to OWNER_EMAIL, then redeploy."
            : "Preview mode. You can use the whole HQ. Replies are not emailed, and store keys are not kept in Postgres until DATABASE_URL, ENCRYPTION_KEY, and Google OAuth are set. Redeploy after you add them."}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 flex-col bg-slate-950 text-slate-300 md:flex">
          <div className="flex items-center gap-3 px-4 py-4">
            <BrandMark />
            <div>
              <p className="text-sm font-semibold text-white">Faisal Ops</p>
              <p className="text-xs text-slate-400">Operations HQ</p>
            </div>
          </div>
          <nav className="flex-1 space-y-1 px-3">
            <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">Workspaces</p>
            {NAV.map((item) => {
              const Icon = item.icon;
              const selected = workspace === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setWorkspace(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
                    selected ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className={cn("text-[10px]", item.phase === "Live" ? "text-emerald-300" : "text-slate-500")}>{item.phase}</span>
                </button>
              );
            })}
          </nav>
          <p className="px-4 py-4 text-xs text-slate-500">Private · Phase 1</p>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4">
            <div ref={switcherRef} className="relative">
              <button
                type="button"
                onClick={() => setSwitcherOpen((open) => !open)}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
              >
                <span className={cn("h-2.5 w-2.5 rounded-full", active ? ACCENT[active.brandKey] : "bg-slate-300")} />
                <span>
                  <span className="block text-sm font-medium text-slate-950">{active?.name ?? "No store"}</span>
                  <span className="block text-[11px] text-slate-500">{active ? storeLine(active) : ""}</span>
                </span>
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
              {switcherOpen && (
                <div className="absolute left-0 z-30 mt-1 w-80 rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200">
                  {stores.map((store) => (
                    <button
                      key={store.id}
                      type="button"
                      onClick={() => void chooseStore(store.id)}
                      className="flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <span className={cn("mt-1.5 h-2.5 w-2.5 rounded-full", ACCENT[store.brandKey])} />
                      <span>
                        <span className="block text-sm font-medium text-slate-900">
                          {store.name}
                          <span className="ml-2 text-[11px] font-normal text-slate-400">{store.currency}</span>
                        </span>
                        <span className="block text-xs text-slate-500">{storeLine(store)}</span>
                        {store.shopDomain && <span className="block text-[11px] text-slate-400">{store.shopDomain}</span>}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      setAddOpen(true);
                    }}
                    className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-slate-50"
                  >
                    <Plus className="h-4 w-4" /> Add store
                  </button>
                </div>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Pill tone={gmail?.status === "CONNECTED" ? "emerald" : "slate"}>
                {connectionsReady ? `Gmail ${gmail?.status === "CONNECTED" ? "connected" : "not connected"}` : "Gmail …"}
              </Pill>
              <Pill tone={shopify?.status === "CONNECTED" ? "emerald" : "slate"}>
                {connectionsReady ? `Shopify ${shopify?.status === "CONNECTED" ? "connected" : "not connected"}` : "Shopify …"}
              </Pill>
              <Button variant="secondary" type="button" onClick={() => void syncInbox()} disabled={syncing || !active}>
                {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Sync inbox
              </Button>
              <span className="hidden items-center gap-2 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 lg:inline-flex">
                <Shield className="h-3.5 w-3.5" />
                Owner{ownerEmail ? ` · ${ownerEmail}` : ""}
              </span>
              {demo ? (
                <Button variant="ghost" type="button" onClick={() => setDemoSignOut(true)}>
                  <LogOut className="h-4 w-4" /> Sign out
                </Button>
              ) : (
                <SignOutControl />
              )}
            </div>
          </header>
          <div className="flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setWorkspace(item.id)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs",
                  workspace === item.id ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <main className="min-h-0 flex-1">
            {loading ? (
              <div className="grid h-full place-items-center text-sm text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading HQ
              </div>
            ) : error ? (
              <div className="p-8 text-sm text-rose-700">{error}</div>
            ) : !active || !mcc ? (
              <div className="p-8 text-sm text-slate-500">No store is available yet.</div>
            ) : workspace === "overview" ? (
              <OverviewWorkspace key={active.id} store={active} stores={stores.filter(keepStore)} />
            ) : workspace === "support" ? (
              <SupportInbox key={active.id} store={active} tickets={tickets} onTicket={replaceTicket} onNotify={notify} />
            ) : workspace === "connections" ? (
              <ConnectionsWorkspace
                store={active}
                stores={stores}
                connections={connectionsReady ? connections : []}
                ready={connectionsReady}
                loadError={connectionsError}
                onRetry={() => loadConnections(active.id)}
                mcc={mcc}
                onReload={() => loadConnections(activeIdRef.current)}
                onStores={setStores}
                onNotify={notify}
                onSync={syncInbox}
              />
            ) : workspace === "research" ? (
              <UploadWorkspace store={active} stores={stores.filter(keepStore)} />
            ) : workspace === "technician" ? (
              <TechnicianWorkspace store={active} stores={stores.filter(keepStore)} />
            ) : workspace === "pnl" ? (
              <PnlWorkspace key={active.id} store={active} />
            ) : (
              <RoadmapWorkspace workspace={workspace} />
            )}
          </main>
        </div>
      </div>
      <div className="pointer-events-none fixed bottom-4 right-4 z-40 flex w-80 flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto rounded-xl px-3 py-2 text-sm shadow-lg ring-1",
              toast.tone === "warn" ? "bg-amber-50 text-amber-950 ring-amber-200" : "bg-slate-950 text-white ring-slate-800",
            )}
          >
            {toast.message}
          </div>
        ))}
      </div>
      {addOpen && (
        <AddStoreModal
          onClose={() => setAddOpen(false)}
          onCreated={(store) => {
            setStores((current) => [...current, store]);
            activeIdRef.current = store.id;
            setActiveId(store.id);
            setConnections([]);
            setConnectionsFor("");
            setAddOpen(false);
            void loadConnections(store.id);
            notify(`${store.name} added.`);
          }}
        />
      )}
      {demoSignOut && (
        <Modal title="Sign out" onClose={() => setDemoSignOut(false)}>
          <p className="text-sm leading-6 text-slate-600">
            Google sign-in is not active in preview mode, so there is no session to end. When OAuth is configured, this button signs out of the HQ.
          </p>
          <div className="mt-4 flex justify-end">
            <Button type="button" onClick={() => setDemoSignOut(false)}>
              Close
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function AddStoreModal({ onClose, onCreated }: { onClose: () => void; onCreated: (store: StoreDTO) => void }) {
  const [name, setName] = useState("");
  const [brandKey, setBrandKey] = useState<StoreDTO["brandKey"]>("custom");
  const [senderAlias, setSenderAlias] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ store: StoreDTO }>("/api/stores", {
        method: "POST",
        body: JSON.stringify({ name, brandKey, senderAlias }),
      });
      onCreated(result.store);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Could not add the store.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Add store" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-sm text-slate-600">
          Store name
          <input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400" />
        </label>
        <label className="block text-sm text-slate-600">
          Brand
          <select
            value={brandKey}
            onChange={(event) => setBrandKey(event.target.value as StoreDTO["brandKey"])}
            className="mt-1 w-full rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200"
          >
            <option value="curvay">Curvay</option>
            <option value="drenn">The Drenn</option>
            <option value="blank19">BLANK19</option>
            <option value="custom">Other</option>
          </select>
        </label>
        <label className="block text-sm text-slate-600">
          Sender alias
          <input
            value={senderAlias}
            onChange={(event) => setSenderAlias(event.target.value)}
            placeholder="hello@brand.com"
            className="mt-1 w-full rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
          />
        </label>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add store
          </Button>
        </div>
      </div>
    </Modal>
  );
}
