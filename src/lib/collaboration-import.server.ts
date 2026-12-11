import { COLLABORATION_IMPORT_BUCKET, runCollaborationImportImages, type CollaborationImportImage } from "./collaboration-import";

/** Lucrătorul de producție: client privilegiat pentru coada de poze și pentru fișierele agenției care a importat. */
export async function runCollaborationImportImageJobs(): Promise<{ collaborationPhotos: number; collaborationPhotoFailures: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (n: string, p?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const call = async (n: string, p?: Record<string, unknown>) => { const r = await rpc(n, p); if (r.error) throw new Error(r.error.message); return r.data; };
  const storage = supabaseAdmin.storage.from(COLLABORATION_IMPORT_BUCKET);
  const r = await runCollaborationImportImages({
    claim: async (limit) => ((await call("collaboration_import_images_claim", { _limit: limit, _lease_seconds: 120 })) ?? []) as CollaborationImportImage[],
    copyFile: async (from, to) => {
      const { error } = await storage.copy(from, to);
      return !error || /exist/i.test(error.message); // rulare reluată: fișierul era deja copiat
    },
    done: async (imageId) => { await call("collaboration_import_image_done", { _image_id: imageId }); },
    fail: async (imageId, error) => { await call("collaboration_import_image_fail", { _image_id: imageId, _error: error }); },
  });
  return { collaborationPhotos: r.copied, collaborationPhotoFailures: r.failed };
}
