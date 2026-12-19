import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const draftInput = z.object({ alertId: z.string().uuid(), regenerate: z.boolean().optional() });

export type AlertDraftDto = {
  ok: boolean; message?: string; text?: string; isAi?: boolean; notice?: string | null;
  phone?: string | null; email?: string | null; subject?: string; link?: string | null;
};

/** Ciorna se generează la deschiderea alertei (nu în avans). Nu trimite nimic. */
export const getMatchAlertDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => draftInput.parse(d))
  .handler(async ({ data, context }): Promise<AlertDraftDto> => {
    const { readAlertDraft } = await import("./alerts.server");
    return readAlertDraft(context.supabase, context.userId, data);
  });

const statusInput = z.object({ alertId: z.string().uuid(), status: z.enum(["sent", "ignored", "new"]) });

/** „Am trimis” marchează alerta și creează o activitate în istoricul clientului. */
export const setMatchAlertStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => statusInput.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    const { changeAlertStatus } = await import("./alerts.server");
    return changeAlertStatus(context.supabase, context.userId, data);
  });

/** Pragul agenției: citit de toți membrii, salvat doar de adminul agenției (RLS). */
export const saveActiveMatchThreshold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ minScore: z.number().int().min(50).max(100) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message?: string }> => {
    const { data: org } = await context.supabase.rpc("current_org");
    if (!org) return { ok: false, message: "Agenția nu a fost găsită." };
    const { error } = await context.supabase.from("active_match_settings").upsert({ organization_id: org as string, min_score: data.minScore, updated_at: new Date().toISOString(), updated_by: context.userId });
    return error ? { ok: false, message: "Doar administratorul agenției poate schimba pragul." } : { ok: true };
  });
