"use client";

import { useEffect, useState } from "react";
import type { StoreDTO } from "@/lib/types";
import type { DisputeSummary } from "@/lib/disputes";
import { Button, api, cn } from "./ui";

type Address = { name?: string | null; address1?: string | null; address2?: string | null; city?: string | null; province?: string | null; zip?: string | null; country?: string | null; phone?: string | null };
type HqDraft = {
  caseNote?: string;
  tracking?: { number?: string; url?: string; status?: string; delivered?: boolean; events?: Array<{ at?: string; status?: string }> };
  fields?: Record<string, string>;
};

type DisputeDetail = {
  id: string;
  hqDraft?: HqDraft | null;
  status?: string | null;
  type?: string | null;
  evidenceDueBy?: string | null;
  evidenceSentOn?: string | null;
  amount?: { amount?: string; currencyCode?: string };
  reasonDetails?: { reason?: string; networkReasonCode?: string | null };
  evidenceAccess?: string | null;
  disputeEvidence?: {
    id: string;
    submitted?: boolean;
    accessActivityLog?: string | null;
    customerFirstName?: string | null;
    customerLastName?: string | null;
    customerEmailAddress?: string | null;
    customerPurchaseIp?: string | null;
    uncategorizedText?: string | null;
    cancellationPolicyDisclosure?: string | null;
    cancellationRebuttal?: string | null;
    productDescription?: string | null;
    refundPolicyDisclosure?: string | null;
    refundRefusalExplanation?: string | null;
    billingAddress?: Address | null;
    shippingAddress?: Address | null;
    fulfillments?: Array<{ shippingCarrier?: string | null; shippingDate?: string | null; shippingTrackingNumber?: string | null }>;
    disputeFileUploads?: Array<{ id: string }>;
  } | null;
  order?: {
    name?: string;
    email?: string | null;
    createdAt?: string;
    displayFinancialStatus?: string;
    displayFulfillmentStatus?: string;
    billingAddress?: Address | null;
    shippingAddress?: Address | null;
    customer?: { numberOfOrders?: number; orders?: { nodes?: Array<{ name?: string; createdAt?: string; displayFinancialStatus?: string; currentTotalPriceSet?: { shopMoney?: { amount?: string; currencyCode?: string } } }> } };
    transactions?: Array<{
      id: string;
      kind?: string;
      status?: string;
      gateway?: string;
      amountSet?: { shopMoney?: { amount?: string; currencyCode?: string } };
      paymentDetails?: { __typename?: string; avsResultCode?: string | null; cvvResultCode?: string | null; paymentMethodName?: string | null; company?: string | null; name?: string | null } | null;
    }>;
    fulfillments?: Array<{
      status?: string;
      displayStatus?: string;
      trackingInfo?: Array<{ number?: string | null; company?: string | null; url?: string | null }>;
      events?: { nodes?: Array<{ status?: string; happenedAt?: string; message?: string | null; city?: string | null }> };
    }>;
    risks?: Array<{ level?: string; message?: string }>;
  } | null;
};

const FIELDS = [
  ["customerFirstName", "Customer first name"],
  ["customerLastName", "Customer last name"],
  ["customerEmailAddress", "Customer email"],
  ["uncategorizedText", "Rebuttal"],
  ["accessActivityLog", "Activity log"],
  ["productDescription", "Product description"],
  ["cancellationPolicyDisclosure", "Cancellation policy"],
  ["cancellationRebuttal", "Cancellation rebuttal"],
  ["refundPolicyDisclosure", "Refund policy"],
  ["refundRefusalExplanation", "Refund refusal"],
] as const;

function addressLine(address?: Address | null) {
  if (!address) return "—";
  return [address.name, address.address1, address.address2, address.city, address.province, address.zip, address.country].filter(Boolean).join(", ") || "—";
}

