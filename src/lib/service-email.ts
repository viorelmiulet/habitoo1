/**
 * ML1 — e-mailurile de serviciu Habitoo pleacă prin Lovable Emails, printr-o singură funcție.
 * Reguli pure, fără rețea: ce se trimite, cum se citește răspunsul serviciului și ce vede agentul.
 * Aceeași cheie înseamnă același e-mail: o reluare nu trimite a doua oară.
 */

/** Subdomeniul Lovable Emails și domeniul din adresa expeditorului; aceleași ca în `email-templates/send-email.ts`. */
export const SERVICE_EMAIL_SENDER_DOMAIN = "notify.habitoo.ro";
export const SERVICE_EMAIL_FROM_ADDRESS = "noreply@habitoo.ro";
export const SERVICE_EMAIL_DEFAULT_NAME = "Habitoo CRM";

/** Ce fel de e-mail este; apare în jurnalul serviciului, niciodată cu adrese. */
export const SERVICE_EMAIL_LABELS = ["client-offer", "owner-report", "portal-lead", "portal-leads-recovered", "account-deletion"] as const;
export type ServiceEmailLabel = (typeof SERVICE_EMAIL_LABELS)[number];

export type ServiceEmailAttachment = { filename: string; contentType: string; data: Uint8Array };
export type ServiceEmail = {
  to: string;
  subject: string;
  text: string;
  /** Lipsă = se face din text, cu aceleași cuvinte. */
  html?: string | null;
  /** Numele afișat al expeditorului (de exemplu agentul); adresa este mereu cea a platformei. */
  fromName?: string | null;
  replyTo?: string | null;
  /** Cheia stabilă a trimiterii: fără adrese sau nume de persoane. */
  key: string;
  label: ServiceEmailLabel;
  attachments?: ServiceEmailAttachment[];
};

export type ServiceEmailFailure = "blocked" | "rate_limited" | "attachment_refused" | "not_configured" | "invalid" | "unavailable" | "failed";
export type ServiceEmailResult =
  | { ok: true; status: "sent" }
  /** Limita pe oră: serviciul a primit e-mailul și îl trimite singur la ora dată. */
  | { ok: true; status: "scheduled"; sendAt: string; message: string }
  | { ok: false; status: ServiceEmailFailure; message: string; retryAfterSeconds?: number };

export const SERVICE_EMAIL_MESSAGES = {
  blocked: "E-mailul nu a fost trimis: destinatarul s-a dezabonat sau adresa lui este blocată (a respins e-mailuri ori le-a marcat ca spam). Folosește alt canal.",
  scheduled: "Limita pe oră a serviciului de e-mail a fost atinsă. E-mailul este în așteptare și pleacă singur în scurt timp; nu îl retrimite.",
  rateLimited: (minutes: number) => `E-mailul nu a plecat: limita pe oră a serviciului de e-mail a fost atinsă. Încearcă din nou peste ${minutes} ${minutes === 1 ? "minut" : "minute"}; nu se trimite de două ori.`,
  attachmentRefused: "Serviciul de e-mail nu a acceptat fișierul atașat.",
  notConfigured: "Serviciul de e-mail al platformei nu este configurat.",
  disabled: "Serviciul de e-mail al platformei este oprit sau domeniul lui nu este verificat. E-mailul nu a fost trimis.",
  invalid: "E-mailul nu a fost trimis: adresa destinatarului sau conținutul nu sunt valide.",
  unavailable: "Serviciul de e-mail nu a răspuns. E-mailul nu este confirmat ca trimis; poți încerca din nou, nu se trimite de două ori.",
  failed: "E-mailul nu a fost trimis. Încearcă din nou.",
} as const;

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const KEY_RE = /^[A-Za-z0-9:._-]{1,200}$/;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Textul simplu ca HTML, cu aceleași cuvinte: paragrafe, rânduri și linkuri https clicabile. */
export function serviceTextToHtml(text: string): string {
  const linked = (s: string) => escapeHtml(s).replace(/https:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g, (url) => `<a href="${url}">${url}</a>`);
  return text.split(/\n{2,}/).map((p) => `<p>${linked(p).replace(/\n/g, "<br>")}</p>`).join("");
}

