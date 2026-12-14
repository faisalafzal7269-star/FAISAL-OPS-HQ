import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { getStore } from "@/lib/repository";
import {
  assertSheetUrl,
  botAuthorized,
  createUploadJob,
  isUploadStatus,
  listUploadJobs,
  type UploadAttachment,
} from "@/lib/upload-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function attachments(value: unknown): UploadAttachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as { name?: unknown; url?: unknown };
      const url = typeof record.url === "string" ? record.url.trim() : "";
      const name = typeof record.name === "string" ? record.name.trim() : "";
      if (!url.startsWith("https://") || !name) return null;
      return { name: name.slice(0, 160), url: url.slice(0, 500) };
    })
    .filter((item): item is UploadAttachment => Boolean(item))
    .slice(0, 10);
}

export async function GET(request: Request) {
  const bot = botAuthorized(request.headers.get("authorization"));
  if (!bot) {
    const denied = await rejectIfUnauthorized();
    if (denied) return denied;
  }
  try {
    const status = new URL(request.url).searchParams.get("status")?.trim() || undefined;
    if (status && !isUploadStatus(status)) return jsonError("Unknown job status.");
    const jobs = await listUploadJobs(status);
    return jsonOk({ jobs });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not list upload jobs.");
  }
}

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const storeId = String(body.storeId ?? "");
    const store = await getStore(storeId);
    if (!store) return jsonError("Store not found.", 404);
    const instructions = String(body.instructions ?? "").trim();
    if (!instructions) return jsonError("Add instructions for this upload.");
    const job = await createUploadJob({
      storeId,
      sheetUrl: assertSheetUrl(String(body.sheetUrl ?? "")),
      instructions,
      notes: String(body.notes ?? "").trim(),
      attachments: attachments(body.attachments),
    });
    return jsonOk({ job });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not create the upload job.");
  }
}
