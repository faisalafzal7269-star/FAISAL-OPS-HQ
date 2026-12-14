"use client";

import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatMoney, formatWhen, relativeTime, safeHttpUrl } from "@/lib/format";
import { INBOX_FOLDERS, type MarketingChild } from "@/lib/inbox-folders";
import type { Language, OrderSnapshot, StoreDTO, TicketDTO, TicketStatus } from "@/lib/types";
import { Button, Modal, Pill, paymentTone, riskTone, api, cn } from "./ui";

const MARKETING_CHILDREN: MarketingChild[] = ["google_ads", "google_merchant", "klaviyo", "meta", "other_marketing"];

const CHIPS = [
  "Make warmer",
  "Offer 110% store credit",
  "Ask for photos",
  "Explain in transit",
  "Translate to DE",
  "Translate to ES",
];

const STATUS_LABEL: Record<TicketStatus, string> = {
  urgent: "Urgent",
  needs_reply: "Need Reply",
  return_request: "New Return Request",
  refund_pending: "⭐ Refund Pending",
  payments: "Payments",
  subscriptions: "Subscriptions",
  marketing: "Marketing",
  waiting: "Waiting",
  resolved: "Resolved",
  other: "Marketing",
};

type FilterId = "all" | "urgent" | TicketStatus | MarketingChild;

function matches(ticket: TicketDTO, filter: FilterId, query: string) {
  const haystack = [ticket.customerName, ticket.customerEmail, ticket.orderNumber, ticket.subject].join(" ").toLowerCase();
  if (query && !haystack.includes(query)) return false;
  if (filter === "all") return true;
  if (filter === "urgent") return ticket.status === "urgent" || ticket.chargebackRisk === "High";
  if (MARKETING_CHILDREN.includes(filter as MarketingChild)) {
    return (ticket.status === "marketing" || ticket.status === "other") && (ticket.category === filter || (filter === "other_marketing" && ticket.status === "other"));
  }
  if (filter === "marketing") return ticket.status === "marketing" || ticket.status === "other";
  return ticket.status === filter;
}

function sortTickets(tickets: TicketDTO[]) {
  const rank: Record<TicketStatus, number> = {
    urgent: 0,
    needs_reply: 1,
    return_request: 2,
    refund_pending: 3,
    waiting: 4,
    payments: 5,
    subscriptions: 6,
    marketing: 7,
    other: 8,
    resolved: 9,
  };
  const risk = { High: 0, Medium: 1, Low: 2 };
  return [...tickets].sort((a, b) => {
    const byStatus = rank[a.status] - rank[b.status];
    if (byStatus) return byStatus;
    const byRisk = risk[a.chargebackRisk] - risk[b.chargebackRisk];
    if (byRisk) return byRisk;
    return b.lastMessageAt.localeCompare(a.lastMessageAt);
  });
}

function FolderButton({
  id,
  label,
  color,
  count,
  selected,
  onSelect,
}: {
  id: FilterId;
  label: string;
  color: string;
  count: number;
  selected: boolean;
  onSelect: (id: FilterId) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12px]", selected ? "bg-slate-100 font-semibold text-slate-950" : "text-slate-700 hover:bg-slate-50")}
    >
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="text-[11px] text-slate-500">{count}</span>
    </button>
  );
}

