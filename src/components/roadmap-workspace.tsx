"use client";

import type { WorkspaceId } from "@/lib/types";
import { Pill } from "./ui";

const COPY: Record<Exclude<WorkspaceId, "support" | "connections" | "overview" | "pnl">, { phase: string; title: string; body: string; points: string[] }> = {
  listing: {
    phase: "Phase 2",
    title: "Product listing",
    body: "A direct uploader from a Google Sheet into the active store’s Shopify Admin API. Products will be created as drafts so nothing goes live by accident.",
    points: [
      "Paste a Sheet URL and map columns: title, vendor, SKU, price, compare-at, images, tags, description.",
      "Push only to the store selected in the header.",
      "The Shopify token saved under Connections is the same one this uploader will use.",
    ],
  },
  research: {
    phase: "Phase 3",
    title: "Product research",
    body: "A private shortlist for new products: supplier notes, landed cost, and which store it belongs to.",
    points: ["No marketplace scraping in Phase 1.", "Research stays inside this HQ, next to the store it would be listed on."],
  },
  technician: {
    phase: "Phase 3",
    title: "Store technician",
    body: "Checks across the Shopify stores: theme, policy pages, and tracking scripts, with a plain list of what needs a human.",
    points: ["Read-only in the first version of this workspace.", "It will use the same per-store Shopify connection."],
  },
};

export function RoadmapWorkspace({ workspace }: { workspace: Exclude<WorkspaceId, "support" | "connections" | "overview" | "pnl"> }) {
  const page = COPY[workspace];
  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div className="mx-auto max-w-3xl">
        <Pill tone="amber">{page.phase}</Pill>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{page.title}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">{page.body}</p>
        <ul className="mt-5 space-y-2">
          {page.points.map((point) => (
            <li key={point} className="rounded-xl bg-white px-4 py-3 text-sm leading-6 text-slate-700 shadow-card ring-1 ring-slate-200">
              {point}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-slate-500">This workspace is a preview. Nothing here can spend money or change a store.</p>
      </div>
    </div>
  );
}
