import { firstName } from "./format";
import type { BrandKey, Language } from "./types";

export type DraftFlags = {
  language: Language;
  warmer: boolean;
  credit: boolean;
  photos: boolean;
  transit: boolean;
  cancellation: boolean;
  reassure: boolean;
};

export type DraftContext = {
  brandKey: BrandKey;
  storeName: string;
  senderAlias: string;
  customerName: string;
  orderNumber: string;
  category: string;
  fulfillmentStatus: string;
  carrier: string | null;
  chargebackRisk: string;
};

type Bundle = {
  greet: (name: string) => string;
  intro: string | null;
  warmer: string;
  size: (order: string) => string;
  quality: (order: string) => string;
  cancelAsk: (order: string) => string;
  delivery: (order: string) => string;
  general: (order: string) => string;
  transit: (order: string, carrier: string) => string;
  transitDelivered: string;
  credit: string;
  creditAfterTransit: string;
  photos: string;
  cancelUnfulfilled: string;
  cancelDelivered: string;
  reassure: string;
  signoff: (team: string, alias: string) => string;
};

const we: Record<Language, Bundle> = {
  EN: {
    greet: (name) => `Hello ${name},`,
    intro: null,
    warmer:
      "We are sorry this has been frustrating, and we appreciate you writing to us so we can put it right.",
    size: (order) =>
      `Thank you for writing to us about order ${order}. We are sorry the size was not right.`,
    quality: (order) =>
      `Thank you for writing to us about order ${order}. We are sorry the item did not arrive as you expected.`,
    cancelAsk: (order) =>
      `Thank you for writing to us about order ${order}. We can see you would like this order stopped.`,
    delivery: (order) =>
      `Thank you for writing to us about order ${order}. We are sorry the delivery has been a worry.`,
    general: (order) => `Thank you for writing to us about order ${order}.`,
    transit: (order, carrier) =>
      `Order ${order} is still in transit${carrier}. We should not cancel it or treat it as a return until delivery is confirmed. If the parcel arrives and you still want help, reply to this email and we will arrange the next step.`,
    transitDelivered:
      "This order is already delivered, so the in-transit hold does not apply. Tell us how you would like to proceed and we will take it from there.",
    credit:
      "Once the return reaches us and has been checked, we will add 110% store credit to your account.",
    creditAfterTransit:
      "If you send it back after delivery is confirmed, we will add 110% store credit once the return reaches us and has been checked.",
    photos:
      "Please reply with clear photos of the item, including the area that is wrong and the label, so we can review it properly.",
    cancelUnfulfilled:
      "This order has not been dispatched. We are cancelling it so it will not be sent. Once the cancellation is confirmed, the payment will be reversed to the original payment method.",
    cancelDelivered:
      "This order has already been delivered, so it can no longer be cancelled. Reply if you would like us to look at a return.",
    reassure:
      "A payment dispute is not needed while we are already handling this. It would only slow the outcome down.",
    signoff: (team, alias) => `Kind regards,\n${team}\n${alias}`,
  },
  DE: {
    greet: (name) => `Guten Tag ${name},`,
    intro: null,
    warmer:
      "Es tut uns leid, dass das so ärgerlich war. Danke, dass Sie uns geschrieben haben, damit wir es in Ordnung bringen können.",
    size: (order) =>
      `Vielen Dank für Ihre Nachricht zur Bestellung ${order}. Es tut uns leid, dass die Größe nicht gepasst hat.`,
    quality: (order) =>
      `Vielen Dank für Ihre Nachricht zur Bestellung ${order}. Es tut uns leid, dass der Artikel nicht so angekommen ist, wie Sie es erwartet haben.`,
    cancelAsk: (order) =>
      `Vielen Dank für Ihre Nachricht zur Bestellung ${order}. Wir sehen, dass Sie die Bestellung anhalten möchten.`,
    delivery: (order) =>
      `Vielen Dank für Ihre Nachricht zur Bestellung ${order}. Es tut uns leid, dass die Lieferung Sorgen macht.`,
    general: (order) => `Vielen Dank für Ihre Nachricht zur Bestellung ${order}.`,
    transit: (order, carrier) =>
      `Die Bestellung ${order} ist noch unterwegs${carrier}. Wir sollten sie nicht stornieren und noch nicht als Retoure behandeln, bis die Zustellung bestätigt ist. Wenn das Paket ankommt und Sie weiterhin Hilfe möchten, antworten Sie auf diese E-Mail. Wir klären dann den nächsten Schritt.`,
    transitDelivered:
      "Diese Bestellung wurde bereits zugestellt. Ein Hinweis auf den Versandweg trifft daher nicht mehr zu. Schreiben Sie uns, wie wir weiterhelfen sollen.",
    credit:
      "Sobald die Rücksendung bei uns eingegangen und geprüft wurde, schreiben wir Ihnen 110% als Store-Guthaben gut.",
    creditAfterTransit:
      "Wenn Sie den Artikel nach bestätigter Zustellung zurücksenden, schreiben wir Ihnen 110% als Store-Guthaben gut, sobald die Rücksendung bei uns eingegangen und geprüft wurde.",
    photos:
      "Bitte antworten Sie mit klaren Fotos des Artikels, einschließlich der Stelle, die nicht stimmt, und des Etiketts. Dann können wir es richtig prüfen.",
    cancelUnfulfilled:
      "Diese Bestellung wurde noch nicht versendet. Wir stornieren sie, damit sie nicht hinausgeht. Sobald die Stornierung bestätigt ist, wird die Zahlung auf den ursprünglichen Zahlungsweg zurückgebucht.",
    cancelDelivered:
      "Diese Bestellung wurde bereits zugestellt und kann nicht mehr storniert werden. Antworten Sie uns, wenn wir eine Rücksendung prüfen sollen.",
    reassure:
      "Eine Zahlungsstreitigkeit ist nicht nötig, solange wir das bereits bearbeiten. Sie würde das Ergebnis nur verzögern.",
    signoff: (team, alias) => `Herzliche Grüße\n${team}\n${alias}`,
  },
  ES: {
    greet: (name) => `Hola ${name},`,
    intro: null,
    warmer:
      "Sentimos que esto haya sido tan frustrante y agradecemos que nos hayas escrito para poder resolverlo.",
    size: (order) =>
      `Gracias por escribirnos sobre el pedido ${order}. Sentimos que la talla no haya sido la correcta.`,
    quality: (order) =>
      `Gracias por escribirnos sobre el pedido ${order}. Sentimos que el artículo no haya llegado como esperabas.`,
    cancelAsk: (order) =>
      `Gracias por escribirnos sobre el pedido ${order}. Vemos que quieres detener este pedido.`,
    delivery: (order) =>
      `Gracias por escribirnos sobre el pedido ${order}. Sentimos que la entrega te esté preocupando.`,
    general: (order) => `Gracias por escribirnos sobre el pedido ${order}.`,
    transit: (order, carrier) =>
      `El pedido ${order} todavía está en camino${carrier}. No debemos cancelarlo ni tratarlo como una devolución hasta que la entrega esté confirmada. Si llega y sigues necesitando ayuda, responde a este correo y organizamos el siguiente paso.`,
    transitDelivered:
      "Este pedido ya se entregó, así que el aviso de tránsito ya no aplica. Cuéntanos cómo quieres seguir y lo vemos juntos.",
    credit:
      "Cuando la devolución llegue y la hayamos revisado, añadiremos un 110% de crédito en la tienda.",
    creditAfterTransit:
      "Si lo devuelves cuando la entrega ya esté confirmada, añadiremos un 110% de crédito en la tienda en cuanto la devolución llegue y la hayamos revisado.",
    photos:
      "Responde con fotos claras del artículo, incluida la zona que no está bien y la etiqueta, para que podamos revisarlo.",
    cancelUnfulfilled:
      "Este pedido todavía no se ha enviado. Lo cancelamos para que no salga. Cuando la cancelación quede confirmada, el pago se devolverá al método original.",
    cancelDelivered:
      "Este pedido ya se entregó y ya no se puede cancelar. Respóndenos si quieres que revisemos una devolución.",
    reassure:
      "No hace falta abrir una disputa de pago mientras ya lo estamos gestionando. Solo retrasaría el resultado.",
    signoff: (team, alias) => `Un saludo cordial,\n${team}\n${alias}`,
  },
};

