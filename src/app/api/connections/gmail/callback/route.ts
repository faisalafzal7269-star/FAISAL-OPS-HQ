import { defaultGmailAlias, resolveStoredGmail, saveSendAsStatus, testGmail } from "@/lib/gmail";
import { appOrigin, gmailRedirectUri, openConnectState, publicConnectMessage } from "@/lib/gmail-connect";
import { rejectIfUnauthorized } from "@/lib/guard";
import { getStore, markProviderTest, readProviderSecret, updateStore, writeProviderSecret } from "@/lib/repository";
import { requestJson } from "@/lib/remote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function back(origin: string, storeId: string, gmail: "ok" | "error", message: string) {
  const url = new URL("/", origin);
  url.searchParams.set("workspace", "connections");
  url.searchParams.set("gmail", gmail);
  if (storeId) url.searchParams.set("storeId", storeId);
  url.searchParams.set("message", publicConnectMessage(message));
  return Response.redirect(url);
}

function emailFromIdToken(idToken: string): string {
  const payload = idToken.split(".")[1];
  if (!payload) return "";
  try {
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: string };
    return json.email?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const url = new URL(request.url);
  const stateParam = url.searchParams.get("state") ?? "";
  let storeId = "";
  try {
    storeId = stateParam ? openConnectState(stateParam).storeId : "";
  } catch {
    storeId = "";
  }

  const denied = await rejectIfUnauthorized();
  if (denied) return back(origin, storeId, "error", "Sign in as the owner before finishing the Gmail connection.");

  const googleError = url.searchParams.get("error");
  if (googleError) {
    return back(origin, storeId, "error", "Google did not grant access. Nothing was saved.");
  }

  try {
    const state = openConnectState(stateParam);
    storeId = state.storeId;
    const code = url.searchParams.get("code") ?? "";
    if (!code) return back(origin, storeId, "error", "Google did not return an authorization code.");
    const store = await getStore(storeId);
    if (!store) return back(origin, storeId, "error", "That store was not found.");

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
    if (!clientId || !clientSecret) {
      return back(origin, storeId, "error", "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set.");
    }

    const exchanged = await requestJson(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: gmailRedirectUri(origin),
          grant_type: "authorization_code",
        }),
      },
      [code, clientId, clientSecret],
    );
    const tokenBody =
      exchanged.json && typeof exchanged.json === "object"
        ? (exchanged.json as { refresh_token?: string; access_token?: string; id_token?: string })
        : {};
    if (!exchanged.ok) {
      return back(origin, storeId, "error", "Google did not accept the authorization code.");
    }
    if (!tokenBody.refresh_token) {
      return back(
        origin,
        storeId,
        "error",
        "Google did not return a refresh token. Remove this app's access in that Google account and connect again.",
      );
    }

    let connectedEmail = tokenBody.id_token ? emailFromIdToken(tokenBody.id_token) : "";
    if (!connectedEmail && tokenBody.access_token) {
      const profile = await requestJson(
        "https://openidconnect.googleapis.com/v1/userinfo",
        { headers: { Authorization: `Bearer ${tokenBody.access_token}` } },
        [tokenBody.access_token, tokenBody.refresh_token],
      );
      const email =
        profile.json && typeof profile.json === "object" && "email" in profile.json
          ? String((profile.json as { email?: string }).email ?? "")
          : "";
      connectedEmail = email.trim();
    }

    const previous = (await readProviderSecret(storeId, "gmail")) ?? {};
    const senderAlias = previous.senderAlias?.trim() || defaultGmailAlias(store);
    await writeProviderSecret(storeId, "gmail", {
      useAppClient: "true",
      refreshToken: tokenBody.refresh_token,
      connectedEmail,
      senderAlias,
    });
    const previousAds = (await readProviderSecret(storeId, "google_ads")) ?? {};
    await writeProviderSecret(storeId, "google_ads", {
      useAppClient: "true",
      refreshToken: tokenBody.refresh_token,
      connectedEmail,
      customerId: previousAds.customerId || "",
      loginCustomerId: previousAds.loginCustomerId || "",
      developerToken: previousAds.developerToken || "",
    });
    if (senderAlias) await updateStore(storeId, { senderAlias });

    const saved = resolveStoredGmail({
      useAppClient: "true",
      refreshToken: tokenBody.refresh_token,
      senderAlias,
      connectedEmail,
    });
    const tested = saved ? await testGmail(saved) : { ok: false, message: "Gmail credentials could not be resolved.", sendAs: null };
    if (tested.sendAs) await saveSendAsStatus(storeId, tested.sendAs);
    await markProviderTest(storeId, "gmail", tested.ok, tested.message);
    if (!tested.ok) return back(origin, storeId, "error", tested.message);
    const who = connectedEmail ? `Connected as ${connectedEmail}.` : "Gmail connected.";
    return back(origin, storeId, "ok", `${who} ${tested.message}`.trim());
  } catch (error) {
    console.error("Gmail connect callback failed");
    const message = error instanceof Error ? error.message : "Could not finish the Gmail connection.";
    return back(origin, storeId, "error", message);
  }
}
