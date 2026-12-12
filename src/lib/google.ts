import { requestJson } from "./remote";

export async function googleAccessToken(input: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{ ok: true; accessToken: string } | { ok: false; message: string }> {
  const secrets = [input.clientId, input.clientSecret, input.refreshToken];
  try {
    const result = await requestJson(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: input.clientId,
          client_secret: input.clientSecret,
          refresh_token: input.refreshToken,
          grant_type: "refresh_token",
        }),
      },
      secrets,
    );
    const accessToken =
      result.json && typeof result.json === "object" && "access_token" in result.json
        ? String((result.json as { access_token?: string }).access_token ?? "")
        : "";
    if (!result.ok || !accessToken) {
      return { ok: false, message: `Google rejected the refresh token (${result.status}). ${result.errorText}` };
    }
    return { ok: true, accessToken };
  } catch {
    return { ok: false, message: "Could not reach Google to refresh the token." };
  }
}
