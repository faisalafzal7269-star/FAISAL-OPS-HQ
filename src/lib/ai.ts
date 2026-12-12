import { aiVendor } from "./demo";
import {
  composeDraft,
  draftContextFrom,
  resolveFlags,
  violatesBrandVoice,
  type DraftContext,
} from "./drafter";
import type { Language, TicketDTO } from "./types";

export type CommandResult = {
  draft: string;
  translation: string | null;
  language: Language;
  mode: "live" | "demo" | "fallback";
  provider: "openai" | "anthropic" | null;
  notice: string | null;
};

function policyReply(ctx: DraftContext, customerLanguage: Language, instruction: string, applied: string[]): CommandResult {
  const { flags } = resolveFlags({ ctx, customerLanguage, instruction, applied });
  const composed = composeDraft(ctx, flags);
  return {
    ...composed,
    mode: "demo",
    provider: null,
    notice: "Policy draft. Add OPENAI_API_KEY or ANTHROPIC_API_KEY to use a live model.",
  };
}

function systemPrompt(ctx: DraftContext): string {
  return [
    "You write customer-support email for a private multi-brand store.",
    "Return JSON only: {\"draft\":\"...\",\"translation\":\"... or null\",\"language\":\"EN|DE|ES\"}.",
    "The draft is what the customer receives. The translation is an English preview for the owner and is null when the draft is already English.",
    "Hard rules:",
    "- Never mention manufacturing origin, country of production, or Asian sizing.",
    "- Never include a currency amount. Store credit is written as 110% only, with no euro, pound, or dollar figure.",
    "- If the order is IN_TRANSIT, warn that it must not be treated as a return or cancellation until delivery is confirmed.",
    "- For a size return that is already delivered, offer 110% store credit after the return is received and checked.",
    "- For a quality complaint, ask for clear photos of the item and the label before promising a remedy.",
    ctx.brandKey === "drenn"
      ? "- Voice: Jamie at The Drenn, email hello@thedrenn.co.uk. Warm, first person, proactive, and explicit that a payment dispute is unnecessary because Jamie is handling it."
      : ctx.brandKey === "blank19"
        ? "- Voice: first person plural for BLANK19, a US streetwear store billed in USD. Size problems are exchanges. Do not offer 110% store credit unless the operator explicitly asked for that. Never quote a new dollar amount."
        : "- Voice: first person plural (we / wir / nosotros). Never use I, ich, yo, soy, estoy, puedo, or quiero. Sign as the brand team.",
    "- Reply in the requested language. Keep the customer's order number.",
    `Brand: ${ctx.storeName}. Sender: ${ctx.senderAlias}.`,
  ].join("\n");
}

function parseModelJson(text: string): { draft: string; translation: string | null; language: Language } | null {
  const cleaned = text.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/, "");
  try {
    const parsed = JSON.parse(cleaned) as { draft?: string; translation?: string | null; language?: string };
    if (!parsed.draft || typeof parsed.draft !== "string") return null;
    const language: Language = parsed.language === "DE" || parsed.language === "ES" ? parsed.language : "EN";
    return {
      draft: parsed.draft.trim(),
      translation: parsed.translation ? String(parsed.translation).trim() : null,
      language,
    };
  } catch {
    const draft = cleaned.trim();
    if (!draft) return null;
    return { draft, translation: null, language: "EN" };
  }
}

async function callOpenAI(system: string, user: string): Promise<string> {
  const result = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(25000),
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!result.ok) throw new Error(`openai ${result.status}`);
  const json = (await result.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? "";
}

async function callAnthropic(system: string, user: string): Promise<string> {
  const result = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(25000),
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-20241022",
      max_tokens: 1200,
      temperature: 0.4,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!result.ok) throw new Error(`anthropic ${result.status}`);
  const json = (await result.json()) as { content?: Array<{ text?: string }> };
  return json.content?.map((block) => block.text ?? "").join("\n") ?? "";
}

export async function runCommand(input: {
  storeName: string;
  brandKey: DraftContext["brandKey"];
  senderAlias: string;
  ticket: TicketDTO;
  instruction: string;
  applied: string[];
}): Promise<CommandResult> {
  const ctx = draftContextFrom({
    brandKey: input.brandKey,
    storeName: input.storeName,
    senderAlias: input.senderAlias,
    customerName: input.ticket.customerName,
    orderNumber: input.ticket.orderNumber,
    category: input.ticket.category,
    fulfillmentStatus: input.ticket.order.fulfillmentStatus,
    carrier: input.ticket.order.carrier,
    chargebackRisk: input.ticket.chargebackRisk,
  });
  const fallback = () => policyReply(ctx, input.ticket.language, input.instruction, input.applied);
  const provider = aiVendor();
  if (!provider) return fallback();

  const thread = input.ticket.messages
    .map((message) => `${message.direction.toUpperCase()} ${message.fromName}:\n${message.body}`)
    .join("\n\n")
    .slice(0, 6000);
  const user = [
    `Instruction: ${input.instruction || "Regenerate Draft"}`,
    `Applied quick actions: ${input.applied.join(", ") || "none"}`,
    `Customer language: ${input.ticket.language}`,
    `Fulfillment: ${input.ticket.order.fulfillmentStatus}`,
    `Payment: ${input.ticket.paymentMethod}`,
    `Chargeback risk: ${input.ticket.chargebackRisk}`,
    `Current draft:\n${input.ticket.draftBody}`,
    `Thread:\n${thread}`,
  ].join("\n\n");

  try {
    const text = provider === "openai" ? await callOpenAI(systemPrompt(ctx), user) : await callAnthropic(systemPrompt(ctx), user);
    const parsed = parseModelJson(text);
    if (!parsed || violatesBrandVoice(parsed.draft, ctx.brandKey, parsed.language)) {
      const safe = fallback();
      return { ...safe, mode: "fallback", provider, notice: "The model draft broke a brand rule, so the policy draft was used." };
    }
    return { ...parsed, mode: "live", provider, notice: null };
  } catch (error) {
    console.error("AI provider failed", provider, error instanceof Error ? error.message.split(" ")[0] : "error");
    const safe = fallback();
    return { ...safe, mode: "fallback", provider, notice: "The model did not answer, so this draft used the brand policy." };
  }
}
