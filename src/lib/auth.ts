import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isDemoMode, isOwnerEmail } from "./demo";

let ephemeralSecret: string | undefined;

function randomSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function authSecret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (isDemoMode()) return "demo-mode-only-not-for-production";
  ephemeralSecret ??= randomSecret();
  return ephemeralSecret;
}

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: authSecret(),
  session: { strategy: "jwt" },
  providers:
    googleId && googleSecret
      ? [Google({ clientId: googleId, clientSecret: googleSecret })]
      : [],
  callbacks: {
    authorized({ auth: session, request }) {
      if (isDemoMode()) return true;
      const path = request.nextUrl.pathname;
      if (
        path === "/login" ||
        path.startsWith("/login/") ||
        path === "/access-denied" ||
        path.startsWith("/access-denied/") ||
        path.startsWith("/api/")
      ) {
        return true;
      }
      return isOwnerEmail(session?.user?.email);
    },
    async signIn({ user, profile }) {
      if (!isDemoMode() && !process.env.AUTH_SECRET) return false;
      const owner = (process.env.OWNER_EMAIL || "").toLowerCase().trim();
      const profileEmail =
        profile && typeof profile === "object" && "email" in profile
          ? String(profile.email ?? "")
          : "";
      const email = (user.email || profileEmail).toLowerCase().trim();
      if (!owner || email !== owner) return false;
      return true;
    },
  },
  pages: {
    signIn: "/login",
    error: "/access-denied",
  },
});
