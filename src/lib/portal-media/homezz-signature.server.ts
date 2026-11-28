import { createHmac, timingSafeEqual } from "node:crypto";
import { getCrmUrl } from "@/lib/host";
export const HOMEZZ_MEDIA_VERSION = "jpeg-1024x768-contain-v2";
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export function homezzMediaSignature(imageId: string, secret: string): string {
  return createHmac("sha256", secret).update(`${imageId.toLowerCase()}|homezz|${HOMEZZ_MEDIA_VERSION}`).digest("hex");
}
export function homezzPortalImageUrl(imageId: string, secret = process.env["PORTAL_MEDIA_SIGNING_SECRET"]): string {
  if (!secret || !new RegExp(`^${ID}$`, "i").test(imageId)) throw new Error("HomeZZ media signing unavailable");
  const id = imageId.toLowerCase();
  return getCrmUrl(`/api/public/portal-media/homezz/${id}-${homezzMediaSignature(id, secret)}.jpg`);
}
export function verifyHomezzMediaPath(path: string, secret: string): string | null {
  const match = new RegExp(`^(${ID})-([0-9a-f]{64})\\.jpg$`, "i").exec(path);
  const id = match?.[1]?.toLowerCase(), signature = match?.[2]?.toLowerCase();
  if (!id || !signature) return null;
  const expected = homezzMediaSignature(id, secret);
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex")) ? id : null;
}