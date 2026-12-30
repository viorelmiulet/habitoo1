import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TOUR_ID, TOUR_PROGRESS_IDS } from "./tour";

/**
 * TR1 — progresul turului cu Habi stă lângă cel al ghidurilor (aceleași tabele și funcții din baza de date,
 * rândurile proprii ale utilizatorului). Se citește cu `getGuideProgress`; aici sunt doar cele două scrieri.
 */

/** Pornirea automată, o singură dată pe utilizator; `false` când turul a mai pornit sau ghidurile automate sunt oprite. */
export const claimHabiTour = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_onboarding_guide", { p_guide_id: TOUR_ID });
    if (error) throw new Error("Pornirea turului nu a putut fi înregistrată.");
    return data === true;
  });

/** O parte văzută până la capăt, turul amânat sau rândul de pe Acasă închis. */
export const markHabiTour = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.enum(TOUR_PROGRESS_IDS), completed: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("finish_onboarding_guide", { p_guide_id: data.id, p_completed: data.completed });
    if (error) throw new Error("Progresul turului nu a putut fi salvat.");
    return { ok: true };
  });