/** Cheia trimisă serviciului: ca atare când este sigură, altfel amprenta ei (fără adrese sau nume în jurnal). */
export async function serviceEmailKey(key: string): Promise<string> {
  if (KEY_RE.test(key) && !key.includes("@")) return key;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  return `k-${Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export type ServiceEmailPayload = {
  to: string; from: { name: string; address: string }; sender_domain: string; subject: string; html: string; text: string;
  purpose: "transactional"; label: string; idempotency_key: string; reply_to?: string; send_at?: string;
  attachments?: { filename: string; content: Uint8Array; content_type: string }[];
};
export type ServiceEmailDeps = {
  /** Lipsa cheii platformei oprește trimiterea înainte de orice cerere. */
  configured: boolean;
  send: (payload: ServiceEmailPayload) => Promise<{ status?: string | undefined; send_at?: string | undefined } | void>;
  now: () => number;
  /** Jurnal fără adrese, subiecte sau texte. */
  log?: (event: string, fields: Record<string, unknown>) => void;
};

type ApiError = { status: number; code: string | null; retryAfterSeconds: number | null; retryable: boolean };
function apiError(e: unknown): ApiError | null {
  const x = e as { status?: unknown; code?: unknown; retryAfterSeconds?: unknown; retryable?: unknown } | null;
  if (!x || typeof x.status !== "number") return null;
  return {
    status: x.status, code: typeof x.code === "string" ? x.code : null,
    retryAfterSeconds: typeof x.retryAfterSeconds === "number" && x.retryAfterSeconds > 0 ? x.retryAfterSeconds : null,
    retryable: x.retryable === true,
  };
}
const ATTACHMENT_CODES = new Set(["invalid_attachments", "attachments_unavailable", "attachments_not_uploaded", "upload_failed", "managed_sending_required"]);
/** Cât ține serviciul un e-mail peste limită: cel mult două ore. */
export const SERVICE_EMAIL_MAX_WAIT_SECONDS = 2 * 60 * 60;

export async function sendServiceEmailCore(mail: ServiceEmail, deps: ServiceEmailDeps): Promise<ServiceEmailResult> {
  const log = deps.log ?? (() => {});
  if (!deps.configured) return { ok: false, status: "not_configured", message: SERVICE_EMAIL_MESSAGES.notConfigured };
  const to = mail.to.trim().toLowerCase();
  const subject = oneLine(mail.subject);
  const replyTo = mail.replyTo?.trim() || null;
  if (!EMAIL_RE.test(to) || !subject || !mail.text.trim() || !mail.key.trim() || (replyTo && !EMAIL_RE.test(replyTo))) {
    return { ok: false, status: "invalid", message: SERVICE_EMAIL_MESSAGES.invalid };
  }
  const name = oneLine(mail.fromName ?? "").replace(/[<>"]/g, " ").replace(/\s+/g, " ").trim() || SERVICE_EMAIL_DEFAULT_NAME;
  const payload: ServiceEmailPayload = {
    to, from: { name, address: SERVICE_EMAIL_FROM_ADDRESS }, sender_domain: SERVICE_EMAIL_SENDER_DOMAIN,
    subject, html: mail.html?.trim() ? mail.html : serviceTextToHtml(mail.text), text: mail.text,
    purpose: "transactional", label: mail.label, idempotency_key: await serviceEmailKey(mail.key),
    ...(replyTo ? { reply_to: replyTo } : {}),
    ...(mail.attachments?.length ? { attachments: mail.attachments.map((a) => ({ filename: a.filename, content: a.data, content_type: a.contentType })) } : {}),
  };
  const accepted = (r: { status?: string | undefined; send_at?: string | undefined } | void, fallbackAt?: string): ServiceEmailResult =>
    r && r.status === "scheduled" ? { ok: true, status: "scheduled", sendAt: r.send_at ?? fallbackAt ?? new Date(deps.now()).toISOString(), message: SERVICE_EMAIL_MESSAGES.scheduled } : { ok: true, status: "sent" };

  let error: unknown;
  // O singură reîncercare, numai când serviciul spune că fișierul nu a ajuns și că se poate repeta.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return accepted(await deps.send(payload));
    } catch (e) {
      error = e;
      const a = apiError(e);
      if (!(a && a.code === "upload_failed" && a.retryable)) break;
    }
  }
  const a = apiError(error);
  if (!a) {
    log("unavailable", { label: mail.label });
    return { ok: false, status: "unavailable", message: SERVICE_EMAIL_MESSAGES.unavailable };
  }
  log("refused", { label: mail.label, status: a.status, code: a.code });
  if (a.code === "recipient_suppressed") return { ok: false, status: "blocked", message: SERVICE_EMAIL_MESSAGES.blocked };
  if (a.status === 429) {
    // Limita pe oră: același e-mail, cu aceeași cheie, este lăsat serviciului să îl trimită după pauză.
    const wait = Math.min(Math.max(a.retryAfterSeconds ?? 60, 60), SERVICE_EMAIL_MAX_WAIT_SECONDS);
    const sendAt = new Date(deps.now() + (wait + 30) * 1000).toISOString();
    try {
      const r = accepted(await deps.send({ ...payload, send_at: sendAt }), sendAt);
      return r.ok && r.status === "sent" ? { ok: true, status: "scheduled", sendAt, message: SERVICE_EMAIL_MESSAGES.scheduled } : r;
    } catch (e2) {
      const b = apiError(e2);
      log("not_held", { label: mail.label, status: b?.status ?? null, code: b?.code ?? null });
      if (b?.code === "recipient_suppressed") return { ok: false, status: "blocked", message: SERVICE_EMAIL_MESSAGES.blocked };
      const seconds = Math.max(b?.retryAfterSeconds ?? wait, 60);
      return { ok: false, status: "rate_limited", retryAfterSeconds: seconds, message: SERVICE_EMAIL_MESSAGES.rateLimited(Math.ceil(seconds / 60)) };
    }
  }
  if (mail.attachments?.length && ((a.code && ATTACHMENT_CODES.has(a.code)) || a.status === 413)) {
    return { ok: false, status: "attachment_refused", message: SERVICE_EMAIL_MESSAGES.attachmentRefused };
  }
  if (a.code === "emails_disabled" || a.code === "domain_not_verified") return { ok: false, status: "failed", message: SERVICE_EMAIL_MESSAGES.disabled };
  if (a.status === 400 || a.status === 422) return { ok: false, status: "invalid", message: SERVICE_EMAIL_MESSAGES.invalid };
  if (a.status >= 500) return { ok: false, status: "unavailable", message: SERVICE_EMAIL_MESSAGES.unavailable };
  return { ok: false, status: "failed", message: SERVICE_EMAIL_MESSAGES.failed };
}
