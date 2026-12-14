import { isDemoMode } from "@/lib/demo";
import { appOrigin, googleAuthorizeUrl, publicConnectMessage, sealConnectState } from "@/lib/gmail-connect";
import { rejectIfUnauthorized } from "@/lib/guard";
import { getStore } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function back(origin: string, storeId: string, gmail: "ok" | "error", message: string) {
  const url = new URL("/", origin);
  url.searchParams.set("workspace", "connections");
  url.searchParams.set("gmail", gmail);
  if (storeId) url.searchParams.set("storeId", storeId);
  url.searchParams.set("message", publicConnectMessage(message));
  return Response.redirect(url);
}

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const storeId = new URL(request.url).searchParams.get("storeId") ?? "";
  const denied = await rejectIfUnauthorized();
  if (denied) return back(origin, storeId, "error", "Sign in as the owner before connecting Gmail.");
  try {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return back(origin, storeId, "error", "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server first.");
    }
    const store = await getStore(storeId);
    if (!store) return back(origin, storeId, "error", "That store was not found.");
    const state = sealConnectState(store.id);
    return Response.redirect(googleAuthorizeUrl({ origin, state }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start the Google connection.";
    if (!isDemoMode()) console.error("Gmail connect start failed");
    return back(origin, storeId, "error", message);
  }
}
