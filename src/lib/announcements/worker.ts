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

import type { WorkerHold } from "./gmail-send";

export type AnnouncementSendResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; error: string; code?: number; /** NW6 — sigur neplecat, deci reluabil. */ certain?: boolean; /** NW6 — oprește lotul. */ hold?: WorkerHold };

export type AnnouncementWorkerDeps = {
  claim: () => Promise<ClaimedRecipient | null>;
  send: (m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; sendKey: string }) => Promise<AnnouncementSendResult>;
  result: (recipientId: string, r: { ok: boolean; error?: string; providerId?: string | null; retryable?: boolean }) => Promise<void>;
  /** NW6 — oprește newsletterul destinatarului: până la „Reia cei eșuați” sau, la limită, până a doua zi. */
  hold: (recipientId: string, reason: WorkerHold) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type AnnouncementRun = { sent: number; failed: number; stopped: "idle" | "limit" | "budget" | WorkerHold };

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
      await deps.hold(r.recipient_id, "unavailable");
      return { sent, failed, stopped: "unavailable" };
    }
    if (outcome.ok) { await deps.result(r.recipient_id, { ok: true, providerId: outcome.providerMessageId }); sent++; }
    else {
      const hold = outcome.hold;
      // NW6 — limita Gmail sau contul care nu răspunde: e-mailul sigur nu a plecat, destinatarul așteaptă, lotul se oprește.
      if (hold === "quota" || hold === "unavailable") { await deps.hold(r.recipient_id, hold); return { sent, failed, stopped: hold }; }
      // Reluabil doar când e sigur că emailul nu a plecat: serviciul a răspuns cu refuz sau nu e configurat.
      const retryable = outcome.certain ?? (typeof outcome.code === "number" || /configurat/.test(outcome.error));
      await deps.result(r.recipient_id, { ok: false, error: outcome.error, retryable });
      failed++;
      // NW6 — refuzul contului (401, 403, configurare lipsă) îi privește pe toți: ceilalți rămân neatinși.
      if (hold) { await deps.hold(r.recipient_id, hold); return { sent, failed, stopped: hold }; }
      // NW6 — rezultat necunoscut de la Gmail: acest destinatar nu se reia, iar lotul așteaptă o oră, ca ceilalți să nu pățească la fel.
      if (outcome.certain === false) { await deps.hold(r.recipient_id, "unavailable"); return { sent, failed, stopped: "unavailable" }; }
    }
  }
  return { sent, failed, stopped: "limit" };
}
