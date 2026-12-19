import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { DescriptionLength, DescriptionProposal, DescriptionTone, PropertyTexts } from "@/lib/api-schemas/mobile";
import { apiError, apiGet, apiHandlers, apiPatch, apiPost } from "@/lib/api-route";
import { descriptionSelection, descriptionValuesFromRow, MOBILE_DESCRIPTION_PHOTOS, textSaveProblem } from "@/lib/mobile-ai";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import { MEDIA_BUCKET_NAME } from "@/lib/mobile-api";

const MAX_PHOTO_BYTES = 1_000_000;

export const Route = createFileRoute("/api/public/mobile/properties/$id/texts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMobilePropertyTexts",
        summary: "Titlul și descrierea salvate ale unei proprietăți.",
        input: z.object({ id: z.uuid() }),
        output: PropertyTexts,
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase.from("properties").select("id,title,description").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Proprietatea nu a fost găsită.");
          return { id: data.id, title: data.title ?? "", description: data.description ?? "" };
        },
      }),
      apiPost({
        name: "proposeMobilePropertyDescription",
        summary: "Propune un titlu și o descriere din datele salvate ale anunțului, cu aceleași verificări ca pe site; nu salvează nimic.",
        input: z.object({ id: z.uuid(), tone: DescriptionTone, length: DescriptionLength, withPrice: z.boolean(), withAddress: z.boolean(), withPhotos: z.boolean() }),
        output: DescriptionProposal,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const { data: row, error } = await supabase.from("properties").select("*").eq("id", input.id).is("deleted_at", null).maybeSingle();
          if (error) throw error;
          if (!row) throw apiError(404, "Proprietatea nu a fost găsită.");
          const images: { mimeType: "image/jpeg" | "image/png" | "image/webp"; base64: string }[] = [];
          if (input.withPhotos) {
            const { data: photos } = await supabase
              .from("property_images")
              .select("storage_path")
              .eq("property_id", input.id)
              .eq("is_confidential", false)
              .eq("is_floor_plan", false)
              .not("storage_path", "is", null)
              .order("position", { ascending: true })
              .limit(MOBILE_DESCRIPTION_PHOTOS);
            // Pe rând, ca memoria serverului să țină o singură poză nemicșorată o dată; o poză care lipsește e sărită.
            for (const photo of photos ?? []) {
              if (!photo.storage_path) continue;
              try {
                const signed = await supabase.storage.from(MEDIA_BUCKET_NAME).createSignedUrl(photo.storage_path, 60, { transform: { width: 1024, height: 1024, resize: "contain", quality: 75 } });
                if (!signed.data?.signedUrl) continue;
                const response = await fetch(signed.data.signedUrl, { signal: AbortSignal.timeout(8000) });
                const type = (response.headers.get("content-type") ?? "").split(";")[0];
                if (!response.ok || (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp")) continue;
                const bytes = await response.arrayBuffer();
                if (bytes.byteLength > MAX_PHOTO_BYTES) continue;
                images.push({ mimeType: type, base64: Buffer.from(bytes).toString("base64") });
              } catch {
                continue;
              }
            }
          }
          const { fields, selected } = descriptionSelection(descriptionValuesFromRow(row as Record<string, unknown>), input);
          const { generateDescriptionForUser } = await import("@/lib/ai/description/generate.server");
          const result = await generateDescriptionForUser(supabase, userId, { fields, selected, images, tone: input.tone, length: input.length });
          if (!result.ok) throw apiError(400, result.message);
          return { title: result.content.title, description: result.content.description, valid: result.valid, warnings: result.warnings, photosUsed: images.length };
        },
      }),
      apiPatch({
        name: "saveMobilePropertyTexts",
        summary: "Salvează titlul și descrierea aprobate de agent; restul anunțului rămâne neschimbat.",
        input: z.object({ id: z.uuid(), title: z.string().trim().max(200), description: z.string().trim().max(10_000) }),
        output: PropertyTexts,
        handler: async ({ input, supabase, userId }) => {
          await assertMobileOrgActive(userId);
          const problem = textSaveProblem(input.title);
          if (problem) throw apiError(400, problem);
          const { data, error } = await supabase
            .from("properties")
            .update({ title: input.title, description: input.description || null, updated_by: userId })
            .eq("id", input.id)
            .is("deleted_at", null)
            .select("id,title,description")
            .maybeSingle();
          if (error) throw error;
          // Fără rând întors: proprietatea nu există sau agentul nu o poate modifica.
          if (!data) throw apiError(403, "Nu poți modifica această proprietate.");
          return { id: data.id, title: data.title ?? "", description: data.description ?? "" };
        },
      }),
    ),
  },
});
