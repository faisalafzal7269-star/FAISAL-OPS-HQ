export function redact(text: string, secrets: Array<string | null | undefined>): string {
  let output = text.slice(0, 400);
  for (const secret of secrets) {
    if (secret && secret.length > 3) output = output.split(secret).join("[redacted]");
  }
  return output;
}

export async function requestJson(
  url: string,
  init: RequestInit,
  secrets: Array<string | null | undefined>,
): Promise<{ ok: boolean; status: number; json: unknown; errorText: string }> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return {
    ok: response.ok,
    status: response.status,
    json,
    errorText: response.ok ? "" : redact(text, secrets),
  };
}
