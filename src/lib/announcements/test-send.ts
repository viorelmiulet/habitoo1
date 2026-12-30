/** NL1 — „Trimite-mi un test”, separat de declarațiile de funcții de server ca să poată fi testat direct. */
import { ANNOUNCEMENT_SENDER_NAME, announcementErrors, renderAnnouncementEmail } from "./content";
import type { AnnouncementMaterial } from "./media";
import { announcementSectionErrors, parseAnnouncementSections } from "./sections";

export type SuperadminCtx = { supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: unknown }> } };
export async function assertSuperadmin(context: SuperadminCtx) {
  const { data, error } = await context.supabase.rpc("is_superadmin");
  if (error || data !== true) throw new Error("Acces permis exclusiv Superadminului.");
}

export type AnnouncementTestInput = { category: string; subject: string; body: string; buttonLabel?: string | null | undefined; buttonUrl?: string | null | undefined;
  coverPath?: string | null | undefined; coverAlt?: string | null | undefined; materials?: AnnouncementMaterial[] | null | undefined;
  /** NW1 — secțiunile, verificate aici înainte de trimitere. */
  sections?: unknown[] | null | undefined;
};

/** „Trimite-mi un test”: un singur email, doar către adresa contului SuperAdmin care apasă. */
export async function sendAnnouncementTestCore(
  data: AnnouncementTestInput,
  context: SuperadminCtx & { claims: { email?: unknown } },
  send: (m: { fromName: string; to: string; subject: string; html: string; text: string; headers: Record<string, string> }) => Promise<{ ok: boolean; error?: string }>,
  fullName?: string | null,
): Promise<{ ok: boolean; to?: string; error?: string }> {
  await assertSuperadmin(context);
  const to = typeof context.claims.email === "string" ? context.claims.email.trim().toLowerCase() : "";
  if (!to) return { ok: false, error: "Contul tău nu are adresă de email." };
  const content = { category: data.category, subject: data.subject, body: data.body, buttonLabel: data.buttonLabel ?? null, buttonUrl: data.buttonUrl ?? null,
    coverPath: data.coverPath ?? null, coverAlt: data.coverAlt ?? null, materials: data.materials ?? [] };
  // Secțiunile se verifică în forma primită; în email ajung doar cele valide.
  const errors = [...announcementErrors(content), ...announcementSectionErrors(data.sections)];
  if (errors.length) return { ok: false, error: errors[0] ?? "Comunicarea nu e completă." };
  // Fără cod de dezabonare: testul nu aparține niciunui destinatar.
  const mail = renderAnnouncementEmail({ ...content, sections: parseAnnouncementSections(data.sections) }, { test: true, firstName: fullName ?? null });
  const r = await send({ fromName: ANNOUNCEMENT_SENDER_NAME, to, subject: mail.subject, html: mail.html, text: mail.text, headers: mail.headers });
  return r.ok ? { ok: true, to } : { ok: false, error: r.error ?? "Trimiterea emailului a eșuat." };
}

