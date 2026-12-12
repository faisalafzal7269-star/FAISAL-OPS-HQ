"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
      <section className="max-w-md rounded-2xl bg-white p-8 shadow-card ring-1 ring-slate-200">
        <h1 className="text-lg font-semibold text-slate-950">Something went wrong</h1>
        <p className="mt-2 text-sm text-slate-600">{error.message || "The HQ hit an unexpected error."}</p>
        <button type="button" onClick={reset} className="mt-4 rounded-lg bg-slate-950 px-3 py-2 text-sm text-white">
          Try again
        </button>
      </section>
    </main>
  );
}
