import { auth } from "./auth";
import { isDemoMode } from "./demo";
import { jsonError } from "./http";

export async function rejectIfUnauthorized() {
  if (isDemoMode()) return null;
  if (!process.env.AUTH_SECRET) {
    return jsonError("Set AUTH_SECRET before using a locked-down HQ.", 503);
  }
  try {
    const session = await auth();
    const owner = (process.env.OWNER_EMAIL ?? "").toLowerCase().trim();
    const email = session?.user?.email?.toLowerCase().trim() ?? "";
    if (!owner || email !== owner) return jsonError("Unauthorized", 401);
    return null;
  } catch {
    return jsonError("Unauthorized", 401);
  }
}
