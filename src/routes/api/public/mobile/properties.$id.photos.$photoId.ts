import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { PropertyPhoto } from "@/lib/api-schemas/mobile";
import { apiDelete, apiError, apiHandlers, apiPost } from "@/lib/api-route";
import { MEDIA_BUCKET_NAME } from "@/lib/mobile-api";
import { coverFirst } from "@/lib/mobile-property";
import { assertMobileOrgActive, propertyPhotos } from "@/lib/mobile-api.server";

type Db = Parameters<typeof propertyPhotos>[0];

/** Renumerotează galeria; baza de date marchează prima fotografie ca principală. */
async function reorder(supabase: Db, ids: string[]): Promise<void> {
  const results = await Promise.all(ids.map((id, position) => supabase.from("property_images").update({ position } as never).eq("id", id)));
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
}

async function galleryIds(supabase: Db, propertyId: string): Promise<{ id: string; storage_path: string | null }[]> {
  const { data, error } = await supabase
    .from("property_images")
    .select("id,storage_path,position")
    .eq("property_id", propertyId)
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

const input = z.object({ id: z.uuid(), photoId: z.uuid() });
const output = z.object({ photos: z.array(PropertyPhoto) });

export const Route = createFileRoute("/api/public/mobile/properties/$id/photos/$photoId")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setMobilePropertyCover",
        summary: "Face dintr-o poză coperta anunțului: o mută prima în galerie.",
        input,
        output,
        handler: async ({ input: wanted, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const gallery = await galleryIds(supabase, wanted.id);
          if (!gallery.some((image) => image.id === wanted.photoId)) throw apiError(404, "Fotografia nu a fost găsită.");
          await reorder(supabase, coverFirst(gallery.map((image) => image.id), wanted.photoId));
          return { photos: await propertyPhotos(supabase, wanted.id) };
        },
      }),
      apiDelete({
        name: "removeMobilePropertyPhoto",
        summary: "Șterge o poză din galerie și renumerotează restul.",
        input,
        output,
        handler: async ({ input: wanted, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const gallery = await galleryIds(supabase, wanted.id);
          const image = gallery.find((item) => item.id === wanted.photoId);
          if (!image) throw apiError(404, "Fotografia nu a fost găsită.");
          const { data: removed, error } = await supabase.from("property_images").delete().eq("id", image.id).select("id");
          if (error) throw error;
          if (!removed || removed.length === 0) throw apiError(403, "Nu poți șterge această fotografie.");
          if (image.storage_path) await supabase.storage.from(MEDIA_BUCKET_NAME).remove([image.storage_path]);
          await reorder(supabase, gallery.filter((item) => item.id !== image.id).map((item) => item.id));
          return { photos: await propertyPhotos(supabase, wanted.id) };
        },
      }),
    ),
  },
});
