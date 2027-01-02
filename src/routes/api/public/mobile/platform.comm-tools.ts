import { createFileRoute } from "@tanstack/react-router";

import { CommToolAct, CommToolActAsk, CommToolAsk, CommToolView } from "@/lib/api-schemas/mobile-platform-comm";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/comm-tools")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformCommTool",
        summary:
          "Un ecran al uneltelor de comunicare din SuperAdmin: „Email” (arhiva căsuței platformei, cu mesajele ca text), „Campanii email”, „Newsletter”, „Noutăți” sau „Blog”, cu rândurile, întrebările, formularul sau previzualizarea cerută. Doar superadmin.",
        input: CommToolAsk,
        output: CommToolView,
        handler: async ({ input, supabase, request }) => {
          const m = await import("@/lib/mobile-platform-comm.server");
          return m.mobilePlatformCommTool(supabase, phoneLinkBase(request), input);
        },
      }),
      apiPost({
        name: "actMobilePlatformCommTool",
        summary:
          "O acțiune dintr-un ecran al uneltelor de comunicare, cu regulile paginii de pe site: starea unei conversații din arhivă, mesajul și trimiterea unei campanii, ciorna, programarea și trimiterea unui newsletter, noutăți și articole. Acțiunile cu întrebare cer `confirmed`; o trimitere cere și numărul de destinatari confirmat (`target`) și pornește o singură dată. Doar superadmin.",
        input: CommToolActAsk,
        output: CommToolAct,
        handler: async ({ input, supabase, userId, getUser, request }) => {
          const m = await import("@/lib/mobile-platform-comm.server");
          return m.mobilePlatformCommToolAct(supabase, { userId, email: async () => (await getUser())?.email ?? null }, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
