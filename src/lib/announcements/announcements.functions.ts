/** NL1 — acțiunile SuperAdmin care trimit emailuri: testul propriu și pornirea trimiterii. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ANNOUNCEMENT_CATEGORIES } from "./content";
import { SECTION_LIMITS } from "./sections";
import { assertSuperadmin, sendAnnouncementTestCore } from "./test-send";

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
    const { data: counts, error } = await context.supabase.rpc("agency_announcement_send", { _id: data.id });
    if (error) throw new Error(error.message || "Trimiterea nu a putut porni.");
    const { runAnnouncements } = await import("./worker.server");
    const run = await runAnnouncements({ budgetMs: 20_000 }).catch(() => null);
    return { counts: counts as { total: number; pending: number; sent: number; failed: number; skipped: number }, firstRun: run };
  });

/** După „Reia cei eșuați”: lotul pleacă imediat, restul în fundal. */
export const kickAnnouncements = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperadmin(context);
    const { runAnnouncements } = await import("./worker.server");
    return runAnnouncements({ budgetMs: 20_000 });
  });
