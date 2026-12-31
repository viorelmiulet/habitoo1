import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyDetail, PropertyFields } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { floorLabel } from "@/lib/mobile-api";
import { propertyColumns, propertySaveProblem } from "@/lib/mobile-property";
import { assertMobileOrgActive, audit, PROPERTY_COLUMNS, type PropertyRow, signPhotoPaths, toPropertySummary } from "@/lib/mobile-api.server";
import { commissionChangeAudit } from "@/lib/property-commission";
import { portalDisplayName, type PortalId } from "@/lib/portals/registry";

const MAX_PHOTOS = 30;

export const Route = createFileRoute("/api/public/mobile/properties/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobileProperty",
        summary: "Fișa unei proprietăți: poze, proprietar și portalurile pe care e publicată.",
        input: z.object({ id: z.uuid() }),
        output: PropertyDetail,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("properties")
            .select(`${PROPERTY_COLUMNS},reference,floor,floor_label,building_floors,build_year,owner_contact_id`)
            .eq("id", input.id)
            .is("deleted_at", null)
            .maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Proprietatea nu a fost găsită.");
          const [{ data: images }, { data: owner }, { data: publications }] = await Promise.all([
            supabase
              .from("property_images")
              .select("storage_path,url,is_primary,position")
              .eq("property_id", input.id)
              .eq("is_floor_plan", false)
              .order("is_primary", { ascending: false })
              .order("position", { ascending: true })
              .limit(MAX_PHOTOS),
            data.owner_contact_id
              ? supabase.from("contacts").select("first_name,last_name,phone").eq("id", data.owner_contact_id).maybeSingle()
              : Promise.resolve({ data: null }),
            supabase.from("portal_publications").select("portal_key").eq("property_id", input.id).eq("enabled", true).eq("status", "synced"),
          ]);
          const paths = (images ?? []).map((image) => image.storage_path || image.url).filter((path): path is string => Boolean(path));
          const signed = await signPhotoPaths(supabase, paths);
          const photoUrls = paths.map((path) => signed.get(path)).filter((url): url is string => Boolean(url));
          const ownerName = owner ? `${owner.first_name} ${owner.last_name}`.trim() : "";
          const portals = [...new Set((publications ?? []).map((row) => portalDisplayName(row.portal_key as PortalId) || row.portal_key))].sort((a, b) =>
            a.localeCompare(b, "ro"),
          );
          return {
            ...toPropertySummary(data as unknown as PropertyRow, photoUrls[0] ?? null),
            reference: data.reference,
            floor: floorLabel(data.floor_label, data.floor, data.building_floors),
            year: data.build_year,
            description: data.description?.trim() ?? "",
            photoUrls,
            owner: owner ? { name: ownerName || "Proprietar", phone: owner.phone?.trim() || null } : null,
            portals,
          };
        },
      }),
      apiPatch({
        name: "updateMobileProperty",
        summary: "Salvează formularul unei proprietăți; agentul responsabil și statusul nu se schimbă de aici.",
        input: PropertyFields.extend({ id: z.uuid() }),
        output: z.object({ id: z.uuid() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { id, ...fields } = input;
          const { data: before, error: readError } = await supabase
            .from("properties")
            .select("id,organization_id,commission,street_arrangement,internal_notes")
            .eq("id", id)
            .is("deleted_at", null)
            .maybeSingle();
          if (readError) throw readError;
          if (!before) throw apiError(404, "Proprietatea nu a fost găsită.");
          const problem = propertySaveProblem(fields, before.street_arrangement);
          if (problem) throw apiError(400, problem);
          const patch: Record<string, unknown> = propertyColumns(fields, before.street_arrangement);
          // IP5: un cont demonstrativ nu vede nota internă cu linkul anunțului de origine; salvarea lui nu o șterge.
          const { reviewDemoHidesNote } = await import("@/lib/review-demo");
          if (before.internal_notes && reviewDemoHidesNote(await (await import("@/lib/review-demo.server")).isReviewDemoOrg(before.organization_id), before.internal_notes)) {
            delete patch["internal_notes"];
          }
          const { withDeadlockRetry } = await import("@/lib/db-deadlock");
          // SV1: la o blocare scurtă scrierea se reîncearcă singură o dată; apoi telefonul primește mesajul fix.
          const { writePropertyWithRetry, PROPERTY_NOT_SAVED_MESSAGE } = await import("@/lib/property-save");
          const { data: saved, error } = await writePropertyWithRetry(() => withDeadlockRetry(() =>
            supabase.from("properties").update({ ...patch, updated_by: userId } as never).eq("id", id).select("id"),
          )).catch((e: unknown) => {
            if (e instanceof Error && e.message === PROPERTY_NOT_SAVED_MESSAGE) throw apiError(503, PROPERTY_NOT_SAVED_MESSAGE);
            throw e;
          });
          if (error) throw error;
          // RLS: fără rând întors, agentul nu are voie să modifice anunțul.
          if (!saved || saved.length === 0) throw apiError(403, "Nu poți modifica această proprietate.");
          const commission = commissionChangeAudit(before.commission, patch["commission"] as string | null);
          if (commission) await audit(supabase, { organizationId: before.organization_id, actorId: userId, entity: "property", entityId: id, ...commission });
          return { id };
        },
      }),
    ),
  },
});
