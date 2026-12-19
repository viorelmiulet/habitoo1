import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { LeadSummary, MatchPair } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import type { Database } from "@/integrations/supabase/types";
import { scoreMatch } from "@/lib/matching";
import { rankMatches } from "@/lib/mobile-api";
import {
  audit,
  contactMinis,
  contactName,
  coverPhotos,
  currentOrg,
  LEAD_COLUMNS,
  type LeadRow,
  PROPERTY_COLUMNS,
  type PropertyRow,
  REQUEST_COLUMNS,
  type RequestRow,
  toLeadSummary,
  toPropertySummary,
  toRequestSummary,
} from "@/lib/mobile-api.server";

// Aceleași seturi ca pe pagina Matching din CRM: cereri active și proprietăți disponibile, cel mult 200 din fiecare.
const POOL = 200;
const REQUEST_STATUSES = ["new", "active", "working"];
const PROPERTY_STATUSES = ["active", "reserved", "negotiation"] as const;
const MATCH_REQUEST_COLUMNS = `${REQUEST_COLUMNS},assigned_to` as const;
const MATCH_PROPERTY_COLUMNS = `${PROPERTY_COLUMNS},features,property_type,assigned_to` as const;

type MatchRequestRow = Omit<RequestRow, "areas" | "cities" | "features"> & { areas: string[]; cities: string[]; features: string[]; assigned_to: string | null };
type MatchPropertyRow = PropertyRow & { features: string[]; property_type: Database["public"]["Tables"]["properties"]["Row"]["property_type"]; assigned_to: string | null };

export const Route = createFileRoute("/api/public/mobile/matches")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobileMatches",
        summary: "Perechile cerere–proprietate potrivite, cu același scor ca pe pagina Matching din CRM.",
        input: z.object({
          minScore: z.number().int().min(0).max(100).optional(),
          requestId: z.uuid().optional(),
          propertyId: z.uuid().optional(),
          mine: z.boolean().optional(),
        }),
        output: z.object({ matches: z.array(MatchPair) }),
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) return { matches: [] };
          let requestQuery = supabase.from("requests").select(MATCH_REQUEST_COLUMNS).eq("organization_id", org).in("status", REQUEST_STATUSES);
          if (input.requestId) requestQuery = requestQuery.eq("id", input.requestId);
          let propertyQuery = supabase.from("properties").select(MATCH_PROPERTY_COLUMNS).eq("organization_id", org).in("status", PROPERTY_STATUSES).is("deleted_at", null);
          if (input.propertyId) propertyQuery = propertyQuery.eq("id", input.propertyId);
          const [requestsResult, propertiesResult, leadsResult] = await Promise.all([
            requestQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(POOL),
            propertyQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(POOL),
            supabase.from("leads").select("property_id,request_id").eq("organization_id", org).is("deleted_at", null).not("property_id", "is", null).not("request_id", "is", null),
          ]);
          if (requestsResult.error) throw requestsResult.error;
          if (propertiesResult.error) throw propertiesResult.error;
          const savedPairs = new Set((leadsResult.data ?? []).map((lead) => `${lead.property_id}:${lead.request_id}`));
          const ranked = rankMatches(requestsResult.data as unknown as MatchRequestRow[], propertiesResult.data as unknown as MatchPropertyRow[], {
            minScore: input.minScore,
            mineUserId: input.mine ? userId : null,
            savedPairs,
          });
          const [contacts, covers] = await Promise.all([
            contactMinis(supabase, ranked.map((row) => row.request.contact_id)),
            coverPhotos(supabase, [...new Set(ranked.map((row) => row.property.id))]),
          ]);
          return {
            matches: ranked.map((row) => ({
              score: row.match.score,
              label: row.label,
              reasons: row.match.reasons,
              misses: row.match.misses,
              saved: row.saved,
              request: toRequestSummary(row.request, row.request.contact_id ? (contacts.get(row.request.contact_id) ?? null) : null),
              property: toPropertySummary(row.property, covers.get(row.property.id) ?? null),
            })),
          };
        },
      }),
      apiPost({
        name: "createMobileMatchLead",
        summary: "Salvează o potrivire ca lead, legat de cerere și de proprietate, ca butonul „Salvează lead” din Matching.",
        input: z.object({ requestId: z.uuid(), propertyId: z.uuid() }),
        output: LeadSummary,
        handler: async ({ input, supabase, userId }) => {
          const org = await currentOrg(supabase);
          if (!org) throw apiError(403, "Agenția nu este configurată.");
          const [{ data: request }, { data: property }] = await Promise.all([
            supabase.from("requests").select(MATCH_REQUEST_COLUMNS).eq("id", input.requestId).eq("organization_id", org).maybeSingle(),
            supabase.from("properties").select(MATCH_PROPERTY_COLUMNS).eq("id", input.propertyId).eq("organization_id", org).is("deleted_at", null).maybeSingle(),
          ]);
          if (!request) throw apiError(404, "Cererea nu a fost găsită.");
          if (!property) throw apiError(404, "Proprietatea nu a fost găsită.");
          const requestRow = request as unknown as MatchRequestRow;
          const propertyRow = property as unknown as MatchPropertyRow;
          const { data: existing } = await supabase
            .from("leads")
            .select(LEAD_COLUMNS)
            .eq("organization_id", org)
            .eq("request_id", input.requestId)
            .eq("property_id", input.propertyId)
            .is("deleted_at", null)
            .limit(1);
          const already = existing?.[0];
          if (already) return toLeadSummary(already as LeadRow);
          const { data: contact } = requestRow.contact_id
            ? await supabase.from("contacts").select("first_name,last_name,company").eq("id", requestRow.contact_id).maybeSingle()
            : { data: null };
          const payload = {
            organization_id: org,
            contact_id: requestRow.contact_id,
            property_id: input.propertyId,
            request_id: input.requestId,
            name: contact ? contactName(contact) : requestRow.title,
            created_by: userId,
            assigned_to: requestRow.assigned_to ?? userId,
            stage: "new" as const,
          };
          const { data, error } = await supabase.from("leads").insert(payload).select(LEAD_COLUMNS).single();
          if (error) throw error;
          await audit(supabase, { organizationId: org, actorId: userId, action: "lead.create", entity: "lead", entityId: data.id, newValues: payload });
          // Ca în CRM: o potrivire foarte bună lasă și o notificare, cel mult una pe zi cu același titlu.
          const score = scoreMatch(requestRow, propertyRow).score;
          if (score >= 85) {
            const title = `Match ${score}%: ${propertyRow.title}`;
            const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
            const { data: seen } = await supabase.from("notifications").select("id").eq("user_id", userId).eq("type", "match").eq("title", title).gte("created_at", since).limit(1);
            if (!seen || seen.length === 0) {
              await supabase.from("notifications").insert({
                organization_id: org,
                user_id: userId,
                type: "match",
                title,
                body: `Cererea „${requestRow.title}” se potrivește cu proprietatea „${propertyRow.title}”.`,
                link: `/app/properties/${input.propertyId}`,
              } as never);
            }
          }
          return toLeadSummary(data as LeadRow);
        },
      }),
    ),
  },
});
