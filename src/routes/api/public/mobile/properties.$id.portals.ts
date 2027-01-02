import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PortalOutcome, PropertyPortals, PublishingExtraOutcome } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { phoneLinkBase } from "@/lib/mobile-links";
import { scheduleForm, SCHEDULE_TEXT, storiaRenewView } from "@/lib/mobile-portal-hub";
import { mobilePortalRefusal, mobilePortalRows, mobilePortalRules } from "@/lib/mobile-portals";
import { loadMobileExtrasState, loadMobilePortalContext, mobileExtraSavers } from "@/lib/mobile-portals.server";
import { applyMobileExtras, mobileExtraRows } from "@/lib/mobile-publishing-extras";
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
          const { portals, organizationId, superadmin, agentOnly } = await publishingScope({ supabase, userId }, input.id);
          const [matrix, context, completeness] = await Promise.all([
            portals.loadPropertiesPortalMatrix({ organizationId, superadmin, supabase, propertyIds: [input.id] }),
            loadMobilePortalContext({ organizationId, propertyId: input.id, userId }),
            import("@/lib/property-completeness.server").then((module) => module.loadPropertyCompleteness(supabase as never, input.id)),
          ]);
          // Logo-urile sunt fișierele site-ului, de la adresa comună a linkurilor trimise către telefon.
          const origin = phoneLinkBase(request);
          const blocked = matrix.contactBlocks?.[input.id] ?? null;
          const extras = await loadMobileExtrasState({ supabase, userId, organizationId, agentOnly, propertyId: input.id }, matrix.canManage);
          const cells = matrix.properties[input.id] ?? [];
          // MB3: prelungirea automată Storia, numai cu Storia activată; o citire eșuată lasă cardul fără ea.
          const storiaRenew = matrix.canManage && cells.some((cell) => cell.portalId === "storia" && cell.availability === "available" && cell.configured)
            ? await import("@/lib/portals/storia/auto-renew-property.server").then((module) => module.readPropertyStoriaAutoRenew({ organizationId, propertyId: input.id })).then(storiaRenewView).catch(() => null)
            : null;
          const form = scheduleForm(Date.now());
          return {
            scheduling: { button: SCHEDULE_TEXT.button, save: SCHEDULE_TEXT.save, change: SCHEDULE_TEXT.change, publishNow: SCHEDULE_TEXT.publishNow, cancel: SCHEDULE_TEXT.cancel, ...form },
            storiaRenew,
            extras: mobileExtraRows(extras, origin),
            portals: mobilePortalRows(matrix.properties[input.id] ?? [], mobilePortalRules({ ...context, contactBlock: blocked, canManage: matrix.canManage }), origin),
            blocked,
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
          /** Bifele celor trei carduri dinaintea portalurilor; o aplicație mai veche nu le trimite și atunci rămân neatinse. */
          extras: z.array(z.object({ id: z.string().min(1).max(40), enabled: z.boolean() })).max(10).optional(),
        }),
        output: z.object({ results: z.array(PortalOutcome), extras: z.array(PublishingExtraOutcome) }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { portals, organizationId, superadmin, agentOnly } = await publishingScope({ supabase, userId }, input.id);
          const [matrix, context] = await Promise.all([
            portals.loadPropertiesPortalMatrix({ organizationId, superadmin, supabase, propertyIds: [input.id] }),
            loadMobilePortalContext({ organizationId, propertyId: input.id, userId }),
          ]);
          const cells = matrix.properties[input.id] ?? [];
          // Regulile bifei de pe site, verificate din nou pe server: o bifă nepermisă nu ajunge în coadă.
          const refused = mobilePortalRefusal(
            cells.filter((cell) => cell.availability === "available"),
            input.selections,
            mobilePortalRules({ ...context, contactBlock: matrix.contactBlocks?.[input.id] ?? null, canManage: matrix.canManage }),
          );
          if (refused) throw apiError(400, refused);
          const selections = portalSelections(cells, input.selections, context.scheduled);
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
          // Cele trei carduri se salvează după verificările portalurilor și înaintea cozii; eșecul unuia nu oprește restul.
          const caller = { supabase, userId, organizationId, agentOnly, propertyId: input.id };
          const extras = input.extras?.length
            ? await applyMobileExtras(mobileExtraRows(await loadMobileExtrasState(caller, matrix.canManage), ""), input.extras, mobileExtraSavers(caller))
            : [];
          if (selections.length === 0) return { results: [], extras };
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
          return { results: out.results.map((row) => ({ portalId: row.portalId, name: row.portalName, queued: row.queued, message: row.message })), extras };
        },
      }),
    ),
  },
});
