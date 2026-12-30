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
        summary: "Salvează cum arată Habi pentru utilizatorul conectat: o alegere din listă, standard sau „mai târziu”.",
        input: MobileHabiSave,
        output: MobileHabi,
        handler: async ({ input, supabase, userId }) => {
          const save = mobileHabiSave(input);
          if (!save) throw apiError(400, "Alege un model, o culoare și o față din listă.");
          // Rândul scris este al celui conectat (clientul lui, sub RLS); aceeași funcție ca pe site.
          return mobileHabi(await saveHabiChoice(supabase, userId, save));
        },
      }),
    ),
  },
});