export function DisputesWorkspace({ stores }: { stores: StoreDTO[] }) {
  const ordered = [...stores].sort((a, b) => (a.id === "store_drenn" ? -1 : b.id === "store_drenn" ? 1 : a.name.localeCompare(b.name)));
  const [storeId, setStoreId] = useState(ordered.find((store) => store.id === "store_drenn")?.id || ordered[0]?.id || "");
  const [rows, setRows] = useState<DisputeSummary[]>([]);
  const [detail, setDetail] = useState<DisputeDetail | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  async function loadList(id = storeId) {
    const result = await api<{ disputes: DisputeSummary[] }>(`/api/disputes?storeId=${encodeURIComponent(id)}`);
    setRows(result.disputes);
  }

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    loadList(storeId).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load disputes.");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  function fillForm(dispute: DisputeDetail) {
    const evidence = dispute.disputeEvidence || {};
    const draft = dispute.hqDraft?.fields || {};
    const next: Record<string, string> = {};
    for (const [key] of FIELDS) {
      const fromDraft = draft[key];
      next[key] = fromDraft || String((evidence as Record<string, unknown>)[key] || "");
    }
    setFields(next);
  }

  async function openDispute(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ dispute: DisputeDetail }>(`/api/disputes?storeId=${encodeURIComponent(storeId)}&id=${encodeURIComponent(id)}`);
      setDetail(result.dispute);
      fillForm(result.dispute);
      setConfirmSubmit(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open the dispute.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!detail) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/disputes/draft", {
        method: "POST",
        body: JSON.stringify({ storeId, disputeId: detail.id, fields }),
      });
      setNotice("Draft saved in HQ. It has not been sent to Shopify.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not store the draft.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!detail?.disputeEvidence?.id) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/disputes/evidence", {
        method: "POST",
        body: JSON.stringify({ storeId, evidenceId: detail.disputeEvidence.id, action: "save", fields }),
      });
      setNotice("Evidence saved. It has not been submitted.");
      await openDispute(detail.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save the evidence.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!detail?.disputeEvidence?.id) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/disputes/evidence", {
        method: "POST",
        body: JSON.stringify({ storeId, evidenceId: detail.disputeEvidence.id, action: "submit", confirm: true }),
      });
      setNotice("Evidence submitted to the card network.");
      setConfirmSubmit(false);
      await openDispute(detail.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit the evidence.");
    } finally {
      setBusy(false);
    }
  }

  const evidence = detail?.disputeEvidence;
  const order = detail?.order;

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-950">Disputes</h2>
            <p className="text-sm text-slate-500">Shopify Payments chargebacks from the saved store connection. Nothing is submitted until you approve it.</p>
          </div>
          <select value={storeId} onChange={(event) => setStoreId(event.target.value)} className="rounded-lg bg-white px-2 py-2 text-sm ring-1 ring-slate-200">
            {ordered.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
        </div>
        {error && <p className="text-sm text-rose-700">{error}</p>}
        {notice && <p className="text-sm text-emerald-700">{notice}</p>}
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <section className="rounded-xl bg-white ring-1 ring-slate-200">
            {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No Shopify Payments disputes.</p>}
            {rows.map((row) => (
              <button key={row.id} type="button" onClick={() => void openDispute(row.id)} className={cn("block w-full border-b border-slate-100 px-3 py-3 text-left hover:bg-slate-50", detail?.id === row.id && "bg-indigo-50")}>
                <span className="block text-sm font-semibold text-slate-950">{row.orderName || "Order"}</span>
                <span className="block text-xs text-slate-500">{row.reason} · {row.status} · {row.amount} {row.currency}</span>
                <span className="block text-[11px] text-slate-400">Due {row.evidenceDueBy ? new Date(row.evidenceDueBy).toLocaleString() : "—"} · {row.evidenceSubmitted ? "Evidence submitted" : "Not submitted"}</span>
              </button>
            ))}
          </section>
          {detail && (
            <section className="space-y-4">
              <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <h3 className="text-lg font-semibold text-slate-950">{order?.name} · {detail.reasonDetails?.reason}</h3>
                <p className="text-sm text-slate-600">
                  {detail.amount?.amount} {detail.amount?.currencyCode} · {detail.status} · {detail.type} · network {detail.reasonDetails?.networkReasonCode || "—"}
                </p>
                <p className="text-sm text-slate-600">Evidence due {detail.evidenceDueBy ? new Date(detail.evidenceDueBy).toLocaleString() : "—"} · {evidence?.submitted ? "Submitted" : "Not submitted"}{detail.evidenceSentOn ? ` · sent ${new Date(detail.evidenceSentOn).toLocaleString()}` : ""}</p>
                <p className="mt-2 text-sm text-slate-700">IP {evidence?.customerPurchaseIp || (order as { browserIp?: string | null } | null | undefined)?.browserIp || "—"}</p>
                <p className="text-sm text-slate-700">Billing {addressLine(order?.billingAddress || evidence?.billingAddress)}</p>
                <p className="text-sm text-slate-700">Shipping {addressLine(order?.shippingAddress || evidence?.shippingAddress)}</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {(order?.transactions || []).map((txn) => (
                    <li key={txn.id}>
                      {txn.kind} {txn.status} {txn.gateway} {txn.amountSet?.shopMoney?.amount} {txn.amountSet?.shopMoney?.currencyCode} · {txn.paymentDetails?.paymentMethodName || txn.paymentDetails?.company || (txn.paymentDetails?.__typename === "LocalPaymentMethodsPaymentDetails" ? "local payment method" : "card")} · AVS {txn.paymentDetails?.avsResultCode || "—"} · CVV {txn.paymentDetails?.cvvResultCode || "—"}
                    </li>
                  ))}
                </ul>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {(order?.fulfillments || []).map((fulfillment, index) => (
                    <li key={index}>
                      {fulfillment.displayStatus || fulfillment.status} · {(fulfillment.trackingInfo || []).map((track) => `${track.company || ""} ${track.number || ""}`).join(", ") || evidence?.fulfillments?.[index]?.shippingTrackingNumber}
                      <span className="block text-xs text-slate-500">{(fulfillment.events?.nodes || []).map((event) => `${event.happenedAt || ""} ${event.status || ""} ${event.message || ""} ${event.city || ""}`).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
                {(order?.risks || []).length > 0 && <p className="mt-2 text-sm text-amber-800">{order?.risks?.map((risk) => `${risk.level}: ${risk.message}`).join(" ")}</p>}
                <p className="mt-2 text-sm text-slate-600">Customer orders: {order?.customer?.numberOfOrders ?? "—"}</p>
                <ul className="text-sm text-slate-600">
                  {(order?.customer?.orders?.nodes || []).map((past) => (
                    <li key={past.name}>{past.name} · {past.displayFinancialStatus} · {past.currentTotalPriceSet?.shopMoney?.amount} {past.currentTotalPriceSet?.shopMoney?.currencyCode}</li>
                  ))}
                </ul>
                {!!evidence?.disputeFileUploads?.length && <p className="mt-2 text-xs text-slate-500">{evidence.disputeFileUploads.length} evidence file{evidence.disputeFileUploads.length === 1 ? "" : "s"} already attached.</p>}
              </div>
              {detail.hqDraft && (
                <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                  <h3 className="text-sm font-semibold text-slate-950">HQ draft</h3>
                  <p className="mt-1 text-sm text-slate-700">{detail.hqDraft.caseNote}</p>
                  {detail.hqDraft.tracking && (
                    <p className="mt-2 text-sm text-slate-700">
                      {detail.hqDraft.tracking.status} · {detail.hqDraft.tracking.number} · {detail.hqDraft.tracking.delivered ? "Delivered" : "Not delivered"}
                      {detail.hqDraft.tracking.url ? ` · ${detail.hqDraft.tracking.url}` : ""}
                    </p>
                  )}
                  <ul className="mt-1 text-xs text-slate-500">
                    {(detail.hqDraft.tracking?.events || []).map((event) => (
                      <li key={`${event.at}-${event.status}`}>{event.at} {event.status}</li>
                    ))}
                  </ul>
                </div>
              )}
              <form className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-slate-200" onSubmit={(event) => { event.preventDefault(); void saveDraft(); }}>
                <h3 className="text-sm font-semibold text-slate-950">Evidence draft</h3>
                <p className="text-sm text-slate-500">Saving here keeps the draft in HQ. It does not send anything to Shopify.</p>
                {detail.evidenceAccess && <p className="text-sm text-amber-800">{detail.evidenceAccess}</p>}
                {FIELDS.map(([key, label]) => (
                  <label key={key} className="block text-xs font-medium text-slate-600">
                    {label}
                    {key.endsWith("Text") || key.endsWith("Log") || key.endsWith("Disclosure") || key.endsWith("Rebuttal") || key.endsWith("Explanation") || key === "productDescription" ? (
                      <textarea value={fields[key] || ""} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 min-h-20 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
                    ) : (
                      <input value={fields[key] || ""} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} className="mt-1 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
                    )}
                  </label>
                ))}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || !detail.hqDraft}>Save draft in HQ</Button>
                  <Button type="button" disabled={busy || evidence?.submitted || !evidence?.id} onClick={() => void save()}>Save evidence</Button>
                  <Button type="button" variant="danger" disabled={busy || evidence?.submitted || !evidence?.id} onClick={() => setConfirmSubmit(true)}>Submit evidence</Button>
                </div>
                {confirmSubmit && (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
                    <p>Submit this evidence to the card network? This cannot be undone.</p>
                    <div className="mt-2 flex gap-2">
                      <Button type="button" variant="danger" disabled={busy} onClick={() => void submit()}>Approve and submit</Button>
                      <Button type="button" variant="secondary" onClick={() => setConfirmSubmit(false)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
