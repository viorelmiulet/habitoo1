import { createFileRoute } from "@tanstack/react-router";

import { Qa, QaAct, QaActAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/qa")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformQa",
        summary: "Starea agenției QA din „Date de test”: agenția, numărătorile și conturile demo, fără parole. Doar superadmin.",
        output: Qa,
        handler: async ({ supabase, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformQa(supabase, phoneLinkBase(request));
        },
      }),
      apiPost({
        name: "actMobilePlatformQa",
        summary: "Resetează datele demo ale agenției QA sau o șterge complet, cu jurnalul de pe site. Cere `confirmed`; ștergerea cere și cuvântul de confirmare. Nu întoarce parole. Doar superadmin.",
        input: QaActAsk,
        output: QaAct,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformQaAct(supabase, userId, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
