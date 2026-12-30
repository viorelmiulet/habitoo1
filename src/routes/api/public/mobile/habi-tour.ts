import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";

import { MobileHabiTour, MobileHabiTourMark } from "@/lib/api-schemas/mobile-habi-tour";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import type { Database } from "@/integrations/supabase/types";
import { MOBILE_TOUR_ID, mobileTourState, mobileTourWrite } from "@/lib/mobile-habi-tour";

/** Rândurile proprii ale celui conectat (clientul lui, sub RLS), ca la turul de pe site. */
async function readTour(supabase: SupabaseClient<Database>, userId: string) {
  const [settings, progress] = await Promise.all([
    supabase.from("onboarding_guide_settings").select("auto_start").eq("user_id", userId).maybeSingle(),
    supabase.from("onboarding_guide_progress").select("guide_id,status").eq("user_id", userId).like("guide_id", `${MOBILE_TOUR_ID}%`),
  ]);
  if (settings.error || progress.error) throw apiError(503, "Progresul turului nu a putut fi citit.");
  return mobileTourState(settings.data?.auto_start ?? true, progress.data ?? []);
}

export const Route = createFileRoute("/api/public/mobile/habi-tour")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileHabiTour",
        summary: "Turul cu Habi din aplicația de telefon: dacă pornește singur și ce părți au fost văzute.",
        output: MobileHabiTour,
        handler: async ({ supabase, userId }) => readTour(supabase, userId),
      }),
      apiPost({
        name: "markMobileHabiTour",
        summary: "Ține minte că turul de pe telefon a pornit, a fost amânat sau că o parte a fost văzută până la capăt.",
        input: MobileHabiTourMark,
        output: MobileHabiTour,
        handler: async ({ input, supabase, userId }) => {
          const write = mobileTourWrite(input);
          if (!write) throw apiError(400, "Alege o parte a turului.");
          // Aceleași funcții din baza de date ca turul de pe site; scriu numai rândul celui conectat.
          const { error } =
            "claim" in write
              ? await supabase.rpc("claim_onboarding_guide", { p_guide_id: MOBILE_TOUR_ID })
              : await supabase.rpc("finish_onboarding_guide", { p_guide_id: write.id, p_completed: write.completed });
          if (error) throw apiError(503, "Progresul turului nu a putut fi salvat.");
          return readTour(supabase, userId);
        },
      }),
    ),
  },
});
