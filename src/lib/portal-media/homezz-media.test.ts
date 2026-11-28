import { describe, expect, it, vi } from "vitest";
import jpeg from "jpeg-js";
import { encode as pngEncode } from "fast-png";
import { serveHomezzMedia } from "./homezz-media.server";
import { homezzPortalImageUrl, verifyHomezzMediaPath, homezzMediaSignature } from "./homezz-signature.server";
import { toHomezzJpeg } from "./homezz-jpeg";
import type { publishableImageTarget } from "@/lib/site-feed/property-media.server";
type Db = Parameters<typeof publishableImageTarget>[0];
const id = "a1111111-1111-4111-8111-111111111111", secret = "test-key-not-production";
const filename = new URL(homezzPortalImageUrl(id, secret)).pathname.split("/").at(-1) ?? "";
function jpg(width: number, height: number) { return new Uint8Array(jpeg.encode({ width, height, data: new Uint8Array(width * height * 4).fill(255) }, 80).data); }
const snapshot = { image: { url: null, storage_path: "public.jpg", include_in_publish: true, is_confidential: false, property_id: "property", organization_id: "org" }, property: { status: "active", publish_status: "published", deleted_at: null }, org: null } as const;
function deps(bytes = jpg(40, 20)) {
  const sign = vi.fn(async () => ({ data: { signedUrl: "https://storage.example/render.jpg" }, error: null }));
  const load = vi.fn(async () => snapshot);
  const target = vi.fn(async () => "https://storage.example/original.jpg");
  const send = vi.fn(async () => new Response(bytes, { headers: { "content-type": "image/jpeg" } }));
  return { sign, load, target, send, options: { secret, db: { storage: { from: () => ({ createSignedUrl: sign }) } } as unknown as Db, load, target, fetch: send as unknown as typeof fetch } };
}
describe("public HomeZZ JPEG route", () => {
  it("HMAC is portal/version-bound, stable and has no expiry or query", () => {
    expect(verifyHomezzMediaPath(filename, secret)).toBe(id);
    expect(verifyHomezzMediaPath(filename, "different-key")).toBeNull();
    expect(homezzMediaSignature(id, secret)).toBe(homezzMediaSignature(id, secret));
    expect(homezzPortalImageUrl(id, secret)).not.toContain("?");
  });
  it("valid public image returns direct 200 JPEG and exact Content-Length", async () => {
    const d = deps(); const response = await serveHomezzMedia(filename, d.options);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.has("location")).toBe(false);
    const bytes = await response.arrayBuffer();
    expect(response.headers.get("content-length")).toBe(String(bytes.byteLength));
    expect(response.headers.get("cache-control")).toContain("public");
    expect(d.sign).toHaveBeenCalledWith("public.jpg", 600, { transform: { width: 1024, height: 768, resize: "contain", quality: 82, format: "origin" } });
  });
  it("wrong signature gives 404 before any data is read", async () => {
    const d = deps(); const response = await serveHomezzMedia(filename.replace(/-[a-f0-9]{64}/, `-${"0".repeat(64)}`), d.options);
    expect(response.status).toBe(404); expect(d.load).not.toHaveBeenCalled();
  });
  it("a previously cached image now confidential still returns 404", async () => {
    const d = deps();
    await serveHomezzMedia(filename, d.options);
    const response = await serveHomezzMedia(filename, { ...d.options, load: async () => ({ ...snapshot, image: { ...snapshot.image, is_confidential: true } }) });
    expect(response.status).toBe(404);
  });
  it.each(["sold", "archived", "draft"] as const)("property %s is not publicable", async status => {
    const d = deps();
    expect((await serveHomezzMedia(filename, { ...d.options, load: async () => ({ ...snapshot, property: { ...snapshot.property, status } }) })).status).toBe(404);
  });
  it("excluded and deleted photos/properties return 404", async () => {
    const d = deps();
    expect((await serveHomezzMedia(filename, { ...d.options, load: async () => ({ ...snapshot, image: { ...snapshot.image, include_in_publish: false } }) })).status).toBe(404);
    expect((await serveHomezzMedia(filename, { ...d.options, load: async () => ({ ...snapshot, property: { ...snapshot.property, deleted_at: "2026-11-28" } }) })).status).toBe(404);
  });
  it("large image is served as maximum 1024×768 without redirect", async () => {
    const d = deps(jpg(1600, 1200));
    const response = await serveHomezzMedia(filename, { ...d.options, load: async () => ({ ...snapshot, image: { ...snapshot.image, storage_path: "large.jpg" } }) });
    expect(response.status).toBe(200);
    const decoded = jpeg.decode(new Uint8Array(await response.arrayBuffer()));
    expect(decoded.width).toBe(1024); expect(decoded.height).toBe(768);
  });
});
describe("bounded JPEG encoder", () => {
  it("never enlarges a small JPEG", () => {
    const source = jpg(40, 20); const result = toHomezzJpeg(source);
    expect(result).toEqual(source);
  });
  it("PNG converts to real JPEG without enlargement", () => {
    const result = toHomezzJpeg(new Uint8Array(pngEncode({ width: 40, height: 20, data: new Uint8Array(40 * 20 * 4).fill(255), channels: 4 })));
    if (!result) throw new Error("No JPEG");
    const decoded = jpeg.decode(result); expect(decoded.width).toBe(40); expect(decoded.height).toBe(20);
    expect(result[0]).toBe(0xff); expect(result[1]).toBe(0xd8);
  });
  it("rejects non-images and oversized data", () => {
    expect(toHomezzJpeg(new TextEncoder().encode("not an image"))).toBeNull();
    expect(toHomezzJpeg(new Uint8Array(8 * 1024 * 1024 + 1))).toBeNull();
  });
});