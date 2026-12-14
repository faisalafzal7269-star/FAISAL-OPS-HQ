import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { approveProposal } from "@/lib/technician";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const id = String(body.id ?? "");
    if (!id) return jsonError("Proposal id is required.");
    const proposal = await approveProposal(id);
    return jsonOk({ proposal });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not apply the change.");
  }
}
