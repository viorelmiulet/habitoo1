import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PortalOutcome, PropertyPortals } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { mobilePortalRows } from "@/lib/mobile-portals";
import { portalSelections } from "@/lib/mobile-property";
import { assertMobileOrgActive, audit, userMessage } from "@/lib/mobile-api.server";
import { selectedPortalsMissingMessage } from "@/lib/property-publish-flow";

type Caller = { supabase: unknown; userId: string };

/** Aceleași verificări ca fila Publicare de pe site: agenția, rolul și agentul responsabil. */
async function publishingScope(caller: Caller, propertyId: string) {
  const portals = await import("@/lib/portals.functions");
  try {
    const scope = await portals.resolvePublishingOrg({ supabase: caller.supabase, userId: caller.userId } as never);
    await portals.assertPortalPropertyAccess({ organizationId: scope.organizationId, propertyId, agentOnly: scope.agentOnly, userId: caller.userId });
    return { portals, ...scope };
  } catch (problem) {
    throw apiError(403, userMessage(problem, "Nu poți publica această proprietate."));
  }
}

async function scheduledPortals(organizationId: string, propertyId: string): Promise<Set<string>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("portal_publish_schedules")
    .select("portal_key")
    .eq("organization_id", organizationId)
    .eq("property_id", propertyId)
    .eq("status", "scheduled");
  return new Set((data ?? []).map((row) => row.portal_key));
}

export const Route = createFileRoute("/api/public/mobile/properties/$id/portals")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyPortals",
        summary: "Portalurile activate ale agenției, cu starea anunțului pe fiecare și ce lipsește pentru publicare.",
        input: z.object({ id: z.uuid() }),
        output: PropertyPortals,
        handler: async ({ input, supabase, userId, request }) => {
          await assertMobileOrgActive(userId);
          const { portals, organizationId, superadmin } = await publishingScope({ supabase, userId }, input.id);
          const [matrix, scheduled, completeness] = await Promise.all([
            portals.loadPropertiesPortalMatrix({ organizationId, superadmin, supabase, propertyIds: [input.id] }),
            scheduledPortals(organizationId, input.id),
            import("@/lib/property-completeness.server").then((module) => module.loadPropertyCompleteness(supabase as never, input.id)),
          ]);
          // Logo-urile sunt fișierele site-ului: adresa lui publică, altfel gazda care a răspuns.
          const origin = process.env["LOVABLE_SITE_URL"] || new URL(request.url).origin;
          return {
            portals: mobilePortalRows(matrix.properties[input.id] ?? [], scheduled, origin),
            blocked: matrix.contactBlocks?.[input.id] ?? null,
            missing: completeness.message,
          };
        },
      }),
      apiPost({
        name: "publishMobileProperty",
        summary: "Publică anunțul pe site și trimite bifele de portaluri în coada de publicare, ca butonul „Publică” de pe site.",
        input: z.object({
          id: z.uuid(),
          selections: z.array(z.object({ portalId: z.string().min(1).max(40), enabled: z.boolean() })).max(100),
        }),
        output: z.object({ results: z.array(PortalOutcome) }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { portals, organizationId, superadmin } = await publishingScope({ supabase, userId }, input.id);
          const [matrix, scheduled] = await Promise.all([
            portals.loadPropertiesPortalMatrix({ organizationId, superadmin, supabase, propertyIds: [input.id] }),
            scheduledPortals(organizationId, input.id),
          ]);
          const cells = matrix.properties[input.id] ?? [];
          const selections = portalSelections(cells, input.selections, scheduled);
          const enabled = selections.filter((item) => item.enabled).map((item) => item.portalId);
          if (enabled.length > 0) {
            const blocked = matrix.contactBlocks?.[input.id];
            if (blocked) throw apiError(400, blocked);
            // Aceleași cerințe care blochează publicarea pe site, verificate înainte de orice trimitere.
            const missing = selectedPortalsMissingMessage(
              enabled,
              cells.map((cell) => ({ portalId: cell.portalId, portalName: cell.portalName, missing: cell.missingRequirements.map((label) => ({ label })) })),
            );
            if (missing) throw apiError(400, missing);
            try {
              const { publishPropertyCheckedCore } = await import("@/lib/property-completeness.server");
              await publishPropertyCheckedCore(supabase as never, input.id);
            } catch (problem) {
              throw apiError(400, userMessage(problem, "Anunțul nu a putut fi publicat."));
            }
            await audit(supabase, { organizationId, actorId: userId, action: "property_published", entity: "property", entityId: input.id });
          }
          if (selections.length === 0) return { results: [] };
          const { enqueuePublishJobsForOrg } = await import("@/lib/portals/publish-enqueue.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const out = await enqueuePublishJobsForOrg({
            organizationId,
            superadmin,
            actorId: userId,
            data: { propertyId: input.id, selections, syncExisting: true },
            loadAdmin: async () => supabaseAdmin,
            activatedPortalIds: portals.activatedPortalIds,
          });
          return { results: out.results.map((row) => ({ portalId: row.portalId, name: row.portalName, queued: row.queued, message: row.message })) };
        },
      }),
    ),
  },
});