const jamie: Record<Language, Bundle> = {
  EN: {
    greet: (name) => `Hello ${name},`,
    intro: "Jamie here from The Drenn.",
    warmer: "I am sorry this has been a worry. You should not have to chase us for it.",
    size: (order) =>
      `Thank you for writing about order ${order}. I am sorry the size was not right.`,
    quality: (order) =>
      `Thank you for writing about order ${order}. I am sorry the item was not right when it arrived.`,
    cancelAsk: (order) =>
      `Thank you for writing about order ${order}. I can see you want it stopped, and I have picked this up myself.`,
    delivery: (order) =>
      `Thank you for writing about order ${order}. I am sorry the wait has been worrying.`,
    general: (order) => `Thank you for writing about order ${order}. I have picked this up myself.`,
    transit: (order, carrier) =>
      `I have checked order ${order} and it is still in transit${carrier}. I will not treat it as a return or a cancellation until delivery is confirmed. I am watching the tracking and I will write if anything changes.`,
    transitDelivered:
      "I have checked and this one is already delivered, so it is not still in transit. Tell me what you need and I will sort the next step.",
    credit:
      "Once a return reaches us and has been checked, I will add 110% store credit to your account.",
    creditAfterTransit:
      "If you still want to send it back after delivery is confirmed, I will add 110% store credit once the return reaches us and has been checked.",
    photos:
      "Could you reply with clear photos of the item, including the area that is wrong and the label? I want to see it properly before I decide the next step.",
    cancelUnfulfilled:
      "This order has not been dispatched. I am cancelling it now so it will not be sent. Once the cancellation is confirmed, the payment reversal will go back to the original payment method. I will write again when that is confirmed.",
    cancelDelivered:
      "This one has already been delivered, so I cannot cancel the shipment. Reply and I will look at a return with you.",
    reassure:
      "There is no need to open a payment dispute. I am looking after this personally, and a dispute would only slow it down.",
    signoff: (_team, alias) => `Warmly,\nJamie\nThe Drenn\n${alias}`,
  },
  DE: {
    greet: (name) => `Guten Tag ${name},`,
    intro: "hier ist Jamie von The Drenn.",
    warmer: "Es tut mir leid, dass Ihnen das Sorgen gemacht hat. Sie sollten uns dafür nicht hinterherlaufen müssen.",
    size: (order) =>
      `Danke für Ihre Nachricht zur Bestellung ${order}. Es tut mir leid, dass die Größe nicht gepasst hat.`,
    quality: (order) =>
      `Danke für Ihre Nachricht zur Bestellung ${order}. Es tut mir leid, dass der Artikel nicht in Ordnung ankam.`,
    cancelAsk: (order) =>
      `Danke für Ihre Nachricht zur Bestellung ${order}. Ich sehe, dass Sie sie stoppen möchten, und ich kümmere mich persönlich darum.`,
    delivery: (order) =>
      `Danke für Ihre Nachricht zur Bestellung ${order}. Es tut mir leid, dass die Wartezeit Sorgen macht.`,
    general: (order) =>
      `Danke für Ihre Nachricht zur Bestellung ${order}. Ich kümmere mich persönlich darum.`,
    transit: (order, carrier) =>
      `Ich habe die Bestellung ${order} geprüft. Sie ist noch unterwegs${carrier}. Ich behandle sie noch nicht als Retoure oder Stornierung, bis die Zustellung bestätigt ist. Ich beobachte die Sendung und schreibe Ihnen, wenn sich etwas ändert.`,
    transitDelivered:
      "Ich habe nachgesehen: Die Bestellung ist bereits zugestellt und nicht mehr unterwegs. Schreiben Sie mir, was Sie brauchen.",
    credit:
      "Sobald eine Rücksendung bei uns eingeht und geprüft wurde, schreibe ich Ihnen 110% als Store-Guthaben gut.",
    creditAfterTransit:
      "Wenn Sie den Artikel nach bestätigter Zustellung zurücksenden möchten, schreibe ich Ihnen 110% als Store-Guthaben gut, sobald die Rücksendung bei uns eingeht und geprüft wurde.",
    photos:
      "Können Sie mir klare Fotos des Artikels schicken, einschließlich der Stelle, die nicht stimmt, und des Etiketts? Ich möchte es selbst sehen, bevor ich den nächsten Schritt festlege.",
    cancelUnfulfilled:
      "Diese Bestellung wurde noch nicht versendet. Ich storniere sie jetzt, damit sie nicht hinausgeht. Sobald die Stornierung bestätigt ist, geht die Zahlung auf den ursprünglichen Zahlungsweg zurück. Ich schreibe Ihnen wieder, wenn das bestätigt ist.",
    cancelDelivered:
      "Die Bestellung wurde bereits zugestellt, daher kann ich den Versand nicht mehr stornieren. Antworten Sie mir, dann sehen wir uns eine Rücksendung an.",
    reassure:
      "Sie müssen keine Zahlungsstreitigkeit eröffnen. Ich kümmere mich persönlich darum, und eine Streitigkeit würde es nur verzögern.",
    signoff: (_team, alias) => `Herzliche Grüße\nJamie\nThe Drenn\n${alias}`,
  },
  ES: {
    greet: (name) => `Hola ${name},`,
    intro: "soy Jamie, de The Drenn.",
    warmer: "Siento que esto te haya preocupado. No deberías tener que perseguirnos por ello.",
    size: (order) =>
      `Gracias por escribir sobre el pedido ${order}. Siento que la talla no haya sido la correcta.`,
    quality: (order) =>
      `Gracias por escribir sobre el pedido ${order}. Siento que el artículo no llegara bien.`,
    cancelAsk: (order) =>
      `Gracias por escribir sobre el pedido ${order}. Veo que quieres detenerlo y me encargo yo personalmente.`,
    delivery: (order) =>
      `Gracias por escribir sobre el pedido ${order}. Siento que la espera te haya preocupado.`,
    general: (order) => `Gracias por escribir sobre el pedido ${order}. Me encargo yo personalmente.`,
    transit: (order, carrier) =>
      `He revisado el pedido ${order} y todavía está en camino${carrier}. No lo trataré como una devolución ni como una cancelación hasta que la entrega esté confirmada. Sigo el seguimiento y te escribo si cambia algo.`,
    transitDelivered:
      "Lo he revisado: este pedido ya se entregó, así que ya no está en camino. Dime qué necesitas y lo vemos.",
    credit:
      "Cuando una devolución llegue y la hayamos revisado, añadiré un 110% de crédito en la tienda.",
    creditAfterTransit:
      "Si quieres devolverlo cuando la entrega ya esté confirmada, añadiré un 110% de crédito en la tienda en cuanto llegue y lo hayamos revisado.",
    photos:
      "¿Puedes responder con fotos claras del artículo, incluida la zona que no está bien y la etiqueta? Quiero verlo bien antes de decidir el siguiente paso.",
    cancelUnfulfilled:
      "Este pedido todavía no se ha enviado. Lo cancelo ahora para que no salga. Cuando la cancelación quede confirmada, el pago volverá al método original. Te escribo de nuevo cuando esté confirmado.",
    cancelDelivered:
      "Este pedido ya se entregó, así que no puedo cancelar el envío. Respóndeme y miramos una devolución.",
    reassure:
      "No hace falta abrir una disputa de pago. Me encargo yo personalmente y una disputa solo lo retrasaría.",
    signoff: (_team, alias) => `Un saludo cercano,\nJamie\nThe Drenn\n${alias}`,
  },
};

