import { publishableImageTarget } from "@/lib/site-feed/property-media.server";
import { parseMediaId } from "@/lib/site-feed/media-redirect.server";
import { watermarkFromOrg } from "@/lib/watermark";
import { WatermarkPendingError, watermarkOmittedWarning } from "@/lib/watermark-prepare";
import type { prepareGalleryForSend } from "@/lib/watermark-prepare.server";

type TargetArgs = Parameters<typeof publishableImageTarget>;
type Deps = { prepare?: typeof prepareGalleryForSend; target?: typeof publishableImageTarget };

/**
 * Resolve only the selected gallery; previews and every other portal retain stable URLs.
 * With an active watermark only finished copies are sent: a missing copy defers the
 * listing (WatermarkPendingError) and the original is never submitted.
 */
export async function directHomedirectImages(
  db: TargetArgs[0], urls: string[], images: (TargetArgs[1] & { id: string })[],
  property: TargetArgs[2], org: TargetArgs[3],
  ids: { organizationId: string; propertyId: string }, deps: Deps = {},
): Promise<{ urls: string[]; warnings: string[] }> {
  const picked = urls.map((url) => {
    const id = parseMediaId(new URL(url).pathname.split("/").at(-1));
    return images.find((i) => i.id === id) ?? null;
  });
  const prepare = deps.prepare ?? (await import("@/lib/watermark-prepare.server")).prepareGalleryForSend;
  const gallery = await prepare(db, {
    ...ids, cfg: watermarkFromOrg(org),
    paths: picked.flatMap((i) => (i?.storage_path ? [i.storage_path] : [])),
  });
  if (gallery.status === "pending") throw new WatermarkPendingError();
  const omitted = new Set(gallery.status === "ready" ? gallery.omitted : []);
  const sendable = picked.filter((i) => !(i?.storage_path && omitted.has(i.storage_path)));
  const target = deps.target ?? publishableImageTarget;
  const resolved = await Promise.all(sendable.map(async (image) => (image ? target(db, image, property, org) : null)));
  // Never silently submit a partial gallery or fall back to the slow redirect.
  if (resolved.some((url) => !url)) throw new Error("Nu s-au putut pregăti fotografiile pentru HomeDirect. Reîncearcă publicarea.");
  return {
    urls: resolved.filter((url): url is string => !!url),
    warnings: omitted.size ? [watermarkOmittedWarning(picked.length - sendable.length)] : [],
  };
}
