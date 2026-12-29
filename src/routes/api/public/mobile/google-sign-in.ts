import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/google-sign-in")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "redeemMobileGoogleSignIn",
        summary:
          "Intrarea cu Google prin pagina Habitoo: telefonul care a pornit cererea ridică o singură dată sesiunea, cu secretul lui și cu codul din link sau cu cel scurt. Fără cont încă, deci fără token; cel mult 5 încercări greșite pe cerere.",
        public: true,
        input: z.object({ secret: z.string().min(1).max(128), code: z.string().min(1).max(128) }),
        output: z.object({
          accessToken: z.string().nullable(),
          refreshToken: z.string().nullable(),
          message: z.string().nullable(),
          canRetry: z.boolean(),
        }),
        handler: async ({ input }) => {
          const { redeemHandoffForPhone } = await import("@/lib/mobile-google-handoff.server");
          return redeemHandoffForPhone(input);
        },
      }),
    ),
  },
});