function voiceOf(brandKey: BrandKey): "we" | "jamie" {
  return brandKey === "drenn" ? "jamie" : "we";
}

function teamName(ctx: DraftContext, language: Language): string {
  if (ctx.brandKey === "curvay") {
    if (language === "DE") return "Curvay Kundenservice";
    if (language === "ES") return "Atención al cliente de Curvay";
    return "Curvay Customer Care";
  }
  if (ctx.brandKey === "drenn") return "The Drenn";
  if (ctx.brandKey === "blank19") return "BLANK19";
  return ctx.storeName;
}

function carrierBit(language: Language, carrier: string | null): string {
  if (!carrier) return "";
  if (language === "DE") return ` mit ${carrier}`;
  if (language === "ES") return ` con ${carrier}`;
  return ` with ${carrier}`;
}

function render(ctx: DraftContext, flags: DraftFlags): string {
  const bundle = (voiceOf(ctx.brandKey) === "jamie" ? jamie : we)[flags.language];
  const name = firstName(ctx.customerName);
  const carrier = carrierBit(flags.language, ctx.carrier);
  const parts: string[] = [bundle.greet(name)];
  if (bundle.intro) parts.push(bundle.intro);
  if (flags.warmer) parts.push(bundle.warmer);

  if (ctx.category === "size_return") {
    parts.push(bundle.size(ctx.orderNumber));
    if (ctx.brandKey === "blank19" && !flags.credit) {
      parts.push(
        flags.language === "DE"
          ? "Schreiben Sie uns die gewünschte Größe, dann organisieren wir einen Umtausch."
          : flags.language === "ES"
            ? "Dinos la talla que necesitas y organizamos un cambio."
            : "Tell us the size you need and we will arrange an exchange.",
      );
    }
  }
  else if (ctx.category === "quality") parts.push(bundle.quality(ctx.orderNumber));
  else if (ctx.category === "cancellation" || ctx.category === "in_transit_cancel") {
    parts.push(bundle.cancelAsk(ctx.orderNumber));
  } else if (ctx.category === "delivery") parts.push(bundle.delivery(ctx.orderNumber));
  else parts.push(bundle.general(ctx.orderNumber));

  const inTransit = ctx.fulfillmentStatus === "IN_TRANSIT";
  if (inTransit) parts.push(bundle.transit(ctx.orderNumber, carrier));
  else if (flags.transit) parts.push(bundle.transitDelivered);

  if (flags.cancellation) {
    if (ctx.fulfillmentStatus === "UNFULFILLED") parts.push(bundle.cancelUnfulfilled);
    else if (ctx.fulfillmentStatus === "DELIVERED") parts.push(bundle.cancelDelivered);
  }

  if (flags.credit) parts.push(inTransit ? bundle.creditAfterTransit : bundle.credit);
  if (flags.photos) parts.push(bundle.photos);
  if (flags.reassure) parts.push(bundle.reassure);
  parts.push(bundle.signoff(teamName(ctx, flags.language), ctx.senderAlias));
  return parts.join("\n\n");
}

