import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { MatchAlert, MatchAlertStatus } from "@/lib/api-schemas/mobile";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { contactName } from "@/lib/mobile-api.server";

const MAX_ALERTS = 100;

type AlertRow = {
  id: string;
  request_id: string;
  property_id: string;
  score: number;
  reasons: unknown;
  misses: unknown;
  trigger: string;
  status: string;
  created_at: string;
  property: { title: string; city: string | null } | null;
  request: { title: string } | null;
  contact: { first_name: string; last_name: string } | null;
};

const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
const known = (status: string): "new" | "sent" | "ignored" => (status === "sent" || status === "ignored" ? status : "new");

export const Route = createFileRoute("/api/public/mobile/match-alerts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileMatchAlerts",
        summary: "Potrivirile noi ale agentului (sau ale agenției, pentru administrator), cele mai recente întâi.",
        input: z.object({ status: MatchAlertStatus.optional(), requestId: z.uuid().optional() }),
        output: z.object({ alerts: z.array(MatchAlert) }),
        handler: async ({ input, supabase }) => {
          // Vizibilitatea (agentul alertei sau administratorul agenției) vine din RLS-ul apelantului.
          let query = supabase
            .from("active_match_alerts")
            .select("id,request_id,property_id,score,reasons,misses,trigger,status,created_at,property:properties(title,city),request:requests(title),contact:contacts(first_name,last_name)")
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(MAX_ALERTS);
          if (input.status) query = query.eq("status", input.status);
          if (input.requestId) query = query.eq("request_id", input.requestId);
          const { data, error } = await query;
          if (error) throw error;
          return {
            alerts: ((data ?? []) as unknown as AlertRow[]).map((row) => ({
              id: row.id,
              score: row.score,
              reasons: texts(row.reasons),
              misses: texts(row.misses),
              priceDrop: row.trigger === "price_drop",
              status: known(row.status),
              createdAt: new Date(row.created_at).toISOString(),
              clientName: row.contact ? contactName(row.contact) : row.request?.title?.trim() || "Client",
              requestId: row.request_id,
              property: { id: row.property_id, title: row.property?.title ?? "Proprietate", city: row.property?.city ?? null },
            })),
          };
        },
      }),
    ),
  },
});
