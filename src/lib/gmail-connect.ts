import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { encryptJson, decryptJson, hasEncryptionKey } from "./crypto";

const STATE_TTL_MS = 10 * 60 * 1000;

export const GMAIL_CONNECT_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.settings.basic",
  "https://www.googleapis.com/auth/adwords",
];

type ConnectState = {
  storeId: string;
  nonce: string;
  exp: number;
};

export function gmailRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/connections/gmail/callback`;
}

export function appOrigin(request: Request): string {
  const configured = process.env.AUTH_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  return new URL(request.url).origin;
}

function sign(payload: string): string {
  const secret = process.env.AUTH_SECRET || process.env.ENCRYPTION_KEY || "";
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function sealConnectState(storeId: string): string {
  if (!hasEncryptionKey()) {
    throw new Error("Set ENCRYPTION_KEY before connecting Gmail.");
  }
  if (!process.env.AUTH_SECRET) {
    throw new Error("Set AUTH_SECRET before connecting Gmail.");
  }
  const body: ConnectState = {
    storeId,
    nonce: randomBytes(16).toString("base64url"),
    exp: Date.now() + STATE_TTL_MS,
  };
  const encrypted = encryptJson(body);
  const packed = `${encrypted.iv}.${encrypted.authTag}.${encrypted.ciphertext}`;
  return `${packed}.${sign(packed)}`;
}

export function openConnectState(state: string): ConnectState {
  const parts = state.split(".");
  if (parts.length !== 4) throw new Error("The Google return link is invalid. Start the connection again.");
  const packed = parts.slice(0, 3).join(".");
  const mac = parts[3] ?? "";
  const expected = sign(packed);
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new Error("The Google return link is invalid. Start the connection again.");
  }
  const [iv, authTag, ciphertext] = parts;
  const parsed = decryptJson<ConnectState>({ iv, authTag, ciphertext });
  if (!parsed.storeId || !parsed.nonce || typeof parsed.exp !== "number" || parsed.exp < Date.now()) {
    throw new Error("The Google connection expired. Start it again.");
  }
  return parsed;
}

export function googleAuthorizeUrl(input: { origin: string; state: string }): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", gmailRedirectUri(input.origin));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_CONNECT_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", input.state);
  return url.toString();
}

export function publicConnectMessage(message: string): string {
  return message
    .replace(/ya29\.[A-Za-z0-9_\-]+/g, "[redacted]")
    .replace(/1\/\/[A-Za-z0-9_\-]+/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}
