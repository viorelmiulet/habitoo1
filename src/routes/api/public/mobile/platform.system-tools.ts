import { createFileRoute } from "@tanstack/react-router";

import { SystemToolAct, SystemToolActAsk, SystemToolAsk, SystemToolView } from "@/lib/api-schemas/mobile-platform-system";
import { apiGet, apiPost, apiHandlers } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/platform/system-tools")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePlatformSystemTool",
        summary:
          "Un ecran al uneltelor de sistem din SuperAdmin: „Funcții AI” (modele, furnizor pentru text, credite, funcții pe agenție), „Reclame”, „Muzică video”, „Nomenclator localități”, tarifele din „Calculator rapid” sau cererile de ștergere a contului, cu rândurile, întrebările sau formularul cerut. Doar superadmin.",
        input: SystemToolAsk,
        output: SystemToolView,
        handler: async ({ input, supabase, request }) => {
          const m = await import("@/lib/mobile-platform-system.server");
          return m.mobilePlatformSystemTool(supabase, phoneLinkBase(request), input);
        },
      }),
      apiPost({
        name: "actMobilePlatformSystemTool",
        summary:
          "O acțiune dintr-un ecran al uneltelor de sistem, cu regulile paginii de pe site: modelele și furnizorul AI pentru text (actele de identitate și contractele rămân pe Gemini), creditele, funcțiile AI ale unei agenții, o piesă de muzică, nomenclatorul și sursele lui, tarifele calculatorului, anularea unei cereri de ștergere. Acțiunile cu întrebare cer `confirmed`. Doar superadmin.",
        input: SystemToolActAsk,
        output: SystemToolAct,
        handler: async ({ input, supabase, userId, request }) => {
          const m = await import("@/lib/mobile-platform-system.server");
          return m.mobilePlatformSystemToolAct(supabase, { userId, origin: new URL(request.url).origin }, phoneLinkBase(request), input);
        },
      }),
    ),
  },
});
