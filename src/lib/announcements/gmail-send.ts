/**
 * NW6 — newsletterul pleacă prin Gmail-ul platformei (contact@…), nu prin Mailgun.
 * Reguli pure, fără rețea: ce antete trec, cum se citește răspunsul Gmail și ce vede superadminul.
 * Un rezultat necunoscut nu se reia niciodată singur, ca nimeni să nu primească același newsletter de două ori.
 */
import { ANNOUNCEMENT_REPLY_TO } from "./content";

/** Expeditorul este chiar adresa contului Gmail al platformei; Gmail refuză orice altă adresă. */
export const ANNOUNCEMENT_FROM_ADDRESS = ANNOUNCEMENT_REPLY_TO;
/** Singurele antete suplimentare care ajung în mesaj. */
export const ANNOUNCEMENT_HEADER_NAMES = ["List-Unsubscribe", "List-Unsubscribe-Post"] as const;

/** De ce stă trimiterea unui newsletter. Primele trei țin până la „Reia cei eșuați”; celelalte se ridică singure. */
export type SendHold = "auth" | "forbidden" | "config" | "quota" | "unavailable" | "daily_limit";
export type WorkerHold = Exclude<SendHold, "daily_limit">;

export const SEND_HOLD_MESSAGES: Record<SendHold, string> = {
  auth: "Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin.",
  config: "Contul de e-mail Habitoo nu este conectat. Verifică Gmail în SuperAdmin.",
  forbidden: "Contul de e-mail Habitoo nu are voie să trimită e-mailuri. Verifică Gmail în SuperAdmin.",
  quota: "Gmail a oprit trimiterea: limita zilnică a contului a fost atinsă. Trimiterea continuă singură mâine.",
  daily_limit: "Limita zilnică a contului de e-mail Habitoo a fost atinsă. Trimiterea continuă singură mâine.",
  unavailable: "Contul de e-mail Habitoo nu a răspuns. Trimiterea se reia singură în cel mult o oră.",
};
export const SEND_UNKNOWN_MESSAGE = "Nu se știe dacă e-mailul a plecat (legătura cu Gmail s-a întrerupt). Nu se retrimite, ca să nu ajungă de două ori.";
export const SEND_REJECTED_MESSAGE = "Gmail a refuzat acest e-mail. Verifică adresa destinatarului.";

export const isSendHold = (v: unknown): v is SendHold => typeof v === "string" && v in SEND_HOLD_MESSAGES;
/** Opririle care așteaptă superadminul (fără reluare automată). */
export const holdNeedsAction = (h: SendHold): boolean => h === "auth" || h === "forbidden" || h === "config";

export type GmailLikeResult =
  | { ok: true; gmailMessageId: string }
  | { ok: false; error: string; kind?: "auth" | "quota"; certain?: boolean; status?: number; reason?: "config" | "profile" | "message" };
export type GmailLikeMessage = { from: string; to: string; replyTo: string; subject: string; text: string; html: string; headers: Record<string, string> };

export type GmailSendOutcome =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; error: string; /** Sigur neplecat: se poate relua. */ certain: boolean; /** Oprește tot lotul. */ hold?: WorkerHold };

const refused = (hold: WorkerHold): GmailSendOutcome => ({ ok: false, error: SEND_HOLD_MESSAGES[hold], certain: true, hold });

/** Numai antetele din listă, cu valori ASCII pe un singur rând. Orice altceva oprește mesajul înainte de trimitere. */
export function announcementHeaders(headers: Record<string, string>): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!(ANNOUNCEMENT_HEADER_NAMES as readonly string[]).includes(name)) return null;
    if (typeof value !== "string" || !/^[\x20-\x7E]+$/.test(value)) return null;
    out[name] = value;
  }
  return out;
}

export async function sendAnnouncementViaGmail(
  m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string> },
  send: (msg: GmailLikeMessage) => Promise<GmailLikeResult>,
): Promise<GmailSendOutcome> {
  const headers = announcementHeaders(m.headers);
  if (!headers || /[\r\n<>"]/.test(m.fromName)) return { ok: false, error: "Mesajul are un antet nepermis și nu a fost trimis.", certain: true };
  let r: GmailLikeResult;
  try {
    r = await send({ from: `${m.fromName} <${ANNOUNCEMENT_FROM_ADDRESS}>`, to: m.to, replyTo: ANNOUNCEMENT_REPLY_TO, subject: m.subject, text: m.text, html: m.html, headers });
  } catch {
    return { ok: false, error: SEND_UNKNOWN_MESSAGE, certain: false };
  }
  if (r.ok) return { ok: true, providerMessageId: r.gmailMessageId || null };
  if (r.reason === "config") return refused("config");
  if (r.status === 401) return refused("auth");
  if (r.status === 403) return refused("forbidden");
  if (r.status === 429) return refused("quota");
  // Contul nu a putut fi verificat înainte de trimitere: nimic nu a plecat, iar ceilalți ar păți la fel.
  if (r.reason === "profile") return refused("unavailable");
  if (r.reason === "message") return { ok: false, error: r.error, certain: true };
  if (r.certain === true) return { ok: false, error: SEND_REJECTED_MESSAGE, certain: true };
  return { ok: false, error: SEND_UNKNOWN_MESSAGE, certain: false };
}

/* ---- Ce vede superadminul ---- */

/** De ce „Livrate” nu are cifră. */
export const DELIVERED_NOTE = "Newsletterul pleacă din contul Gmail Habitoo, iar Gmail nu confirmă livrarea: de aceea „Livrate” apare „–”. Apăsările butonului și dezabonările se numără. Nu măsurăm deschiderile.";

export type NewsletterStateInput = { status: string; accepted: number; failed: number; hold?: string | null };
/** „Netrimisă” când nimeni nu a primit nimic: toate au eșuat sau contul a refuzat de la primul e-mail. */
export function newsletterState(a: NewsletterStateInput): { label: string; tone: "ok" | "bad" | "wait" | "muted" } {
  if (a.status === "draft") return { label: "Ciornă", tone: "muted" };
  if (a.status === "scheduled") return { label: "Programată", tone: "wait" };
  const hold = isSendHold(a.hold) ? a.hold : null;
  if (a.status === "sending") {
    if (hold && holdNeedsAction(hold)) return a.accepted > 0 ? { label: "Oprită", tone: "bad" } : { label: "Netrimisă", tone: "bad" };
    if (hold) return { label: "Continuă mâine", tone: "wait" };
    return { label: "În trimitere", tone: "wait" };
  }
  if (a.accepted === 0 && a.failed > 0) return { label: "Netrimisă", tone: "bad" };
  return { label: "Trimisă", tone: "ok" };
}
/** Explicația de sub stare; goală când trimiterea merge. */
export function holdNotice(status: string, hold: string | null | undefined): string {
  return status === "sending" && isSendHold(hold) ? SEND_HOLD_MESSAGES[hold] : "";
}
