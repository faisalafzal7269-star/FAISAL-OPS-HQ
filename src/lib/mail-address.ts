const PLATFORMS: Array<[RegExp, string]> = [
  [/shopify(email)?\.com$/i, "Shopify"],
  [/(^|\.)google\.com$/i, "Google"],
  [/instagram\.com$/i, "Instagram"],
  [/facebook(mail)?\.com$/i, "Facebook"],
  [/17track\./i, "17TRACK"],
  [/cjdropshipping\.com$/i, "CJ Dropshipping"],
  [/paypal\.com$/i, "PayPal"],
  [/klaviyo\.com$/i, "Klaviyo"],
  [/aftership\.com$/i, "AfterShip"],
  [/tiktok\.com$/i, "TikTok"],
  [/pinterest\.com$/i, "Pinterest"],
];

export function decodeMimeWords(value: string): string {
  return value.replace(/=\?([^?]+)\?([BQbq])\?([\s\S]*?)\?=/g, (_match, _charset, encoding, text: string) => {
    try {
      if (String(encoding).toUpperCase() === "B") {
        return Buffer.from(text.replace(/\s/g, ""), "base64").toString("utf8");
      }
      const encoded = text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_pair, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      return Buffer.from(encoded, "binary").toString("utf8");
    } catch {
      return text;
    }
  });
}

export function platformLabel(email: string): string | null {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  for (const [pattern, label] of PLATFORMS) {
    if (pattern.test(domain)) return label;
  }
  return null;
}

export function isWeakName(name: string): boolean {
  const trimmed = name.trim();
  return !trimmed || /^[-–—._\s]+$/.test(trimmed);
}

function readableLocal(email: string): string {
  const local = email.split("@")[0] || email;
  if (/no-?reply|noreply|donotreply|mailer-daemon/i.test(local)) return platformLabel(email) || email;
  const words = local.replace(/[._+-]+/g, " ").trim();
  if (!words) return email;
  return words.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Display name plus address from a From or To header, including encoded words. */
export function parseMailbox(value: string): { name: string; email: string } {
  const decoded = decodeMimeWords(value).replace(/\s+/g, " ").trim();
  const match = decoded.match(/^(.*)<([^>]+)>\s*$/);
  const email = (match ? match[2] : decoded).trim().replace(/^mailto:/i, "");
  let name = match ? match[1].replace(/^["'\s]+|["'\s]+$/g, "").trim() : "";
  if (isWeakName(name) || name.toLowerCase() === email.toLowerCase()) {
    name = platformLabel(email) || readableLocal(email);
  }
  return { name: name || email, email };
}

export function isAutomatedMail(email: string, subject: string, body: string): boolean {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (/^(no-?reply|noreply|notifications?|mailer-daemon|donotreply|do-not-reply|newsletter|receipts?|shipping|tracking)$/.test(local)) {
    return true;
  }
  if (platformLabel(email)) return true;
  return /\b(wholesale|dropship(?:ping)?|supplier|manufacturer|private label|partnership opportunity|\bmoq\b|alibaba)\b/i.test(
    `${subject}\n${body.slice(0, 600)}`,
  );
}
