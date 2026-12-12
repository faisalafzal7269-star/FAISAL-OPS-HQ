import { ConfigError } from "@/lib/crypto";
import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { createStore, listStores, updateStore } from "@/lib/repository";
import type { BrandKey } from "@/lib/types";
import { BRAND_KEYS } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(error: unknown) {
  if (error instanceof ConfigError) return jsonError(error.message, 400);
  const message = error instanceof Error ? error.message : "Request failed.";
  return jsonError(message, 400);
}

function normalizeAdsId(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new Error("Child customer ID must be text.");
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length !== 10) throw new Error("Child customer ID must be 10 digits, formatted XXX-XXX-XXXX.");
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export async function GET() {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const stores = await listStores();
    return jsonOk({ stores });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const brandKey = String(body.brandKey ?? "custom") as BrandKey;
    if (!(BRAND_KEYS as string[]).includes(brandKey)) return jsonError("Unknown brand.");
    const store = await createStore({
      name: String(body.name ?? ""),
      brandKey,
      senderAlias: String(body.senderAlias ?? ""),
    });
    return jsonOk({ store }, 201);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const id = String(body.id ?? "");
    if (!id) return jsonError("Store id is required.");
    const brandKey = body.brandKey ? (String(body.brandKey) as BrandKey) : undefined;
    if (brandKey && !(BRAND_KEYS as string[]).includes(brandKey)) return jsonError("Unknown brand.");
    const store = await updateStore(id, {
      name: typeof body.name === "string" ? body.name : undefined,
      senderAlias: typeof body.senderAlias === "string" ? body.senderAlias : undefined,
      brandKey,
      adsCustomerId: normalizeAdsId(body.adsCustomerId),
    });
    return jsonOk({ store });
  } catch (error) {
    return fail(error);
  }
}