export function defaultFlags(input: {
  brandKey: BrandKey;
  category: string;
  fulfillmentStatus: string;
  chargebackRisk: string;
  language: Language;
}): DraftFlags {
  const inTransit = input.fulfillmentStatus === "IN_TRANSIT";
  return {
    language: input.language,
    warmer: input.brandKey === "drenn",
    credit: input.brandKey === "curvay" && input.category === "size_return" && !inTransit,
    photos: input.category === "quality",
    transit: inTransit || input.category === "delivery" || input.category === "in_transit_cancel",
    cancellation: input.category === "cancellation",
    reassure: input.brandKey === "drenn" || input.chargebackRisk === "High",
  };
}

export function composeDraft(ctx: DraftContext, flags: DraftFlags): {
  draft: string;
  translation: string | null;
  language: Language;
} {
  const draft = render(ctx, flags);
  const translation = flags.language === "EN" ? null : render(ctx, { ...flags, language: "EN" });
  return { draft, translation, language: flags.language };
}

const CHIP_LANGUAGE: Record<string, Language> = {
  "Translate to DE": "DE",
  "Translate to ES": "ES",
  "Translate to EN": "EN",
};

export function resolveFlags(input: {
  ctx: DraftContext;
  customerLanguage: Language;
  instruction: string;
  applied: string[];
}): { flags: DraftFlags; refused: string[] } {
  const flags = defaultFlags({
    brandKey: input.ctx.brandKey,
    category: input.ctx.category,
    fulfillmentStatus: input.ctx.fulfillmentStatus,
    chargebackRisk: input.ctx.chargebackRisk,
    language: input.customerLanguage,
  });
  const refused: string[] = [];
  const instruction = input.instruction.trim();
  const regenerate = instruction === "Regenerate Draft" && input.applied.length === 0;
  if (regenerate) return { flags, refused };

  const notes = [...input.applied];
  if (instruction && instruction !== "Regenerate Draft") notes.push(instruction);

  for (const note of notes) {
    const exact = note.trim();
    if (exact === "Make warmer") flags.warmer = true;
    else if (exact === "Offer 110% store credit") flags.credit = true;
    else if (exact === "Ask for photos") flags.photos = true;
    else if (exact === "Explain in transit") flags.transit = true;
    else if (CHIP_LANGUAGE[exact]) flags.language = CHIP_LANGUAGE[exact];
    else if (exact === "Regenerate Draft") continue;
    else applyFreeform(flags, exact, refused);
  }
  return { flags, refused };
}

