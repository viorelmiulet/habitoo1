import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { Agent } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { currentOrg } from "@/lib/mobile-api.server";

export const Route = createFileRoute("/api/public/mobile/agents")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileAgents",
        summary: "Colegii activi din agenție, pentru alegerea responsabilului unei activități.",
        output: z.object({ agents: z.array(Agent) }),
        handler: async ({ supabase }) => {
          const org = await currentOrg(supabase);
          if (!org) return { agents: [] };
          const { data, error } = await supabase
            .from("profiles")
            .select("id,full_name,email")
            .eq("organization_id", org)
            .eq("is_active", true)
            .order("full_name", { ascending: true })
            .order("id", { ascending: true })
            .limit(500);
          if (error) throw error;
          return { agents: (data ?? []).map((row) => ({ id: row.id, name: row.full_name?.trim() || row.email || "Agent" })) };
        },
      }),
    ),
  },
});
