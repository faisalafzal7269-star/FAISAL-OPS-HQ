export type DemoReason = "off" | "forced" | "missing";

export function isGoogleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (!url) return false;
  if (url.includes("db.invalid")) return false;
  if (url.includes("placeholder:placeholder")) return false;
  return true;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

export function aiVendor(): "openai" | "anthropic" | null {
  const prefer = (process.env.AI_PROVIDER || "").toLowerCase();
  const openai = Boolean(process.env.OPENAI_API_KEY);
  const anthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  if (prefer === "anthropic" && anthropic) return "anthropic";
  if (prefer === "openai" && openai) return "openai";
  if (openai) return "openai";
  if (anthropic) return "anthropic";
  return null;
}

/**
 * Demo mode is the preview Faisal can deploy before any keys exist.
 * It is on when Google OAuth or a real Postgres URL is missing, or when DEMO_MODE=true.
 */
export function getDemoState(): { demo: boolean; reason: DemoReason } {
  const missing = !isGoogleConfigured() || !isDatabaseConfigured();
  if (missing) return { demo: true, reason: "missing" };
  if (process.env.DEMO_MODE === "true") return { demo: true, reason: "forced" };
  return { demo: false, reason: "off" };
}

export function isDemoMode(): boolean {
  return getDemoState().demo;
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  const owner = (process.env.OWNER_EMAIL ?? "").toLowerCase().trim();
  const candidate = (email ?? "").toLowerCase().trim();
  return Boolean(owner) && candidate === owner;
}
