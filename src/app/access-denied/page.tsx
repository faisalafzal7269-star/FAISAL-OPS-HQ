import { BrandMark } from "@/components/ui";
import { SignOutControl } from "@/components/auth-buttons";

export const dynamic = "force-dynamic";

export default function AccessDeniedPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-card ring-1 ring-slate-200">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950">Access denied</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          This HQ is private. The Google account you used is not the owner. Sign out, then continue with the owner Gmail.
        </p>
        <div className="mt-6 flex justify-center">
          <SignOutControl label="Use a different Google account" callbackUrl="/login" />
        </div>
      </section>
    </main>
  );
}