export function SupportInbox({
  store,
  tickets,
  onTicket,
  onNotify,
}: {
  store: StoreDTO;
  tickets: TicketDTO[];
  onTicket: (ticket: TicketDTO) => void;
  onNotify: (message: string, tone?: "ok" | "warn") => void;
}) {
  const [filter, setFilter] = useState<FilterId>("needs_reply");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"queue" | "thread" | "order">("queue");
  const [draft, setDraft] = useState("");
  const [translation, setTranslation] = useState<string | null>(null);
  const [draftLanguage, setDraftLanguage] = useState<Language>("EN");
  const [subject, setSubject] = useState("");
  const [applied, setApplied] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [showEnglish, setShowEnglish] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [orderMode, setOrderMode] = useState<"demo" | "live" | null>(null);
  const [orderNote, setOrderNote] = useState<string | null>(null);
  const [command, setCommand] = useState("");

  const storeTickets = useMemo(() => tickets.filter((ticket) => ticket.storeId === store.id), [tickets, store.id]);
  const visible = useMemo(
    () => sortTickets(storeTickets.filter((ticket) => matches(ticket, filter, query.trim().toLowerCase()))),
    [storeTickets, filter, query],
  );
  const selected = storeTickets.find((ticket) => ticket.id === selectedId) ?? null;
  const orderLinked = Boolean(
    selected &&
      selected.order.orderNumber &&
      selected.order.orderNumber !== "—" &&
      (orderMode === "live" || selected.order.adminUrl || selected.order.lineItems.length > 0 || Number(selected.order.total) > 0),
  );
  const draftTicketId = selected?.id ?? "";
  const [draftSource, setDraftSource] = useState(draftTicketId);
  if (draftSource !== draftTicketId) {
    setDraftSource(draftTicketId);
    setDraft(selected?.draftBody ?? "");
    setTranslation(selected?.draftTranslation ?? null);
    setDraftLanguage(selected?.draftLanguage ?? "EN");
    setSubject(selected?.draftSubject ?? "");
    setApplied([]);
    setNotice(null);
    setShowEnglish(false);
    setCommand("");
    setConfirmSend(false);
    setOrderMode(null);
    setOrderNote(null);
  }

  useEffect(() => {
    setSelectedId((current) => {
      const mine = tickets.filter((ticket) => ticket.storeId === store.id);
      if (current && mine.some((ticket) => ticket.id === current)) return current;
      return sortTickets(mine)[0]?.id ?? null;
    });
  }, [store.id, tickets]);

  useEffect(() => {
    if (!selected || selected.storeId !== store.id) return;
    let cancelled = false;
    const params = new URLSearchParams({
      storeId: store.id,
      orderNumber: selected.orderNumber,
      email: selected.customerEmail,
      ticketId: selected.id,
    });
    api<{ mode: "demo" | "live"; message: string; order: OrderSnapshot; paymentMethod: string }>(
      `/api/shopify/order?${params.toString()}`,
    )
      .then((result) => {
        if (cancelled) return;
        setOrderMode(result.mode);
        setOrderNote(result.message);
        onTicket({ ...selected, order: result.order, paymentMethod: result.paymentMethod });
      })
      .catch(() => {
        if (!cancelled) setOrderMode("demo");
      });
    return () => {
      cancelled = true;
    };
    // Reload the order only when the conversation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, store.id]);

  async function runCommand(instruction: string, nextApplied: string[]) {
    if (!selected) return;
    setBusy("ai");
    try {
      const result = await api<{
        draft: string;
        translation: string | null;
        language: Language;
        notice: string | null;
        mode: string;
      }>("/api/ai/command", {
        method: "POST",
        body: JSON.stringify({
          ticketId: selected.id,
          instruction,
          applied: nextApplied,
          currentDraft: draft,
        }),
      });
      setDraft(result.draft);
      setTranslation(result.translation);
      setDraftLanguage(result.language);
      setNotice(result.notice);
      setApplied(nextApplied);
      if (result.language !== "EN") setShowEnglish(true);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Could not update the draft.", "warn");
    } finally {
      setBusy(null);
    }
  }

  function toggleChip(chip: string) {
    const languages = new Set(["Translate to DE", "Translate to ES", "Translate to EN"]);
    const without = languages.has(chip) ? applied.filter((item) => !languages.has(item)) : applied.filter((item) => item !== chip);
    const next = [...without, chip];
    void runCommand(chip, next);
  }

  async function saveDraft() {
    if (!selected) return;
    setBusy("save");
    try {
      const result = await api<{ ticket: TicketDTO }>(`/api/tickets/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          draftBody: draft,
          draftTranslation: translation,
          draftLanguage,
          draftSubject: subject,
        }),
      });
      onTicket(result.ticket);
      onNotify("Draft saved.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Could not save the draft.", "warn");
    } finally {
      setBusy(null);
    }
  }

  async function changeStatus(status: TicketStatus) {
    if (!selected) return;
    try {
      const result = await api<{ ticket: TicketDTO }>(`/api/tickets/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      onTicket(result.ticket);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Could not update status.", "warn");
    }
  }

  async function sendReply() {
    if (!selected) return;
    setBusy("send");
    try {
      const result = await api<{ ticket: TicketDTO; message: string; mode: string }>("/api/gmail/send", {
        method: "POST",
        body: JSON.stringify({ ticketId: selected.id, subject, body: draft }),
      });
      onTicket(result.ticket);
      setConfirmSend(false);
      onNotify(result.message, result.mode === "demo" ? "warn" : "ok");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Could not send the reply.", "warn");
    } finally {
      setBusy(null);
    }
  }

  async function refreshOrder() {
    if (!selected) return;
    setBusy("order");
    try {
      const params = new URLSearchParams({
        storeId: store.id,
        orderNumber: selected.orderNumber,
        email: selected.customerEmail,
        ticketId: selected.id,
      });
      const result = await api<{ mode: "demo" | "live"; message: string; order: OrderSnapshot; paymentMethod: string }>(
        `/api/shopify/order?${params.toString()}`,
      );
      setOrderMode(result.mode);
      setOrderNote(result.message);
      onTicket({ ...selected, order: result.order, paymentMethod: result.paymentMethod });
      onNotify(result.message, result.mode === "demo" ? "warn" : "ok");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "Shopify lookup failed.", "warn");
    } finally {
      setBusy(null);
    }
  }

  const inTransit = selected?.order.fulfillmentStatus === "IN_TRANSIT";
  const tracking = safeHttpUrl(selected?.order.trackingUrl);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex gap-2 border-b border-slate-200 bg-white px-3 py-2 xl:hidden">
        {(["queue", "thread", "order"] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            onClick={() => setMobilePane(pane)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm capitalize",
              mobilePane === pane ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600",
            )}
          >
            {pane === "order" ? "Order" : pane === "thread" ? "Thread" : "Queue"}
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)_360px]">
        <section className={cn("min-h-0 flex-col border-slate-200 bg-white xl:flex xl:border-r", mobilePane === "queue" ? "flex" : "hidden")}>
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-slate-950">{store.name} inbox</h2>
              <span className="text-xs text-slate-500">{storeTickets.length}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {store.gmailSyncError
                ? `Sync error: ${store.gmailSyncError}`
                : store.gmailSyncedAt
                  ? `Last synced ${relativeTime(store.gmailSyncedAt)}`
                  : "Not synced yet"}
              {store.gmailPageToken ? " · still catching up" : ""}
            </p>
            <label className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 ring-1 ring-inset ring-slate-200">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, email, or order #"
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
            </label>
            <div className="mt-3 space-y-1">
              <FolderButton id="all" label="All" color="#0f172a" count={storeTickets.length} selected={filter === "all"} onSelect={setFilter} />
              {INBOX_FOLDERS.filter((folder) => !folder.parent).map((folder) => (
                <div key={folder.id}>
                  <FolderButton
                    id={folder.id}
                    label={folder.label}
                    color={folder.color}
                    count={storeTickets.filter((ticket) => matches(ticket, folder.id, "")).length}
                    selected={filter === folder.id}
                    onSelect={setFilter}
                  />
                  {folder.id === "marketing" && (
                    <div className="ml-4 mt-1 space-y-1">
                      {INBOX_FOLDERS.filter((child) => child.parent === "marketing").map((child) => (
                        <FolderButton
                          key={child.id}
                          id={child.id}
                          label={child.label}
                          color={child.color}
                          count={storeTickets.filter((ticket) => matches(ticket, child.id, "")).length}
                          selected={filter === child.id}
                          onSelect={setFilter}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">Nothing in this view.</p>
            ) : (
              visible.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(ticket.id);
                    setMobilePane("thread");
                  }}
                  className={cn(
                    "block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50",
                    ticket.id === selected?.id && "bg-indigo-50/70",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className={cn("text-sm text-slate-950", ticket.unread ? "font-semibold" : "font-medium")}>{ticket.customerName}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">{relativeTime(ticket.lastMessageAt)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {ticket.orderNumber && ticket.orderNumber !== "—" ? `${ticket.orderNumber} · ` : ""}
                    {ticket.subject}
                  </p>
                  {ticket.snippet && <p className="mt-0.5 truncate text-xs text-slate-400">{ticket.snippet}</p>}
                  {!!ticket.labels?.length && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {ticket.labels.map((label) => (
                        <Pill key={label}>{label}</Pill>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Pill tone={paymentTone(ticket.paymentMethod)}>{ticket.paymentMethod}</Pill>
                    <Pill tone={riskTone(ticket.chargebackRisk)}>{ticket.chargebackRisk}</Pill>
                    <Pill>{ticket.language}</Pill>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        <section className={cn("min-h-0 flex-col bg-slate-50 xl:flex", mobilePane === "thread" ? "flex" : "hidden")}>
          {!selected ? (
            <div className="grid flex-1 place-items-center text-sm text-slate-500">Select a conversation.</div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-950">{selected.customerName}</h2>
                  <p className="text-xs text-slate-500">{selected.customerEmail}</p>
                  {selected.orderNumber && selected.orderNumber !== "—" && (
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">{selected.order.orderNumber || selected.orderNumber}</span>
                      <span>{selected.order.paymentGateway}</span>
                      <span>{selected.order.financialStatus}</span>
                      <span>{selected.order.fulfillmentStatus}</span>
                      {selected.order.trackingNumber && <span>{selected.order.trackingNumber}</span>}
                      {tracking && (
                        <a href={tracking} target="_blank" rel="noreferrer" className="text-indigo-700 underline">
                          Track
                        </a>
                      )}
                      {selected.order.adminUrl && (
                        <a href={selected.order.adminUrl} target="_blank" rel="noreferrer" className="text-indigo-700 underline">
                          Shopify
                        </a>
                      )}
                    </p>
                  )}
                </div>
                <label className="text-xs text-slate-500">
                  Status
                  <select
                    value={selected.status}
                    onChange={(event) => changeStatus(event.target.value as TicketStatus)}
                    className="mt-1 block rounded-lg bg-white px-2 py-1.5 text-sm text-slate-800 ring-1 ring-inset ring-slate-200"
                  >
                    {Object.entries(STATUS_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {selected.messages.map((message) => (
                  <article
                    key={message.id}
                    className={cn(
                      "max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-card",
                      message.direction === "outbound"
                        ? "ml-auto bg-slate-950 text-white"
                        : "bg-white text-slate-800 ring-1 ring-slate-200",
                    )}
                  >
                    <div className={cn("mb-1 flex justify-between gap-4 text-[11px]", message.direction === "outbound" ? "text-slate-300" : "text-slate-500")}>
                      <span>{message.fromName}</span>
                      <span>{formatWhen(message.sentAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    {!!message.attachments?.length && (
                      <p className={cn("mt-2 text-[11px]", message.direction === "outbound" ? "text-slate-300" : "text-slate-500")}>
                        {message.attachments.map((file) => file.filename).join(", ")}
                      </p>
                    )}
                  </article>
                ))}
              </div>
              <div className="border-t border-slate-200 bg-white px-5 py-4">
                {inTransit && (
                  <div className="mb-3 flex gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      <strong>In transit — do not treat this as a return.</strong> The carrier has not confirmed delivery.
                    </p>
                  </div>
                )}
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    AI draft · {draftLanguage}
                    {store.brandKey === "curvay" ? " · Curvay rules" : store.brandKey === "drenn" ? " · Jamie" : store.brandKey === "blank19" ? " · BLANK19" : ""}
                  </p>
                  {translation && (
                    <button type="button" className="text-xs font-medium text-indigo-700" onClick={() => setShowEnglish((value) => !value)}>
                      {showEnglish ? "Hide English preview" : "English preview"}
                    </button>
                  )}
                </div>
                {showEnglish && translation && (
                  <div className="mb-3 rounded-xl bg-indigo-50 px-3 py-2 text-sm leading-6 text-indigo-950 ring-1 ring-indigo-100">
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-indigo-700">Not sent — for you</p>
                    <p className="whitespace-pre-wrap">{translation}</p>
                  </div>
                )}
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="mb-2 w-full rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
                  aria-label="Reply subject"
                />
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  className="min-h-40 w-full resize-y rounded-xl bg-slate-50 px-3 py-2 text-sm leading-6 ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
                  aria-label="Reply draft"
                />
                {notice && <p className="mt-2 text-xs text-slate-500">{notice}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => void runCommand("Regenerate Draft", [])} disabled={busy !== null} type="button">
                    {busy === "ai" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    Regenerate draft
                  </Button>
                  <Button variant="secondary" onClick={() => void saveDraft()} disabled={busy !== null} type="button">
                    <Save className="h-4 w-4" />
                    Save draft
                  </Button>
                  <Button onClick={() => setConfirmSend(true)} disabled={busy !== null || !draft.trim()} type="button">
                    <Send className="h-4 w-4" />
                    Send reply
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>

        <aside className={cn("min-h-0 flex-col border-slate-200 bg-white xl:flex xl:border-l", mobilePane === "order" ? "flex" : "hidden")}>
          {!selected ? (
            <div className="grid flex-1 place-items-center px-6 text-center text-sm text-slate-500">
              Select a conversation to see the Shopify order.
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="border-b border-slate-100 px-4 py-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-950">Shopify order</h2>
                  <Pill tone={orderLinked ? "emerald" : "slate"}>{orderLinked ? "Shopify" : "Not linked"}</Pill>
                </div>
                {orderLinked ? (
                  <>
                <p className="mt-2 text-lg font-semibold tracking-tight text-slate-950">{selected.order.orderNumber}</p>
                <p className="text-xs text-slate-500">{formatWhen(selected.order.orderedAt)}</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">Total</dt>
                    <dd className="font-medium">{formatMoney(selected.order.total, selected.order.currency)}</dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">Gateway</dt>
                    <dd className="font-medium">{selected.order.paymentGateway}</dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">Payment</dt>
                    <dd>
                      <Pill tone={selected.order.financialStatus === "PAID" ? "emerald" : selected.order.financialStatus === "REFUNDED" ? "rose" : "amber"}>
                        {selected.order.financialStatus}
                      </Pill>
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">Delivery</dt>
                    <dd>
                      <Pill tone={selected.order.fulfillmentStatus === "DELIVERED" ? "emerald" : selected.order.fulfillmentStatus === "IN_TRANSIT" ? "amber" : "slate"}>
                        {selected.order.fulfillmentStatus}
                      </Pill>
                    </dd>
                  </div>
                </dl>
                {inTransit && (
                  <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                    <strong>In-transit guard.</strong> Do not process a return, cancellation, or refund as if this parcel was delivered.
                  </div>
                )}
                {(selected.order.carrier || tracking) && (
                  <p className="mt-3 text-sm text-slate-600">
                    {selected.order.carrier}
                    {selected.order.trackingNumber ? ` · ${selected.order.trackingNumber}` : ""}
                    {tracking && (
                      <a href={tracking} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-indigo-700">
                        Track <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </p>
                )}
                <ul className="mt-3 space-y-2">
                  {selected.order.lineItems.map((item) => (
                    <li key={`${item.title}-${item.variant}`} className="flex justify-between gap-3 text-sm">
                      <span>
                        <span className="font-medium text-slate-900">{item.title}</span>
                        <span className="block text-xs text-slate-500">
                          {item.variant} · Qty {item.quantity}
                        </span>
                      </span>
                      <span className="text-slate-600">{item.price}</span>
                    </li>
                  ))}
                </ul>
                {selected.order.riskNotes.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs leading-5 text-slate-600">
                    {selected.order.riskNotes.map((note) => (
                      <li key={note} className="rounded-lg bg-slate-50 px-2.5 py-2">
                        {note}
                      </li>
                    ))}
                  </ul>
                )}
                <Button variant="secondary" className="mt-3 w-full" onClick={() => void refreshOrder()} disabled={busy !== null} type="button">
                  {busy === "order" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Refresh from Shopify
                </Button>
                {orderNote && <p className="mt-2 text-xs text-slate-500">{orderNote}</p>}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">No Shopify order is linked to this thread.</p>
                )}
              </div>
              <div className="px-4 py-4">
                <h2 className="text-sm font-semibold text-slate-950">AI command</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Quick actions rebuild the draft with this brand&apos;s support rules. Your manual edits stay until you run one.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={busy !== null}
                      onClick={() => toggleChip(chip)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset",
                        applied.includes(chip)
                          ? "bg-indigo-600 text-white ring-indigo-600"
                          : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50",
                      )}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <textarea
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder="Ask for a change in plain language"
                  className="mt-3 min-h-20 w-full resize-y rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-inset ring-slate-200 outline-none focus:ring-indigo-400"
                />
                <Button
                  className="mt-2 w-full"
                  variant="secondary"
                  disabled={busy !== null || !command.trim()}
                  onClick={() => void runCommand(command.trim(), applied)}
                  type="button"
                >
                  {busy === "ai" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Apply to draft
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {confirmSend && selected && (
        <Modal title="Send this reply?" onClose={() => setConfirmSend(false)}>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">To</dt>
              <dd className="font-medium text-slate-900">{selected.customerEmail}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">From</dt>
              <dd className="font-medium text-slate-900">{store.senderAlias}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Subject</dt>
              <dd className="mt-1 font-medium text-slate-900">{subject}</dd>
            </div>
          </dl>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-800 ring-1 ring-slate-200">
            {draft}
          </pre>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmSend(false)} type="button">
              Cancel
            </Button>
            <Button onClick={() => void sendReply()} disabled={busy !== null} type="button">
              {busy === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send reply
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
