import { redirect } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth-buttons";
import { BrandMark } from "@/components/ui";
import { auth } from "@/lib/auth";
import { isDemoMode, isOwnerEmail } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (isDemoMode()) redirect("/");
  const session = await auth();
  if (isOwnerEmail(session?.user?.email)) redirect("/");
  const params = await searchParams;
  const denied = params.error === "AccessDenied";
  const owner = (process.env.OWNER_EMAIL ?? "").trim();

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-card ring-1 ring-slate-200">
        <BrandMark />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">Faisal Operations HQ</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Private sign-in. Only the Google account in OWNER_EMAIL can open this HQ. Any other account is refused.
        </p>
        {denied && (
          <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            That Google account cannot open this HQ. Continue with the owner Gmail.
          </p>
        )}
        {!owner && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Set OWNER_EMAIL before signing in. Until then every Google account is denied.
          </p>
        )}
        {!process.env.AUTH_SECRET && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Set AUTH_SECRET before signing in. Generate one with openssl rand -base64 32.
          </p>
        )}
        <div className="mt-6">
          <GoogleSignInButton />
        </div>
      </section>
    </main>
  );
}
