import { createFileRoute } from "@tanstack/react-router";

import { MobileProfile } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { readHabiChoice } from "@/lib/habi/habi-look.server";
import { mobileHabi } from "@/lib/mobile-habi-look";
import { profileRole } from "@/lib/mobile-platform";
import { readWorkspaceState } from "@/lib/workspace";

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
          const [{ data: organization }, { data: isAdmin }, { data: superadmin }, habi, space] = await Promise.all([
            profile.organization_id
              ? supabase.from("organizations").select("name").eq("id", profile.organization_id).maybeSingle()
              : Promise.resolve({ data: null }),
            supabase.rpc("is_org_admin"),
            // Rolul vine din baza de date, pentru sesiunea celui care cere; o eroare înseamnă „nu”.
            supabase.rpc("is_superadmin"),
            // Alegerea lui Habi, a celui conectat. Dacă nu se poate citi, câmpul lipsește și telefonul păstrează ce știe.
            readHabiChoice(supabase, userId).then(mobileHabi, () => undefined),
            // DU1: spațiul sesiunii. Dacă nu se poate citi, câmpurile lipsesc și contul rămâne în spațiul agenției.
            supabase.rpc("workspace_state").then((result) => (result.error ? undefined : readWorkspaceState(result.data)), () => undefined),
          ]);
          return {
            userId,
            name: profile.full_name?.trim() || profile.email || "Agent",
            email: profile.email,
            agencyName: organization?.name ?? null,
            isAdmin: Boolean(isAdmin),
            ...profileRole(superadmin, profile.organization_id),
            ...(space ? { canSwitchWorkspace: space.dual, workspace: space.workspace } : {}),
            ...(habi ? { habi } : {}),
          };
        },
      }),
    ),
  },
});
