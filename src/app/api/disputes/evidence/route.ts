import { saveDisputeEvidence, submitDisputeEvidence } from "@/lib/disputes";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const storeId = String(body.storeId ?? "");
    const evidenceId = String(body.evidenceId ?? "");
    const action = body.action === "submit" ? "submit" : "save";
    if (!storeId || !evidenceId) return jsonError("A store and evidence id are required.");
    if (action === "submit") {
      if (body.confirm !== true) return jsonError("Approve the submit step before sending evidence to the card network.");
      const saved = await submitDisputeEvidence(storeId, evidenceId);
      return jsonOk({ evidence: saved, submitted: Boolean(saved?.submitted || saved?.dispute?.evidenceSentOn) });
    }
    const fields = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? (body.fields as Record<string, unknown>) : {};
    const saved = await saveDisputeEvidence(storeId, evidenceId, fields);
    return jsonOk({ evidence: saved, submitted: false });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not update the evidence.");
  }
}
