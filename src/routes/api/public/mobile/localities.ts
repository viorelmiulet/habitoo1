import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LocalityChoice } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { searchLocalities } from "@/lib/locality-search.server";

export const Route = createFileRoute("/api/public/mobile/localities")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "searchMobileLocalities",
        summary: "Localități din nomenclatorul oficial, pentru adresa unei proprietăți.",
        input: z.object({ q: z.string().trim().min(2).max(60) }),
        output: z.object({ localities: z.array(LocalityChoice) }),
        handler: async ({ input, supabase }) => {
          const hits = await searchLocalities(supabase, input.q);
          return {
            localities: hits.map((hit) => ({
              name: hit.name,
              county: hit.county ?? "",
              sirutaCode: hit.siruta_code,
              uatSirutaCode: hit.uat_siruta_code,
              countySirutaCode: hit.county_siruta_code,
              label: [hit.name, hit.uat_name && hit.uat_name !== hit.name ? hit.uat_name : null, hit.county].filter(Boolean).join(", "),
            })),
          };
        },
      }),
    ),
  },
});
