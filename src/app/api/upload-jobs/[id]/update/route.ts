import { jsonError, jsonOk, readBody } from "@/lib/http";
import { botAuthorized, isUploadStatus, updateUploadJob, type UploadResult } from "@/lib/upload-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!botAuthorized(request.headers.get("authorization"))) return jsonError("Unauthorized", 401);
  try {
    const { id } = await context.params;
    const body = await readBody(request);
    const status = typeof body.status === "string" ? body.status : undefined;
    if (status && !isUploadStatus(status)) return jsonError("Unknown job status.");
    const results = Array.isArray(body.results)
      ? body.results
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const record = item as { label?: unknown; url?: unknown };
            if (typeof record.label !== "string" || typeof record.url !== "string") return null;
            if (!record.url.startsWith("https://")) return null;
            return { label: record.label, url: record.url };
          })
          .filter((item): item is UploadResult => Boolean(item))
      : undefined;
    const job = await updateUploadJob(id, {
      status: status && isUploadStatus(status) ? status : undefined,
      message: typeof body.message === "string" ? body.message : undefined,
      question: typeof body.question === "string" ? body.question : undefined,
      results,
    });
    return jsonOk({ job });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not update the upload job.");
  }
}
