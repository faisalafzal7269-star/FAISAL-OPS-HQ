import { ConfigError } from "@/lib/crypto";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk } from "@/lib/http";
import { isOverviewPreset, type OverviewPreset } from "@/lib/overview/range";
import { loadOverview } from "@/lib/overview/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function fail(error: unknown) {
  if (error instanceof ConfigError) return jsonError(error.message, 400);
  const message = error instanceof Error ? error.message : "Request failed.";
  return jsonError(message, 400);
}

export async function GET(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const url = new URL(request.url);
    const storeId = url.searchParams.get("storeId")?.trim() ?? "";
    if (!storeId) return jsonError("storeId is required.");
    const presetRaw = url.searchParams.get("preset")?.trim() || "today";
    if (!isOverviewPreset(presetRaw)) return jsonError("Unknown date range.");
    const preset: OverviewPreset = presetRaw;
    const snapshot = await loadOverview({
      storeId,
      preset,
      from: url.searchParams.get("from")?.trim() || undefined,
      to: url.searchParams.get("to")?.trim() || undefined,
      compare: url.searchParams.get("compare") === "1",
    });
    return jsonOk({ snapshot });
  } catch (error) {
    return fail(error);
  }
}
