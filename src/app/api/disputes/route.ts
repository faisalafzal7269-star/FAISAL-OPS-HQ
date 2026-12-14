import { readDisputeDraft } from "@/lib/dispute-drafts";
import { findDisputeByOrderName, getDispute, listDisputes } from "@/lib/disputes";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function withDraft(storeId: string, dispute: Record<string, unknown>) {
  const id = typeof dispute.id === "string" ? dispute.id : "";
  const hqDraft = id ? await readDisputeDraft(storeId, id) : null;
  return { ...dispute, hqDraft };
}

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    const storeId = url.searchParams.get("storeId")?.trim() || "";
    if (!storeId) return jsonError("storeId is required.");
    const orderName = url.searchParams.get("order")?.trim() || "";
    const id = url.searchParams.get("id")?.trim() || "";
    if (id) return jsonOk({ dispute: await withDraft(storeId, await getDispute(storeId, id)) });
    if (orderName) {
      const match = await findDisputeByOrderName(storeId, orderName);
      if (!match) return jsonOk({ dispute: null, disputes: await listDisputes(storeId) });
      return jsonOk({ dispute: await withDraft(storeId, await getDispute(storeId, match.id)), summary: match });
    }
    return jsonOk({ disputes: await listDisputes(storeId) });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load disputes.");
  }
}
