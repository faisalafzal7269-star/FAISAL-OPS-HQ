import { gmailNamesFor, INBOX_FOLDERS } from "./inbox-folders";
import type { TicketStatus } from "./types";

type GmailLabel = { id?: string; name?: string; type?: string };

const cache = new Map<string, Record<string, string>>();

const MANAGED = INBOX_FOLDERS.map((folder) => folder.gmailName).filter(Boolean);

async function gmailFetch(accessToken: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  const json = (await response.json().catch(() => null)) as { labels?: GmailLabel[]; id?: string; error?: { message?: string } } | null;
  return { ok: response.ok, json };
}

export async function ensureInboxLabels(accessToken: string): Promise<Record<string, string>> {
  const key = accessToken.slice(0, 16);
  const cached = cache.get(key);
  if (cached) return cached;
  const listed = await gmailFetch(accessToken, "labels");
  const map: Record<string, string> = {};
  for (const label of listed.json?.labels || []) {
    if (label.name && label.id) map[label.name] = label.id;
  }
  for (const folder of INBOX_FOLDERS) {
    if (!folder.gmailName || map[folder.gmailName]) continue;
    const created = await gmailFetch(accessToken, "labels", {
      method: "POST",
      body: JSON.stringify({
        name: folder.gmailName,
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
        color: { backgroundColor: folder.color, textColor: folder.text },
      }),
    });
    if (created.json?.id) map[folder.gmailName] = created.json.id;
  }
  cache.set(key, map);
  return map;
}

export async function applyInboxLabel(
  accessToken: string,
  threadId: string,
  status: TicketStatus,
  category: string,
): Promise<void> {
  if (!threadId) return;
  const map = await ensureInboxLabels(accessToken);
  const wanted = new Set(gmailNamesFor(status, category));
  const addLabelIds = [...wanted].map((name) => map[name]).filter(Boolean);
  const removeLabelIds = MANAGED.filter((name) => !wanted.has(name))
    .map((name) => map[name])
    .filter(Boolean);
  if (!addLabelIds.length && !removeLabelIds.length) return;
  await gmailFetch(accessToken, `threads/${encodeURIComponent(threadId)}/modify`, {
    method: "POST",
    body: JSON.stringify({ addLabelIds, removeLabelIds }),
  }).catch(() => undefined);
}
