import { createFileRoute } from "@tanstack/react-router";

import { Team, TeamInviteAsk, TeamInvited } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/team")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileTeam",
        summary: "Agenții agenției, cu rol, stare, contact și locurile din plan; doar pentru administratorul agenției, ca pe site.",
        output: Team,
        handler: async ({ supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTeam(supabase, userId);
        },
      }),
      apiPost({
        name: "inviteMobileAgent",
        summary: "Invită un agent în agenție, cu verificările de pe site. Aceeași cheie trimisă de două ori nu trimite două invitații.",
        input: TeamInviteAsk,
        output: TeamInvited,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTeamInvite(supabase, userId, input);
        },
      }),
    ),
  },
});
