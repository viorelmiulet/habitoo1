/**
 * AB4 — ce află agenția când abonamentul sau perioada gratuită a expirat: accesul este oprit, datele sunt
 * păstrate, telefonul Habitoo pentru activare. Aceleași propoziții pe ecranul de blocare, în mesajul primit de
 * aplicația de telefon, în notificare și în email. Textul notificării este scris și în baza de date
 * (`public.subscription_expired_notice`); un test le compară.
 */
import { CONTACT_PHONE, CONTACT_PHONE_DISPLAY, WHATSAPP_URL } from "@/components/marketing/public-identity";

export { CONTACT_PHONE_DISPLAY };
export const EXPIRED_CALL_HREF = `tel:${CONTACT_PHONE}`;
export const EXPIRED_WHATSAPP_HREF = WHATSAPP_URL;
/** Îndemnul de a suna, cu numărul din constanta site-ului. */
export const EXPIRED_CALL_LINE = `Sună la ${CONTACT_PHONE_DISPLAY} pentru activare`;
export const EXPIRED_WHATSAPP_LABEL = "Scrie pe WhatsApp";
export const EXPIRED_TELL_ADMIN = "Anunță administratorul agenției.";
export const EXPIRED_DATA_KEPT = "Datele agenției sunt păstrate.";

/** Data expirării, ca în baza de date: „28.12.2026”, după ora României. */
export function expiryDate(expiresAt: string): string {
  const parts = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(new Date(expiresAt));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}.${part("month")}.${part("year")}`;
}

/** Ce s-a întâmplat: „Abonamentul agenției a expirat pe 28.12.2026.”; fără dată când nu se știe. */
export function expiredHappened(trial: boolean, expiresAt: string | null | undefined): string {
  const what = trial ? "Perioada gratuită a agenției s-a încheiat" : "Abonamentul agenției a expirat";
  return expiresAt && !Number.isNaN(new Date(expiresAt).getTime()) ? `${what} pe ${expiryDate(expiresAt)}.` : `${what}.`;
}

export function expiredTitle(trial: boolean): string {
  return trial ? "Perioada gratuită s-a încheiat" : "Abonamentul a expirat";
}

/** Notificarea administratorului la expirare (aceeași în `public.subscription_expired_notice`). */
export function expiredNotice(trial: boolean, expiresAt: string): { title: string; body: string } {
  return { title: expiredTitle(trial), body: `${expiredHappened(trial, expiresAt)} Accesul este oprit, iar datele agenției sunt păstrate. ${EXPIRED_CALL_LINE}.` };
}

export type ExpiredAccess = { trial: boolean; expiresAt: string | null | undefined; isAdmin: boolean };

/** Mesajul primit de aplicația de telefon și de orice operație refuzată: o singură frază, cu telefonul. */
export function expiredAccessMessage({ trial, expiresAt, isAdmin }: ExpiredAccess): string {
  const base = `${expiredHappened(trial, expiresAt)} Accesul este oprit, iar datele agenției sunt păstrate. ${EXPIRED_CALL_LINE}.`;
  return isAdmin ? base : `${base} ${EXPIRED_TELL_ADMIN}`;
}

/** Ecranul de blocare: titlu, ce s-a întâmplat, apelul la apăsare, WhatsApp și îndemnul pentru agent. */
export function expiredAccessContent({ trial, expiresAt, isAdmin }: ExpiredAccess) {
  return {
    title: expiredTitle(trial),
    body: `${expiredHappened(trial, expiresAt)} Accesul la aplicație este oprit. ${EXPIRED_DATA_KEPT}`,
    call: { label: EXPIRED_CALL_LINE, href: EXPIRED_CALL_HREF },
    whatsapp: { label: EXPIRED_WHATSAPP_LABEL, href: EXPIRED_WHATSAPP_HREF },
    tellAdmin: isAdmin ? null : EXPIRED_TELL_ADMIN,
  };
}
