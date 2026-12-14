import { saveDisputeDraft } from "@/lib/dispute-drafts";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const storeId = String(body.storeId ?? "").trim();
    const disputeId = String(body.disputeId ?? "").trim();
    const fields = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? (body.fields as Record<string, string>) : null;
    if (!storeId || !disputeId || !fields) return jsonError("A store, dispute, and draft are required.");
    const draft = await saveDisputeDraft(storeId, disputeId, fields);
    return jsonOk({ draft, sentToShopify: false });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not store the draft.");
  }
}
