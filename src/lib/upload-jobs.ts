import { timingSafeEqual } from "crypto";
import type { Prisma } from "@prisma/client";
import { getPrisma } from "./prisma";
import { ensureDemoSeed } from "./seed-database";

export const UPLOAD_STATUSES = ["New", "In progress", "Needs info", "Done", "Failed"] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

export type UploadActivity = { at: string; actor: "faisal" | "bot"; message: string };
export type UploadResult = { label: string; url: string };
export type UploadQuestion = { id: string; question: string; answer: string | null; askedAt: string };
export type UploadAttachment = { name: string; url: string };

export type UploadJobDTO = {
  id: string;
  storeId: string;
  sheetUrl: string;
  instructions: string;
  notes: string;
  attachments: UploadAttachment[];
  status: UploadStatus;
  activity: UploadActivity[];
  results: UploadResult[];
  questions: UploadQuestion[];
  createdAt: string;
  updatedAt: string;
};

const SHEET = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9-_]+/;

export function isUploadStatus(value: string): value is UploadStatus {
  return (UPLOAD_STATUSES as readonly string[]).includes(value);
}

export function assertSheetUrl(value: string): string {
  const url = value.trim();
  if (!SHEET.test(url)) throw new Error("Use a Google Sheet link from docs.google.com/spreadsheets.");
  return url.slice(0, 500);
}

export function botAuthorized(header: string | null): boolean {
  const expected = process.env.HQ_BOT_API_TOKEN?.trim() ?? "";
  const match = /^Bearer\s+(\S+)$/.exec(header || "");
  if (!expected || !match) return false;
  const given = Buffer.from(match[1]);
  const want = Buffer.from(expected);
  if (given.length !== want.length) return false;
  return timingSafeEqual(given, want);
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function mapJob(row: {
  id: string;
  storeId: string;
  sheetUrl: string;
  instructions: string;
  notes: string;
  attachments: unknown;
  status: string;
  activity: unknown;
  results: unknown;
  questions: unknown;
  createdAt: Date;
  updatedAt: Date;
}): UploadJobDTO {
  return {
    id: row.id,
    storeId: row.storeId,
    sheetUrl: row.sheetUrl,
    instructions: row.instructions,
    notes: row.notes,
    attachments: asArray<UploadAttachment>(row.attachments),
    status: isUploadStatus(row.status) ? row.status : "New",
    activity: asArray<UploadActivity>(row.activity),
    results: asArray<UploadResult>(row.results),
    questions: asArray<UploadQuestion>(row.questions),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function db() {
  const prisma = getPrisma();
  if (!prisma) throw new Error("Database is not configured.");
  await ensureDemoSeed(prisma);
  return prisma;
}

export async function listUploadJobs(status?: string): Promise<UploadJobDTO[]> {
  const rows = await (await db()).uploadJob.findMany({
    where: status && isUploadStatus(status) ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map(mapJob);
}

export async function createUploadJob(input: {
  storeId: string;
  sheetUrl: string;
  instructions: string;
  notes: string;
  attachments: UploadAttachment[];
}): Promise<UploadJobDTO> {
  const now = new Date().toISOString();
  const activity: UploadActivity[] = [{ at: now, actor: "faisal", message: "Submitted the sheet." }];
  const row = await (await db()).uploadJob.create({
    data: {
      storeId: input.storeId,
      sheetUrl: input.sheetUrl,
      instructions: input.instructions.slice(0, 8000),
      notes: input.notes.slice(0, 4000),
      attachments: input.attachments as Prisma.InputJsonValue,
      status: "New",
      activity: activity as Prisma.InputJsonValue,
    },
  });
  return mapJob(row);
}

export async function updateUploadJob(
  id: string,
  patch: { status?: UploadStatus; message?: string; results?: UploadResult[]; question?: string },
): Promise<UploadJobDTO> {
  const prisma = await db();
  const existing = await prisma.uploadJob.findUnique({ where: { id } });
  if (!existing) throw new Error("Upload job not found.");
  const job = mapJob(existing);
  const at = new Date().toISOString();
  if (patch.message?.trim()) job.activity.push({ at, actor: "bot", message: patch.message.trim().slice(0, 1000) });
  if (patch.question?.trim()) {
    job.questions.push({
      id: `q_${Math.random().toString(16).slice(2, 10)}`,
      question: patch.question.trim().slice(0, 1000),
      answer: null,
      askedAt: at,
    });
    job.activity.push({ at, actor: "bot", message: `Asked: ${patch.question.trim().slice(0, 240)}` });
  }
  if (patch.results?.length) {
    for (const result of patch.results.slice(0, 20)) {
      if (!result.url.startsWith("https://admin.shopify.com/") && !result.url.startsWith("https://")) continue;
      job.results.push({ label: result.label.slice(0, 160), url: result.url.slice(0, 500) });
    }
  }
  const row = await prisma.uploadJob.update({
    where: { id },
    data: {
      status: patch.status ?? (patch.question ? "Needs info" : job.status),
      activity: job.activity as Prisma.InputJsonValue,
      results: job.results as Prisma.InputJsonValue,
      questions: job.questions as Prisma.InputJsonValue,
    },
  });
  return mapJob(row);
}

export async function answerUploadQuestion(id: string, questionId: string, answer: string): Promise<UploadJobDTO> {
  const prisma = await db();
  const existing = await prisma.uploadJob.findUnique({ where: { id } });
  if (!existing) throw new Error("Upload job not found.");
  const job = mapJob(existing);
  const question = job.questions.find((item) => item.id === questionId);
  if (!question) throw new Error("Question not found.");
  question.answer = answer.trim().slice(0, 2000);
  const at = new Date().toISOString();
  job.activity.push({ at, actor: "faisal", message: `Replied: ${question.answer.slice(0, 240)}` });
  const row = await prisma.uploadJob.update({
    where: { id },
    data: {
      status: job.status === "Needs info" ? "In progress" : job.status,
      questions: job.questions as Prisma.InputJsonValue,
      activity: job.activity as Prisma.InputJsonValue,
    },
  });
  return mapJob(row);
}
