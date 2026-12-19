import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyDetail } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { floorLabel } from "@/lib/mobile-api";
import { PROPERTY_COLUMNS, type PropertyRow, signPhotoPaths, toPropertySummary } from "@/lib/mobile-api.server";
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
            .select(`${PROPERTY_COLUMNS},reference,description,floor,floor_label,building_floors,build_year,owner_contact_id`)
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
    ),
  },
});
