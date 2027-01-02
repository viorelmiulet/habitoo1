import { COPY_IMAGE_BUCKET, runCopyImageSync, type CopyImageApplyResult, type CopyImagePlan } from "./copy-image-sync";

/** Lucrătorul de producție: client privilegiat pentru funcțiile din baza de date și pentru fișierele copiilor. */
export async function runCopyImageSyncJobs(): Promise<{ imageCopies: number; imageFailures: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Tipul complet al funcțiilor bazei de date este prea adânc pentru `bind`: aceeași chemare, cu tipul îngust de care e nevoie aici.
  const rpc = (n: string, p?: Record<string, unknown>) => (supabaseAdmin as unknown as { rpc: (n: string, p?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(n, p);
  const call = async (n: string, p?: Record<string, unknown>) => { const r = await rpc(n, p); if (r.error) throw new Error(r.error.message); return r.data; };
  const storage = supabaseAdmin.storage.from(COPY_IMAGE_BUCKET);
  const r = await runCopyImageSync({
    claim: async (limit) => ((await call("property_copy_images_claim", { _limit: limit, _lease_seconds: 120 })) ?? []) as { copy_id: string }[],
    plan: async (copyId) => (await call("property_copy_images_plan", { _copy_id: copyId })) as CopyImagePlan,
    copyFile: async (from, to) => {
      const { error } = await storage.copy(from, to);
      return !error || /exist/i.test(error.message); // rulare reluată: fișierul era deja copiat
    },
    apply: async (copyId, version, copied, partial) =>
      (await call("property_copy_images_apply", { _copy_id: copyId, _version: version, _copied: copied, _partial: partial })) as CopyImageApplyResult,
    fail: async (copyId, error) => { await call("property_copy_images_fail", { _copy_id: copyId, _error: error }); },
    enqueuePortalUpdates: async (organizationId, copyId, actorId) => {
      const { enqueueContactUpdates } = await import("@/lib/portals/contact-update.server");
      await enqueueContactUpdates(supabaseAdmin, { organizationId, propertyIds: [copyId], actorId, superadmin: false });
    },
    claimRemovals: async (limit) => ((await call("property_copy_image_removals_claim", { _limit: limit })) ?? []) as string[],
    removeFiles: async (paths) => { const { error } = await storage.remove(paths); if (error) throw error; },
    finishRemovals: async (paths, ok) => { await call("property_copy_image_removals_finish", { _paths: paths, _ok: ok }); },
  });
  return { imageCopies: r.copies, imageFailures: r.failed };
}
