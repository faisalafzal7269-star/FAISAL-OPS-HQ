"use client";

import { useEffect, useState } from "react";
import type { StoreDTO } from "@/lib/types";
import type { UploadJobDTO, UploadStatus } from "@/lib/upload-jobs";
import { Button, api, cn } from "./ui";

const STATUSES: Array<UploadStatus | "All"> = ["All", "New", "In progress", "Needs info", "Done", "Failed"];

export function UploadWorkspace({ store, stores }: { store: StoreDTO; stores: StoreDTO[] }) {
  const [storeId, setStoreId] = useState(store.id);
  const [sheetUrl, setSheetUrl] = useState("");
  const [instructions, setInstructions] = useState("");
  const [notes, setNotes] = useState("");
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [links, setLinks] = useState<Array<{ name: string; url: string }>>([]);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [jobs, setJobs] = useState<UploadJobDTO[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    setStoreId(store.id);
  }, [store.id]);

  async function load(next = status) {
    const query = next === "All" ? "" : `?status=${encodeURIComponent(next)}`;
    const result = await api<{ jobs: UploadJobDTO[] }>(`/api/upload-jobs${query}`);
    setJobs(result.jobs);
  }

  useEffect(() => {
    let cancelled = false;
    load(status).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load jobs.");
    });
    return () => {
      cancelled = true;
    };
    // load is recreated each render; status is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api("/api/upload-jobs", {
        method: "POST",
        body: JSON.stringify({ storeId, sheetUrl, instructions, notes, attachments: links }),
      });
      setSheetUrl("");
      setInstructions("");
      setNotes("");
      setLinks([]);
      await load("All");
      setStatus("All");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit.");
    } finally {
      setBusy(false);
    }
  }

  async function reply(jobId: string, questionId: string) {
    const answer = answers[questionId]?.trim();
    if (!answer) return;
    setBusy(true);
    try {
      await api(`/api/upload-jobs/${jobId}/reply`, {
        method: "POST",
        body: JSON.stringify({ questionId, answer }),
      });
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the reply.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[340px_1fr]">
        <form
          className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-slate-200"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <h2 className="text-lg font-semibold text-slate-950">Product uploader</h2>
          <p className="text-sm text-slate-500">Submit a Google Sheet and instructions. Jobs stay New until the uploader bot picks them up.</p>
          <label className="block text-xs font-medium text-slate-600">
            Store
            <select value={storeId} onChange={(event) => setStoreId(event.target.value)} className="mt-1 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200">
              {stores.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Google Sheet URL
            <input value={sheetUrl} onChange={(event) => setSheetUrl(event.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..." className="mt-1 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Instructions
            <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} className="mt-1 min-h-28 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Notes
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} className="mt-1 min-h-16 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
          </label>
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-600">Attachment links</p>
            <div className="flex gap-2">
              <input value={linkName} onChange={(event) => setLinkName(event.target.value)} placeholder="Name" className="w-24 rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
              <input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://" className="min-w-0 flex-1 rounded-lg bg-slate-50 px-2 py-2 text-sm ring-1 ring-slate-200" />
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  if (!linkName.trim() || !linkUrl.startsWith("https://")) return;
                  setLinks((current) => [...current, { name: linkName.trim(), url: linkUrl.trim() }]);
                  setLinkName("");
                  setLinkUrl("");
                }}
              >
                Add
              </Button>
            </div>
            {links.map((link) => (
              <p key={link.url} className="truncate text-xs text-slate-500">
                {link.name}: {link.url}
              </p>
            ))}
          </div>
          {error && <p className="text-sm text-rose-700">{error}</p>}
          <Button type="submit" disabled={busy}>
            Submit
          </Button>
        </form>
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((item) => (
              <button key={item} type="button" onClick={() => setStatus(item)} className={cn("rounded-full px-3 py-1 text-xs", status === item ? "bg-slate-950 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200")}>
                {item}
              </button>
            ))}
          </div>
          {jobs.length === 0 && <p className="text-sm text-slate-500">No upload jobs in this view.</p>}
          {jobs.map((job) => {
            const shop = stores.find((item) => item.id === job.storeId);
            return (
              <article key={job.id} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">{shop?.name ?? job.storeId}</p>
                    <a href={job.sheetUrl} className="text-xs text-indigo-700 underline" target="_blank" rel="noreferrer">
                      Sheet
                    </a>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{job.status}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{job.instructions}</p>
                {job.notes && <p className="mt-2 text-xs text-slate-500">{job.notes}</p>}
                {job.results.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm">
                    {job.results.map((result) => (
                      <li key={result.url}>
                        <a href={result.url} className="text-indigo-700 underline" target="_blank" rel="noreferrer">
                          {result.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {job.questions.filter((question) => !question.answer).map((question) => (
                  <div key={question.id} className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
                    <p className="font-medium text-amber-950">{question.question}</p>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={answers[question.id] ?? ""}
                        onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                        className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1.5 text-sm ring-1 ring-amber-200"
                      />
                      <Button type="button" variant="secondary" disabled={busy} onClick={() => void reply(job.id, question.id)}>
                        Reply
                      </Button>
                    </div>
                  </div>
                ))}
                {job.activity.length > 0 && (
                  <ol className="mt-3 space-y-1 text-xs text-slate-500">
                    {job.activity.map((entry, index) => (
                      <li key={`${entry.at}-${index}`}>
                        {new Date(entry.at).toLocaleString()} · {entry.actor}: {entry.message}
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            );
          })}
        </section>
      </div>
    </div>
  );
}
