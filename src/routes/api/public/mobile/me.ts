import { createFileRoute } from "@tanstack/react-router";

import { MobileProfile } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { profileRole } from "@/lib/mobile-platform";

export const Route = createFileRoute("/api/public/mobile/me")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileProfile",
        summary: "Agentul autentificat și agenția lui.",
        output: MobileProfile,
        handler: async ({ supabase, userId }) => {
          const { data: profile, error } = await supabase
            .from("profiles")
            .select("full_name,email,organization_id,is_active")
            .eq("id", userId)
            .maybeSingle();
          if (error) throw error;
          if (!profile) throw apiError(403, "Contul nu are un profil Habitoo.");
          if (!profile.is_active) throw apiError(403, "Contul este dezactivat.");
          const [{ data: organization }, { data: isAdmin }, { data: superadmin }] = await Promise.all([
            profile.organization_id
              ? supabase.from("organizations").select("name").eq("id", profile.organization_id).maybeSingle()
              : Promise.resolve({ data: null }),
            supabase.rpc("is_org_admin"),
            // Rolul vine din baza de date, pentru sesiunea celui care cere; o eroare înseamnă „nu”.
            supabase.rpc("is_superadmin"),
          ]);
          return {
            userId,
            name: profile.full_name?.trim() || profile.email || "Agent",
            email: profile.email,
            agencyName: organization?.name ?? null,
            isAdmin: Boolean(isAdmin),
            ...profileRole(superadmin, profile.organization_id),
          };
        },
      }),
    ),
  },
});
