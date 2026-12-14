import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore } from "@/lib/repository";
import { explainGatewayError, listPendingProposals, listTechnicianMessages, replyWithTechnician } from "@/lib/technician";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
  if (!storeId) return jsonError("storeId is required.");
  try {
    const [messages, proposals] = await Promise.all([listTechnicianMessages(storeId), listPendingProposals(storeId)]);
    return jsonOk({ messages, proposals });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load the technician.");
  }
}

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const storeId = String(body.storeId ?? "");
    const message = String(body.message ?? "").trim();
    if (!storeId || !message) return jsonError("A store and a message are required.");
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const reply = await replyWithTechnician(storeId, message);
    return jsonOk({ reply });
  } catch (error) {
    return jsonError(explainGatewayError(error), 503);
  }
}