function applyFreeform(flags: DraftFlags, instruction: string, refused: string[]) {
  const text = instruction.toLowerCase();
  if (/asian sizing|made in china|chinese sizing/.test(text)) refused.push("origin");
  if (/(?:€|£|\$)\s?\d|\b\d+(?:[.,]\d{2})?\s?(?:eur|gbp|usd|euros?|pounds?)\b/.test(text)) {
    refused.push("amount");
  }
  if (/warm|friendlier|kinder|empath/.test(text)) flags.warmer = true;
  if (/110|store credit|guthaben|cr[eé]dito/.test(text)) flags.credit = true;
  if (/photo|foto|imagen/.test(text)) flags.photos = true;
  if (/in transit|unterwegs|en camino|not yet delivered/.test(text)) flags.transit = true;
  if (/to german|in german|auf deutsch|translate to de/.test(text)) flags.language = "DE";
  if (/to spanish|in spanish|espa[nñ]ol|translate to es/.test(text)) flags.language = "ES";
  if (/to english|in english|translate to en/.test(text)) flags.language = "EN";
}

export function violatesBrandVoice(draft: string, brandKey: BrandKey, language: Language): boolean {
  if (brandKey === "drenn") return false;
  if (/asian sizing|made in china|chinese sizing/i.test(draft)) return true;
  if (/(?:€|£|\$)\s?\d/.test(draft)) return true;
  if (language === "EN" && /\bI(?:'m|'ve|'ll|'d)?\b/.test(draft)) return true;
  if (language === "DE" && /\bich\b/i.test(draft)) return true;
  if (language === "ES" && /\b(?:yo|soy|estoy|puedo|quiero)\b/i.test(draft)) return true;
  return false;
}

export function draftContextFrom(input: {
  brandKey: BrandKey;
  storeName: string;
  senderAlias: string;
  customerName: string;
  orderNumber: string;
  category: string;
  fulfillmentStatus: string;
  carrier: string | null;
  chargebackRisk: string;
}): DraftContext {
  return input;
}
