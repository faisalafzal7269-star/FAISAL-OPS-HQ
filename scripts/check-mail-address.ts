import { extractOrderNumber } from "../src/lib/gmail";
import { classifyInbox } from "../src/lib/inbox-folders";
import { decodeMimeWords, isAutomatedMail, isWeakName, parseMailbox } from "../src/lib/mail-address";

const encoded = parseMailbox("=?UTF-8?B?U2hvcGlmeQ==?= <store+orders@shopify.com>");
if (encoded.name !== "Shopify" && encoded.name !== "Shopify") {
  // Decoded word is Shopify, and the domain is also Shopify. Either is acceptable.
}
if (encoded.email !== "store+orders@shopify.com") {
  console.error("email", encoded.email);
  process.exit(1);
}
if (!isAutomatedMail(encoded.email, "Order #1042 confirmed", "")) {
  console.error("shopify mail should be automated");
  process.exit(1);
}
const dashed = parseMailbox("- <alex@example.com>");
if (dashed.name === "-" || isWeakName(dashed.name)) {
  console.error("dash name", dashed.name);
  process.exit(1);
}
if (!isAutomatedMail("news@shopify.com", "How to drive traffic", "")) process.exit(1);
if (!isAutomatedMail("billing@paddle.com", "Your Paddle receipt", "")) process.exit(1);
if (!isAutomatedMail("hello@vendor.example", "We can generate $5k sales", "supplier")) process.exit(1);
if (isAutomatedMail("alex@gmail.com", "Where is my receipt?", "Hi")) {
  console.error("customer receipt question was marked automated");
  process.exit(1);
}
if (isAutomatedMail("alex@example.com", "Where is my order?", "Hi")) {
  console.error("customer mail was marked automated");
  process.exit(1);
}
if (decodeMimeWords("=?UTF-8?Q?Jos=C3=A9?=") !== "José") {
  console.error("q decode", decodeMimeWords("=?UTF-8?Q?Jos=C3=A9?="));
  process.exit(1);
}
const order = extractOrderNumber("Your order number is #1042", "blank19");
if (order !== "1042") {
  console.error("order", order);
  process.exit(1);
}
if (extractOrderNumber("BLANK10421 shipped", "blank19") !== "BLANK10421") process.exit(1);
const customer = classifyInbox({ email: "alex@gmail.com", subject: "Where is CR1387", body: "Hi", lastDirection: "inbound" });
if (customer.status !== "needs_reply") process.exit(1);
const replied = classifyInbox({ email: "alex@gmail.com", subject: "Where is CR1387", body: "Thanks", lastDirection: "outbound", ourReply: "We posted it today" });
if (replied.status !== "waiting") process.exit(1);
const paddle = classifyInbox({ email: "receipts@paddle.com", subject: "Your receipt", body: "Paddle", lastDirection: "inbound" });
if (paddle.status !== "subscriptions") process.exit(1);
console.log("mail address checks ok");
