import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyPhoto } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { MEDIA_BUCKET_NAME } from "@/lib/mobile-api";
import { photoPathBelongs } from "@/lib/mobile-property";
import { assertMobileOrgActive, propertyPhotos } from "@/lib/mobile-api.server";
import { MAX_PROPERTY_PHOTO_BYTES } from "@/lib/property-photo-files";

export const Route = createFileRoute("/api/public/mobile/properties/$id/photos")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMobilePropertyPhotos",
        summary: "Galeria unei proprietăți, în ordinea de pe site, cu coperta prima.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ photos: z.array(PropertyPhoto) }),
        handler: async ({ input, supabase }) => ({ photos: await propertyPhotos(supabase, input.id) }),
      }),
      apiPost({
        name: "startMobilePropertyPhoto",
        summary: "Pregătește încărcarea unei poze: întoarce adresa la care telefonul trimite fișierul JPEG.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ path: z.string(), uploadUrl: z.string() }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { data: property, error } = await supabase.from("properties").select("id,organization_id").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!property) throw apiError(404, "Proprietatea nu a fost găsită.");
          // Aceeași cale ca la încărcarea de pe site: agenție / proprietate / fișier.
          const path = `${property.organization_id}/${property.id}/${Date.now()}-mobil-${crypto.randomUUID().slice(0, 8)}.jpg`;
          const { data, error: signError } = await supabase.storage.from(MEDIA_BUCKET_NAME).createSignedUploadUrl(path);
          if (signError || !data) throw apiError(403, "Nu poți adăuga poze la această proprietate.");
          return { path, uploadUrl: data.signedUrl };
        },
      }),
      apiPut({
        name: "addMobilePropertyPhoto",
        summary: "Adaugă în galerie poza deja încărcată; prima poză devine copertă.",
        input: z.object({
          id: z.uuid(),
          path: z.string().min(1).max(400),
          width: z.number().int().min(1).max(20_000),
          height: z.number().int().min(1).max(20_000),
        }),
        output: z.object({ photos: z.array(PropertyPhoto) }),
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { data: property, error } = await supabase.from("properties").select("id,organization_id").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!property) throw apiError(404, "Proprietatea nu a fost găsită.");
          if (!photoPathBelongs(input.path, property.organization_id, property.id)) throw apiError(400, "Fotografia nu aparține acestei proprietăți.");
          const slash = input.path.lastIndexOf("/");
          const { data: files } = await supabase.storage.from(MEDIA_BUCKET_NAME).list(input.path.slice(0, slash), { search: input.path.slice(slash + 1), limit: 5 });
          const file = (files ?? []).find((item) => item.name === input.path.slice(slash + 1));
          if (!file) throw apiError(400, "Fotografia nu a ajuns pe server. Încearcă din nou.");
          const size = Number((file.metadata as { size?: number } | null)?.size ?? 0);
          const type = String((file.metadata as { mimetype?: string } | null)?.mimetype ?? "");
          if (size > MAX_PROPERTY_PHOTO_BYTES || !type.startsWith("image/")) {
            await supabase.storage.from(MEDIA_BUCKET_NAME).remove([input.path]);
            throw apiError(400, size > MAX_PROPERTY_PHOTO_BYTES ? "Imaginea depășește 15 MB." : "Doar fișierele imagine pot fi încărcate.");
          }
          const { data: existing } = await supabase.from("property_images").select("position,storage_path").eq("property_id", input.id);
          if ((existing ?? []).some((image) => image.storage_path === input.path)) return { photos: await propertyPhotos(supabase, input.id) };
          const position = (existing ?? []).reduce((max, image) => Math.max(max, (image.position ?? 0) + 1), 0);
          const { error: insertError } = await supabase.from("property_images").insert({
            organization_id: property.organization_id,
            property_id: property.id,
            url: input.path,
            storage_path: input.path,
            position,
            width: input.width,
            height: input.height,
            is_primary: (existing ?? []).length === 0,
            created_by: userId,
          } as never);
          if (insertError) throw insertError;
          return { photos: await propertyPhotos(supabase, input.id) };
        },
      }),
    ),
  },
});
