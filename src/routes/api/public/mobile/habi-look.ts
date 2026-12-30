import { createFileRoute } from "@tanstack/react-router";

import { MobileHabi, MobileHabiSave } from "@/lib/api-schemas/mobile-habi-look";
import { apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { saveHabiChoice } from "@/lib/habi/habi-look.server";
import { mobileHabi, mobileHabiSave } from "@/lib/mobile-habi-look";

export const Route = createFileRoute("/api/public/mobile/habi-look")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "saveMobileHabiLook",
        summary: "Salvează cum arată Habi pentru utilizatorul conectat: o alegere din listă, standard sau „mai târziu”; opțional, și numele lui.",
        input: MobileHabiSave,
        output: MobileHabi,
        handler: async ({ input, supabase, userId }) => {
          const result = mobileHabiSave(input);
          if (!result.ok) throw apiError(400, result.error);
          // Rândul scris este al celui conectat (clientul lui, sub RLS); aceeași funcție ca pe site.
          return mobileHabi(await saveHabiChoice(supabase, userId, result.save));
        },
      }),
    ),
  },
});
