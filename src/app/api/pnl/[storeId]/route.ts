import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { addExpense, isField, listAudit, listExpenses, monthView, setOverride, summaryView } from "@/lib/pnl/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ storeId: string }> }) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  const { storeId } = await context.params;
  const url = new URL(request.url);
  const view = url.searchParams.get("view") || "month";
  const month = url.searchParams.get("month") || "2026-12";
  const brandKey = url.searchParams.get("brandKey") || "";
  try {
    if (view === "summary") return jsonOk(await summaryView(storeId, brandKey));
    if (view === "expenses") return jsonOk({ expenses: await listExpenses(storeId) });
    if (view === "audit") return jsonOk({ audit: await listAudit(storeId) });
    return jsonOk(await monthView(storeId, brandKey, month));
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load P&L.", 400);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ storeId: string }> }) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  const { storeId } = await context.params;
  const body = await readBody(request);
  const field = String(body.field ?? "");
  if (!isField(field)) return jsonError("Unknown P&L field.");
  const date = String(body.date ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonError("Date is required.");
  const value = body.overrideValue == null || body.overrideValue === "" ? null : String(body.overrideValue);
  await setOverride(storeId, date, field, value, "owner", String(body.reason ?? "Manual override"));
  return jsonOk({ ok: true });
}

export async function POST(request: Request, context: { params: Promise<{ storeId: string }> }) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  const { storeId } = await context.params;
  const body = await readBody(request);
  if (body.action === "expense") {
    const amount = Number(body.amountReporting ?? body.amountNative ?? 0);
    const expense = await addExpense(storeId, {
      name: String(body.name ?? "Expense"),
      category: String(body.category ?? "Other"),
      amountNative: Number(body.amountNative ?? amount),
      currencyNative: String(body.currencyNative ?? "GBP"),
      fxRate: Number(body.fxRate ?? 1),
      amountReporting: amount,
      paidBy: body.paidBy ? String(body.paidBy) : undefined,
      note: body.note ? String(body.note) : undefined,
    });
    return jsonOk({ expense });
  }
  return jsonError("Unknown action.");
}
