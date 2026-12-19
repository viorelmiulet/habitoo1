import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/links")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileLinks",
        summary: "Adresele paginilor web deschise din aplicație. Fără date private.",
        public: true,
        output: z.object({ forgotPasswordUrl: z.string(), webAppUrl: z.string(), privacyUrl: z.string() }),
        handler: async ({ request }) => {
          const base = (process.env["LOVABLE_SITE_URL"] || new URL(request.url).origin).replace(/\/+$/, "");
          return { forgotPasswordUrl: `${base}/forgot-password`, webAppUrl: `${base}/login`, privacyUrl: `${base}/politica-de-confidentialitate` };
        },
      }),
    ),
  },
});
