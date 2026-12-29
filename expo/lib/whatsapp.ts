// WhatsApp on the phone: every button hands the client's number, and the message when there is one, to the WhatsApp
// app installed on the phone. No React Native imports: the rules run under `bun test`.

/** The shortest and longest international number WhatsApp takes, in digits with the country code. */
const MIN_DIGITS = 8;
const MAX_DIGITS = 15;

/**
 * The number as WhatsApp wants it: digits only, with the country code. A Romanian number written from 0 gets 40, as on
 * the site; 00 and + before a country code are dropped; a foreign number stays as written. Null when there is no
 * number or it cannot be one (too short, too long, a Romanian number of the wrong length).
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (raw.startsWith("+")) digits = digits.replace(/^0+/, "");
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `40${digits.slice(1)}`;
  // A Romanian number written without its first 0: „722 123 456”.
  else if (digits.length === 9 && /^[237]/.test(digits)) digits = `40${digits}`;
  // „+40 (0) 722 123 456”: the national 0 written after the country code.
  if (digits.length === 12 && digits.startsWith("400")) digits = `40${digits.slice(3)}`;
  if (digits.length < MIN_DIGITS || digits.length > MAX_DIGITS || digits.startsWith("0")) return null;
  if (digits.startsWith("40") && digits.length !== 11) return null;
  return digits;
}

export interface WhatsappLinks {
  /** Opens the conversation in the WhatsApp app on the phone. */
  app: string;
  /** The same conversation through wa.me, for a phone without WhatsApp: it opens in the browser. */
  web: string;
}

/** Where a WhatsApp button goes: the conversation with that number, with the message ready when there is one. The agent presses Send. */
export function whatsappLinks(phone: string | null | undefined, text?: string | null): WhatsappLinks | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  const message = (text ?? "").trim();
  const said = message ? encodeURIComponent(message) : "";
  return {
    app: `whatsapp://send?phone=${number}${said ? `&text=${said}` : ""}`,
    web: `https://wa.me/${number}${said ? `?text=${said}` : ""}`,
  };
}

/** What a WhatsApp button's place says when the number cannot be written to. */
export const WHATSAPP_BAD_NUMBER = "Numărul de telefon nu este valid pentru WhatsApp.";
export const WHATSAPP_NOT_OPENED = "WhatsApp nu a putut fi deschis";

/**
 * Where an address of the conversation screens the app once had leads now: the lead or the contact it was about,
 * otherwise Acasă.
 */
export function formerChatRoute(params: { leadId?: string | string[]; openLead?: string | string[]; contactId?: string | string[]; openContact?: string | string[] }): string {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || null;
  const safe = (id: string | null) => (id && /^[\w-]+$/.test(id) ? id : null);
  const lead = safe(one(params.leadId) ?? one(params.openLead));
  if (lead) return `/lead/${lead}`;
  const contact = safe(one(params.contactId) ?? one(params.openContact));
  return contact ? `/contact/${contact}` : "/";
}
