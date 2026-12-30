/**
 * NL1 — lucrătorul de trimitere a comunicărilor, cu dependențe injectate (fără rețea aici).
 * Ia câte un destinatar, atomic, din baza de date; un destinatar luat nu mai poate fi luat din nou,
 * deci o rulare reluată sau două rulări simultane nu trimit același email de două ori.
 */
import { announcementContentFromRow, renderAnnouncementEmail, ANNOUNCEMENT_SENDER_NAME } from "./content";

export const ANNOUNCEMENT_RUN_MAX = 25;
export const ANNOUNCEMENT_SPACING_MS = 1000;
export const ANNOUNCEMENT_BUDGET_MS = 40_000;

export type ClaimedRecipient = {
  recipient_id: string;
  announcement_id: string;
  email: string;
  token: string | null;
  category: string;
  subject: string;
  body: string;
  button_label: string | null;
  button_url: string | null;
  /** NL2 — coperta și materialele comunicării; ajung în email doar ca imagine, respectiv linkuri. */
  cover_path?: string | null;
  cover_alt?: string | null;
  materials?: unknown;
  /** NW1 — secțiunile newsletterului și numele destinatarului, pentru `{prenume}`. */
  sections?: unknown;
  full_name?: string | null;
  /** NW4 — codul privat al destinatarului, pentru linkul butonului și dezabonarea numărată la newsletter. */
  click_code?: string | null;
};

export type AnnouncementSendResult = { ok: true; providerMessageId: string | null } | { ok: false; error: string; code?: number };

export type AnnouncementWorkerDeps = {
  claim: () => Promise<ClaimedRecipient | null>;
  send: (m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; sendKey: string }) => Promise<AnnouncementSendResult>;
  result: (recipientId: string, r: { ok: boolean; error?: string; providerId?: string | null; retryable?: boolean }) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type AnnouncementRun = { sent: number; failed: number; stopped: "idle" | "limit" | "budget" };

export async function runAnnouncementWorker(
  deps: AnnouncementWorkerDeps,
  opts: { max?: number; spacingMs?: number; budgetMs?: number } = {},
): Promise<AnnouncementRun> {
  const max = opts.max ?? ANNOUNCEMENT_RUN_MAX;
  const spacing = opts.spacingMs ?? ANNOUNCEMENT_SPACING_MS;
  const deadline = deps.now() + (opts.budgetMs ?? ANNOUNCEMENT_BUDGET_MS);
  let sent = 0, failed = 0;
  for (let i = 0; i < max; i++) {
    if (i > 0) await deps.sleep(spacing);
    if (deps.now() >= deadline) return { sent, failed, stopped: "budget" };
    const r = await deps.claim();
    if (!r) return { sent, failed, stopped: "idle" };
    let outcome: AnnouncementSendResult;
    try {
      const mail = renderAnnouncementEmail(announcementContentFromRow(r), { token: r.token, firstName: r.full_name ?? null, clickCode: r.click_code ?? null });
      outcome = await deps.send({ fromName: ANNOUNCEMENT_SENDER_NAME, to: r.email, subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers, sendKey: `announcement-${r.recipient_id}` });
    } catch {
      // Rezultat necunoscut: nu se reia automat, ca să nu plece un al doilea email.
      await deps.result(r.recipient_id, { ok: false, error: "Trimitere întreruptă; rezultat necunoscut, nu se retrimite automat.", retryable: false });
      failed++;
      continue;
    }
    if (outcome.ok) { await deps.result(r.recipient_id, { ok: true, providerId: outcome.providerMessageId }); sent++; }
    else {
      // Reluabil doar când e sigur că emailul nu a plecat: furnizorul a răspuns cu refuz sau serviciul nu e configurat.
      const retryable = typeof outcome.code === "number" || /configurat/.test(outcome.error);
      await deps.result(r.recipient_id, { ok: false, error: outcome.error, retryable });
      failed++;
    }
  }
  return { sent, failed, stopped: "limit" };
}
