import { createFileRoute } from "@tanstack/react-router";

import { TeamActiveAsk, TeamActiveDone, TeamMemberAsk, TeamMemberDetail } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/mobile/team/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileTeamMember",
        summary: "Fișa unui agent din agenția celui care cere: date, numerele portofoliului și acțiunea permisă; doar pentru administrator.",
        input: TeamMemberAsk,
        output: TeamMemberDetail,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTeamMember(supabase, userId, input);
        },
      }),
      apiPost({
        name: "setMobileTeamMemberActive",
        summary: "Dezactivează sau reactivează un agent, cu aceleași verificări ca pe site (propriul cont, limita planului).",
        input: TeamActiveAsk,
        output: TeamActiveDone,
        handler: async ({ input, supabase, userId }) => {
          const m = await import("@/lib/mobile-admin.server");
          return m.mobileTeamSetActive(supabase, userId, input);
        },
      }),
    ),
  },
});
