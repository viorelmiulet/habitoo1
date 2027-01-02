import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { handoffPagePathFor } from "@/lib/mobile-google-handoff";
import { phoneLinkBase, phonePageUrl } from "@/lib/mobile-links";

export const Route = createFileRoute("/api/public/mobile/links")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileLinks",
        summary: "Adresele paginilor web deschise din aplicație. Fără date private.",
        public: true,
        output: z.object({ forgotPasswordUrl: z.string(), webAppUrl: z.string(), privacyUrl: z.string(), googleSignInUrl: z.string(), studioUrl: z.string() }),
        handler: async ({ request }) => {
          const base = phoneLinkBase(request);
          return { forgotPasswordUrl: phonePageUrl(base, "/forgot-password"), webAppUrl: phonePageUrl(base, "/login"), privacyUrl: phonePageUrl(base, "/politica-de-confidentialitate"), googleSignInUrl: phonePageUrl(base, handoffPagePathFor(request.headers.get("App-Version"))), studioUrl: phonePageUrl(base, "/telefon/atelier") };
        },
      }),
    ),
  },
});
