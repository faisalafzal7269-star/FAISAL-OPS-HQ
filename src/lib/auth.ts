import { randomBytes } from "crypto";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isDemoMode } from "./demo";

const ephemeralSecret = randomBytes(32).toString("hex");

function authSecret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (isDemoMode()) return "demo-mode-only-not-for-production";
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
