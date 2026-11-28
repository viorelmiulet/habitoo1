import { createHash } from "node:crypto";
import { publishableImageTarget } from "@/lib/site-feed/property-media.server";
import { isPropertyFeedEligible } from "@/lib/site-feed/mapper";
import { createMediaCache } from "@/lib/site-feed/media-cache";
import { watermarkFromOrg, isWatermarkActive, watermarkedPath } from "@/lib/watermark";
import { HOMEZZ_MEDIA_VERSION, verifyHomezzMediaPath } from "./homezz-signature.server";
import { toHomezzJpeg, HOMEZZ_MEDIA_MAX_BYTES } from "./homezz-jpeg";

type Db = Parameters<typeof publishableImageTarget>[0];
type Snapshot = { image: Parameters<typeof publishableImageTarget>[1] & { property_id: string; organization_id: string }; property: Parameters<typeof publishableImageTarget>[2]; org: Parameters<typeof publishableImageTarget>[3] };
type Deps = { secret?: string; db?: Db; load?: (id: string) => Promise<Snapshot | null>; target?: typeof publishableImageTarget; fetch?: typeof fetch };
const cache = createMediaCache<Uint8Array>(60_000, Date.now, 12);
const missing = () => new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
async function readImage(response: Response): Promise<Uint8Array | null> {
  if (response.status !== 200 || !(response.headers.get("content-type") ?? "").startsWith("image/")) { await response.body?.cancel(); return null; }
  if (Number(response.headers.get("content-length")) > HOMEZZ_MEDIA_MAX_BYTES) { await response.body?.cancel(); return null; }
  const reader = response.body?.getReader(); if (!reader) return null;
  const parts: Uint8Array[] = []; let length = 0;
  for (;;) {
    const part = await reader.read(); if (part.done) break;
    length += part.value.length;
    if (length > HOMEZZ_MEDIA_MAX_BYTES) { await reader.cancel(); return null; }
    parts.push(part.value);
  }
  const bytes = new Uint8Array(length); let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}
export async function serveHomezzMedia(path: string, deps: Deps = {}): Promise<Response> {
  const secret = deps.secret ?? process.env["PORTAL_MEDIA_SIGNING_SECRET"];
  if (!secret) return missing();
  const id = verifyHomezzMediaPath(path, secret); if (!id) return missing();
  try {
    const db = deps.db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const snapshot = deps.load ? await deps.load(id) : await (async (): Promise<Snapshot | null> => {
      const { data: image, error } = await db.from("property_images").select("url,storage_path,property_id,organization_id,include_in_publish,is_confidential").eq("id", id).maybeSingle();
      if (error || !image || image.include_in_publish !== true || image.is_confidential === true) return null;
      const [{ data: property }, { data: org }] = await Promise.all([
        db.from("properties").select("publish_status,deleted_at,status").eq("id", image.property_id).eq("organization_id", image.organization_id).maybeSingle(),
        db.from("organizations").select("logo_path,watermark_enabled,watermark_position,watermark_scale_percent,watermark_opacity_percent,watermark_margin_percent").eq("id", image.organization_id).maybeSingle(),
      ]);
      return property ? { image, property, org } : null;
    })();
    if (!snapshot || snapshot.image.include_in_publish !== true || snapshot.image.is_confidential === true || !isPropertyFeedEligible(snapshot.property)) return missing();
    const { image, property, org } = snapshot;
    const fingerprint = createHash("sha256").update(JSON.stringify([HOMEZZ_MEDIA_VERSION, image.storage_path, image.url, watermarkFromOrg(org)])).digest("hex").slice(0, 24);
    const key = `${id}-${fingerprint}`;
    const bytes = await cache(key, async () => {
      const target = await (deps.target ?? publishableImageTarget)(db, image, property, org, null, { ttlSeconds: 600 });
      if (!target) return null;
      let url = target;
      if (image.storage_path) {
        const cfg = watermarkFromOrg(org);
        const path = isWatermarkActive(cfg) ? watermarkedPath(image.storage_path, cfg) : image.storage_path;
        if (isWatermarkActive(cfg) && !decodeURIComponent(new URL(target).pathname).includes(path)) return null;
        const { data, error } = await db.storage.from("property-media").createSignedUrl(path, 600, { transform: { width: 1024, height: 768, resize: "contain", quality: 82, format: "origin" } });
        if (!error && data?.signedUrl) url = data.signedUrl;
      } else {
        // External sources use the existing public-DNS guard; redirects never pass.
        const { validateWebhookUrl } = await import("@/lib/partner-api/webhook-security.server");
        await validateWebhookUrl(url, deps.fetch ?? fetch);
        if (isWatermarkActive(watermarkFromOrg(org))) return null;
      }
      const response = await (deps.fetch ?? fetch)(url, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { Accept: "image/jpeg,image/png" } });
      const source = await readImage(response);
      let converted = source ? toHomezzJpeg(source) : null;
      // A failed transform falls back to the already-watermarked original, never to an unwatermarked image.
      if (!converted && url !== target) {
        const original = await readImage(await (deps.fetch ?? fetch)(target, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { Accept: "image/jpeg,image/png" } }));
        converted = original ? toHomezzJpeg(original) : null;
      }
      return converted;
    });
    if (!bytes) return new Response("Image unavailable", { status: 503, headers: { "cache-control": "no-store", "retry-after": "60" } });
    const body = new ArrayBuffer(bytes.byteLength); new Uint8Array(body).set(bytes);
    return new Response(body, { status: 200, headers: { "content-type": "image/jpeg", "content-length": String(bytes.byteLength), "cache-control": "public, max-age=60, s-maxage=60", "x-content-type-options": "nosniff" } });
  } catch {
    console.error("[homezz_media] image unavailable");
    return new Response("Image unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
}