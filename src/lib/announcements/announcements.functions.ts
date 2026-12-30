/** NL1 — acțiunile SuperAdmin care trimit emailuri: testul propriu și pornirea trimiterii. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ANNOUNCEMENT_CATEGORIES } from "./content";
import { SECTION_LIMITS } from "./sections";
import { assertSuperadmin, sendAnnouncementTestCore } from "./test-send";
import { placeholderErrors } from "./templates";
import { HABI_DRAFT_CAPABILITY, HABI_DRAFT_LIMIT, HABI_DRAFT_MODES, HABI_DRAFT_SCHEMA, HABI_DRAFT_TIMEOUT_MS, HABI_IDEAS_MAX, habiDraftCore } from "./habi-draft";
import { parseAnnouncementSections } from "./sections";

/** NW2 — un newsletter cu texte de completat rămase din model nu se programează și nu se trimite. */
async function assertFilledIn(supabase: { from: (t: "agency_announcements") => { select: (c: string) => { eq: (k: string, v: string) => { maybeSingle: () => PromiseLike<{ data: unknown }> } } } }, id: string) {
  const { data } = await supabase.from("agency_announcements").select("subject, sections").eq("id", id).maybeSingle();
  const row = data as { subject?: string; sections?: unknown } | null;
  const problem = row ? placeholderErrors(row.subject ?? "", parseAnnouncementSections(row.sections))[0] : undefined;
  if (problem) throw new Error(problem);
}

const contentSchema = z.object({
  category: z.enum(ANNOUNCEMENT_CATEGORIES),
  subject: z.string().max(200),
  body: z.string().max(20_000),
  buttonLabel: z.string().max(60).nullable().optional(),
  buttonUrl: z.string().max(2000).nullable().optional(),
  coverPath: z.string().max(200).nullable().optional(),
  coverAlt: z.string().max(200).nullable().optional(),
  sections: z.array(z.unknown()).max(SECTION_LIMITS.sections).nullable().optional(),
  materials: z.array(z.object({ path: z.string().max(200), name: z.string().max(200), mime: z.string().max(120), size: z.number().int().nonnegative() })).max(20).nullable().optional(),
});

export const sendAnnouncementTest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => contentSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { sendAnnouncementMail } = await import("./worker.server");
    // Numele celui care apasă, pentru `{prenume}`; lipsa lui nu oprește testul.
    const { data: profile } = await context.supabase.from("profiles").select("full_name").eq("id", context.userId).maybeSingle();
    return sendAnnouncementTestCore(data, context as never, sendAnnouncementMail, profile?.full_name ?? null);
  });

/** Pornește trimiterea (regulile sunt în baza de date) și trimite imediat primul lot; restul pleacă în fundal. */
export const startAnnouncement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    await assertFilledIn(context.supabase as never, data.id);
    const { data: counts, error } = await context.supabase.rpc("agency_announcement_send", { _id: data.id });
    if (error) throw new Error(error.message || "Trimiterea nu a putut porni.");
    const { runAnnouncements } = await import("./worker.server");
    const run = await runAnnouncements({ budgetMs: 20_000 }).catch(() => null);
    return { counts: counts as { total: number; pending: number; sent: number; failed: number; skipped: number }, firstRun: run };
  });

/** NW2 — programarea trece pe aici, ca regula textelor de completat să fie verificată și pe server. */
export const scheduleAnnouncement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), at: z.string().datetime({ offset: true }) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperadmin(context);
    await assertFilledIn(context.supabase as never, data.id);
    const { error } = await context.supabase.rpc("agency_announcement_schedule", { _id: data.id, _at: data.at });
    if (error) throw new Error(error.message || "Programarea nu a putut fi salvată.");
    return { ok: true };
  });

/** După „Reia cei eșuați”: lotul pleacă imediat, restul în fundal. */
export const kickAnnouncements = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperadmin(context);
    const { runAnnouncements } = await import("./worker.server");
    return runAnnouncements({ budgetMs: 20_000 });
  });

/**
 * NW3 — „Scrie cu Habi”: doar superadminul, cu limită de cereri pe oră. Întoarce o propunere; nu scrie în ciornă,
 * nu trimite și nu programează. Folosește furnizorul de text și jurnalul AI existente, fără agenție și fără credite.
 */
export const draftNewsletterWithHabi = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    mode: z.enum(HABI_DRAFT_MODES), ideas: z.string().max(HABI_IDEAS_MAX),
    template: z.enum(["version", "portal", "tip", "important"]).nullable(), subject: z.string().max(200),
    sections: z.array(z.unknown()).max(SECTION_LIMITS.sections),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveAiProvider } = await import("@/lib/ai/providers/registry.server");
    const { withAiProviderFallback } = await import("@/lib/ai/providers/fallback.server");
    const { AiProviderError } = await import("@/lib/ai/providers/types");
    return habiDraftCore(data, {
      isSuperadmin: async () => { const { data: ok, error } = await context.supabase.rpc("is_superadmin"); return !error && ok === true; },
      recentRequests: async () => {
        const since = new Date(Date.now() - HABI_DRAFT_LIMIT.windowSeconds * 1000).toISOString();
        const { count, error } = await supabaseAdmin.from("ai_usage_events").select("id", { count: "exact", head: true })
          .eq("capability", HABI_DRAFT_CAPABILITY).eq("user_id", context.userId).gte("created_at", since);
        // Dacă numărătoarea nu merge, cererea nu pleacă: limita nu se ocolește printr-o eroare.
        return error ? HABI_DRAFT_LIMIT.requests : count ?? 0;
      },
      generate: async ({ system, user }) => {
        const provider = resolveAiProvider("standard");
        if (!provider) return null;
        const r = await withAiProviderFallback(provider, (p) => p.generate({
          system, messages: [{ role: "user", content: user }], tools: [], maxOutputTokens: 4000, timeoutMs: HABI_DRAFT_TIMEOUT_MS, thinkingLevel: "low", responseSchema: HABI_DRAFT_SCHEMA,
        }));
        return { text: r.result.text, provider: r.provider.id, model: r.provider.model, inputTokens: r.result.inputTokens, outputTokens: r.result.outputTokens, fallbackUsed: r.fallbackUsed };
      },
      isTimeout: (e) => e instanceof AiProviderError && e.status === 504,
      log: async (row) => {
        const { error } = await supabaseAdmin.from("ai_usage_events").insert({
          organization_id: null, user_id: context.userId, provider: row.provider, model: row.model, capability: HABI_DRAFT_CAPABILITY,
          input_tokens: row.inputTokens, output_tokens: row.outputTokens, latency_ms: row.latencyMs, success: row.success, tool_calls: 0,
          tokens_unknown: row.inputTokens === null && row.outputTokens === null, fallback_used: row.fallbackUsed, extra_info: row.extra as never,
        });
        if (error) console.error("[newsletter] habi usage insert failed", error.message);
      },
    });
  });
