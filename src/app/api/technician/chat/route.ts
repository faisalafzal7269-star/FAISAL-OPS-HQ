import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore } from "@/lib/repository";
import { listPendingProposals, listTechnicianMessages, streamTechnicianReply } from "@/lib/technician";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function gatewayMessage(error: unknown): string | null {
  const message = error instanceof Error ? error.message : "";
  if (/gateway|oidc|provider|AI_API_KEY|unauthorized|model/i.test(message)) {
    return "The Vercel AI Gateway could not reach Grok. Enable the xAI provider on the project's AI Gateway. The app does not store an API key.";
  }
  return null;
}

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
    return await streamTechnicianReply(storeId, message);
  } catch (error) {
    return jsonError(gatewayMessage(error) || (error instanceof Error ? error.message : "Technician failed."), 503);
  }
}
