import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { DevelopmentDetail, DevelopmentSave } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/developments/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileDevelopment",
        summary: "Fișa ansamblului: poze, date principale, descriere, dreptul de editare și ultimele operații din fundal.",
        input: z.object({ id: z.uuid() }),
        output: DevelopmentDetail,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopment(supabase, userId, input.id);
        },
      }),
      apiPost({
        name: "updateMobileDevelopment",
        summary: "Salvează datele principale ale ansamblului, cu verificările formularului de pe site.",
        input: DevelopmentSave,
        output: DevelopmentDetail,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-developments.server");
          return m.mobileDevelopmentSave(supabase, userId, input.id, input.form);
        },
      }),
    ),
  },
});
