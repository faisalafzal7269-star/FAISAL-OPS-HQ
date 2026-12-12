"use client";

import type { WorkspaceId } from "@/lib/types";
import { Pill } from "./ui";

const COPY: Record<Exclude<WorkspaceId, "support" | "connections">, { phase: string; title: string; body: string; points: string[] }> = {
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
  pnl: {
    phase: "Phase 2",
    title: "P&L and COGS",
    body: "Contribution margin per order from Shopify revenue, CJ product quotes, Zhu’s pricing rules, and Google Ads spend from the MCC child accounts.",
    points: [
      "Revenue and refunds come from Shopify orders.",
      "Product cost comes from CJ quotes, using the encrypted CJ key.",
      "Zhu’s pricing rules will be an editable table: rule, condition, formula, notes. None are loaded in Phase 1.",
      "Ad spend is pulled per child customer ID on the MCC card.",
    ],
  },
  research: {
    phase: "Phase 3",
    title: "Product research",
    body: "A private shortlist for new products: supplier notes, landed cost, and which of the four brands it belongs to.",
    points: ["No marketplace scraping in Phase 1.", "Research stays inside this HQ, next to the store it would be listed on."],
  },
  technician: {
    phase: "Phase 3",
    title: "Store technician",
    body: "Checks across the Shopify stores: theme, policy pages, and tracking scripts, with a plain list of what needs a human.",
    points: ["Read-only in the first version of this workspace.", "It will use the same per-store Shopify connection."],
  },
};

export function RoadmapWorkspace({ workspace }: { workspace: Exclude<WorkspaceId, "support" | "connections"> }) {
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
        {workspace === "pnl" && (
          <div className="mt-5 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Rule</th>
                  <th className="px-3 py-2 font-medium">Condition</th>
                  <th className="px-3 py-2 font-medium">Formula</th>
                  <th className="px-3 py-2 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                    Zhu’s pricing rules will live here. Phase 1 does not invent or apply them.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-sm text-slate-500">This workspace is a preview. Nothing here can spend money or change a store.</p>
      </div>
    </div>
  );
}
