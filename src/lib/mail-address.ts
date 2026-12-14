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
  [/(^|\.)x\.ai$/i, "xAI"],
  [/paddle\.com$/i, "Paddle"],
  [/dianxiaomi\.com$/i, "Dianxiaomi"],
  [/dianxiaomi\.net$/i, "Dianxiaomi"],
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

const CONSUMER_MAIL = /@(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail)\./i;

const MARKETING =
  /how to drive traffic|your buyer is waiting|generate \$\s?\d|receipt|invoice|billing|unsubscribe|grow your (store|sales)|marketing|dianxiaomi|paddle|xai|grok/i;

export function isAutomatedMail(email: string, subject: string, body: string): boolean {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const text = `${subject}\n${body.slice(0, 800)}`;
  if (/^(no-?reply|noreply|notifications?|mailer-daemon|donotreply|do-not-reply|newsletter|receipts?|billing|shipping|tracking|news)$/.test(local)) {
    return true;
  }
  if (platformLabel(email)) return true;
  if (/\b(wholesale|dropship(?:ping)?|supplier|manufacturer|private label|partnership opportunity|\bmoq\b|alibaba|dianxiaomi)\b/i.test(text)) {
    return true;
  }
  if (MARKETING.test(text) && !CONSUMER_MAIL.test(email)) return true;
  return false;
}
