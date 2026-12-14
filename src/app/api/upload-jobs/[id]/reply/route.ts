import { rejectIfUnauthorized } from "@/lib/guard";
import { jsonError, jsonOk, readBody } from "@/lib/http";
import { answerUploadQuestion } from "@/lib/upload-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await rejectIfUnauthorized();
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const body = await readBody(request);
    const questionId = String(body.questionId ?? "");
    const answer = String(body.answer ?? "").trim();
    if (!questionId || !answer) return jsonError("A question and an answer are required.");
    const job = await answerUploadQuestion(id, questionId, answer);
    return jsonOk({ job });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not save the reply.");
  }
}
