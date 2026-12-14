import { auth } from "./auth";
import { isDemoMode, isOwnerEmail } from "./demo";
import { jsonError } from "./http";

export async function rejectIfUnauthorized() {
  if (isDemoMode()) return null;
  if (!process.env.AUTH_SECRET) {
    return jsonError("Set AUTH_SECRET before using a locked-down HQ.", 503);
  }
  try {
    const session = await auth();
    if (!isOwnerEmail(session?.user?.email)) return jsonError("Unauthorized", 401);
    return null;
  } catch {
    return jsonError("Unauthorized", 401);
  }
}
