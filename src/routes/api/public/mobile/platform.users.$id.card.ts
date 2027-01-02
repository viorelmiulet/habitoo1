import { createFileRoute } from "@tanstack/react-router";

import { UserAct, UserActAsk, UserCard, UserCardAsk } from "@/lib/api-schemas/mobile-platform-control";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/users/$id/card")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformUser",
        summary: "Fișa unui utilizator din SuperAdmin: profilul, agenția și rolul, proprietățile asignate, securitatea, starea cererii de acces temporar, colegii care îi pot prelua datele și formularul de editare. Fără parole. Doar superadmin.",
        input: UserCardAsk,
        output: UserCard,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformUser(supabase, userId, phoneLinkBase(request), input);
        },
      }),
      apiPost({
        name: "actMobilePlatformUser",
        summary: "Ascunde sau arată profilul public, cere acces temporar în cont (cu motiv, cu acordul utilizatorului), mută datele asignate către un coleg din aceeași agenție ori salvează datele contului, cu regulile și jurnalul de pe site. Cererea de acces și mutarea cer `confirmed`. Doar superadmin.",
        input: UserActAsk,
        output: UserAct,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-control.server");
          return m.mobilePlatformUserAct(supabase, userId, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
