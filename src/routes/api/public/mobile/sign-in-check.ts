import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { signInDecision } from "@/lib/mobile-sign-in";

export const Route = createFileRoute("/api/public/mobile/sign-in-check")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "checkMobileSignIn",
        summary: "După autentificarea cu Google: contul are o agenție activă în Habitoo? Nu creează și nu schimbă nimic.",
        output: z.object({ allowed: z.boolean(), message: z.string().nullable() }),
        handler: async ({ supabase, userId }) => {
          const { data: profile, error } = await supabase
            .from("profiles")
            .select("organization_id,is_active")
            .eq("id", userId)
            .maybeSingle();
          if (error) throw error;
          const [{ data: superadmin }, { data: org }] = await Promise.all([
            supabase.rpc("is_superadmin"),
            profile?.organization_id
              ? supabase.from("organizations").select("status,archived_at,suspended_reason").eq("id", profile.organization_id).maybeSingle()
              : Promise.resolve({ data: null }),
          ]);
          return signInDecision({ profile, superadmin: superadmin === true, org });
        },
      }),
    ),
  },
});
