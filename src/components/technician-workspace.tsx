"use client";

import { useEffect, useState } from "react";
import type { StoreDTO } from "@/lib/types";
import type { TechnicianProposalDTO } from "@/lib/technician";
import { Button, api } from "./ui";

type ChatMessage = { id: string; role: string; content: string; createdAt: string };

export function TechnicianWorkspace({ store, stores }: { store: StoreDTO; stores: StoreDTO[] }) {
  const [storeId, setStoreId] = useState(store.id);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [proposals, setProposals] = useState<TechnicianProposalDTO[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setStoreId(store.id);
  }, [store.id]);

  async function load(id = storeId) {
    const result = await api<{ messages: ChatMessage[]; proposals: TechnicianProposalDTO[] }>(
      `/api/technician/chat?storeId=${encodeURIComponent(id)}`,
    );
    setMessages(result.messages);
    setProposals(result.proposals);
  }

  useEffect(() => {
    let cancelled = false;
    load(storeId).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load the technician.");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  async function send() {
    const message = draft.trim();
    if (!message) return;
    setBusy(true);
    setError("");
    setDraft("");
    setStreaming("");
    setMessages((current) => [...current, { id: `local-${Date.now()}`, role: "user", content: message, createdAt: new Date().toISOString() }]);
    try {
      const response = await fetch("/api/technician/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, message }),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error || "The technician could not reply.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        text += decoder.decode(chunk.value, { stream: true });
        setStreaming(text);
      }
      setStreaming("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The technician could not reply.");
    } finally {
      setBusy(false);
    }
  }

  async function approve(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ proposal: TechnicianProposalDTO }>("/api/technician/approve", {
        method: "POST",
        body: JSON.stringify({ id }),
      });
      setError(result.proposal.result || "");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not apply the change.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">Store technician</h2>
          <p className="text-xs text-slate-500">Grok reads this store. Writes wait for an approval card. It never sends customer email.</p>
        </div>
        <select value={storeId} onChange={(event) => setStoreId(event.target.value)} className="rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200">
          {stores.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.map((message) => (
          <p key={message.id} className={message.role === "user" ? "ml-auto max-w-xl rounded-2xl bg-slate-950 px-3 py-2 text-sm text-white" : "max-w-xl rounded-2xl bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200"}>
            {message.content}
          </p>
        ))}
        {streaming && <p className="max-w-xl whitespace-pre-wrap rounded-2xl bg-white px-3 py-2 text-sm text-slate-800 ring-1 ring-slate-200">{streaming}</p>}
        {proposals.map((proposal) => (
          <article key={proposal.id} className="max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            <p className="font-semibold text-amber-950">{proposal.summary}</p>
            <pre className="mt-2 whitespace-pre-wrap text-xs text-amber-950">{proposal.diff}</pre>
            <p className="mt-1 text-[11px] uppercase tracking-wide text-amber-800">{proposal.kind.replaceAll("_", " ")} · approval required</p>
            <Button type="button" className="mt-2" disabled={busy} onClick={() => void approve(proposal.id)}>
              Approve
            </Button>
          </article>
        ))}
        {error && <p className="text-sm text-rose-700">{error}</p>}
      </div>
      <form
        className="flex gap-2 border-t border-slate-200 bg-white p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about products, orders, or a change" className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200" />
        <Button type="submit" disabled={busy || !draft.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
