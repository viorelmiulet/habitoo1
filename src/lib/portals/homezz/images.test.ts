import { describe, expect, it, vi } from "vitest";
import { prepareHomezzImages, HOMEZZ_IMAGE_CHECK_TIMEOUT_MS, homezzImageLogUrl } from "./images.server";
import { homezzPortalImageUrl } from "@/lib/portal-media/homezz-signature.server";
import type { publishableImageTarget } from "@/lib/site-feed/property-media.server";
import { createHomezzAdapter } from "../adapters/homezz.server";
import type { HomezzOffer } from "./publish";
import { redactHomezz } from "./client";
const id = "d4bce36a-9793-4b69-a9d0-8b72f6b5eb12";
const proxy = `https://crm.habitoo.ro/api/public/sites/v1/media/${id}`;
const property = { status: "active", publish_status: "published", deleted_at: null } as const;
const image = { id, storage_path: "photo.jpg", url: null, include_in_publish: true, is_confidential: false };
type Db = Parameters<typeof publishableImageTarget>[0];
const db = {} as Db;
const makeUrl = (imageId: string) => homezzPortalImageUrl(imageId, "test-media-secret");
describe("HomeZZ simple JPEG URLs", () => {
  it("produces .jpg with no query and checks GET 200 JPEG once, without following redirects", async () => {
    const probe = vi.fn(async () => new Response("jpeg", { headers: { "Content-Type": "image/jpeg" } }));
    const result = await prepareHomezzImages(db, [proxy], [image], property, null, { url: makeUrl, fetch: probe });
    const url = result.urls[0]; if (!url) throw new Error("Missing URL");
    expect(url.endsWith(".jpg")).toBe(true);
    expect(url).not.toContain("?");
    expect(url).toContain("/api/public/portal-media/homezz/");
    expect(probe).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ method: "GET", redirect: "manual", signal: expect.any(AbortSignal) }));
    expect(result.warnings).toEqual([]);
    expect(HOMEZZ_IMAGE_CHECK_TIMEOUT_MS).toBe(8000);
  });
  it.each([[400, "image/jpeg"], [302, "image/jpeg"], [404, "image/jpeg"], [200, "application/json"], [200, "image/webp"]])("invalid response %s %s omitted with warning", async (status, mime) => {
    const result = await prepareHomezzImages(db, [proxy], [image], property, null, { url: makeUrl, fetch: async () => new Response("data", { status, headers: { "content-type": mime } }) });
    expect(result).toEqual({ ids: [], urls: [], warnings: ["HomeZZ: 1 poze nu au putut fi pregătite"] });
  });
  it("network failure does not expose capabilities", async () => {
    const result = await prepareHomezzImages(db, [proxy], [image], property, null, { url: makeUrl, fetch: async () => { throw new Error("SECRET"); } });
    expect(result.urls).toEqual([]); expect(JSON.stringify(result)).not.toContain("SECRET");
  });
  it("retains gallery order, limit 18 and privacy", async () => {
    const gallery = Array.from({ length: 20 }, (_, i) => ({ ...image, id: `a0000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
    const confidential = gallery[1]; if (confidential) confidential.is_confidential = true;
    const probe = vi.fn(async () => new Response("jpeg", { headers: { "Content-Type": "image/jpeg" } }));
    const result = await prepareHomezzImages(db, gallery.map(i => proxy.replace(id, i.id)), gallery, property, null, { url: makeUrl, fetch: probe });
    expect(result.ids).toEqual(gallery.slice(0, 18).filter(i => !i.is_confidential).map(i => i.id));
    expect(probe).toHaveBeenCalledTimes(17);
  });
  it("journal replaces the path signature with ***", () => {
    const raw = makeUrl(id);
    expect(homezzImageLogUrl(raw)).toBe(`https://crm.habitoo.ro/api/public/portal-media/homezz/${id}-***.jpg`);
    expect(homezzImageLogUrl(raw)).not.toContain(new URL(raw).pathname.split("-").at(-1)?.replace(".jpg", "") ?? "missing");
    expect(redactHomezz(`Portal echoed ${raw}`, [])).toContain(`${id}-***.jpg`);
  });
  it("v1 galleries resend once, save v2 hash and omit images on the following update", async () => {
    const prepared = await prepareHomezzImages(db, [proxy], [image], property, null, { url: makeUrl, fetch: async () => new Response("jpeg", { headers: { "Content-Type": "image/jpeg" } }) });
    let stored: HomezzOffer[] = [{ transaction: "sale", reference: "16491", internal_id: "16491", id: "4315985", homezz_id: "4315985", url: "https://homezz.ro/ad.html", ljm_url: null, agent_email: "agent@example.org", deleted: false, photos_hash: `direct-1024x768-contain-v1:${id}` }];
    const bodies: URLSearchParams[] = [];
    const adapter = createHomezzAdapter(async (_url, init) => {
      bodies.push(new URLSearchParams(String(init.body)));
      return new Response(JSON.stringify({ meta: { code: 200 }, data: { id: 4315985, url: "https://homezz.ro/ad.html" } }));
    }, { load: async () => ({ mapping: { ok: true, ads: [{ transaction: "sale", params: { title: "Apartament", category: 1, price: 100 } }], warnings: [] }, reference: "HB-1649", assignedTo: "agent", agentEmail: "agent@example.org", stored, images: prepared }), withToken: async (_org, _agent, run) => run("TEST-TOKEN") });
    if (!adapter.updateListing) throw new Error("Missing updateListing");
    const ctx = { organizationId: "org", portalCredential: "TEST-KEY", allowLiveRequests: true } as never;
    const first = await adapter.updateListing(ctx, { propertyId: "p", externalId: "4315985" });
    if (!first.ok) throw new Error("Expected success");
    expect(bodies[0]?.get("images[0]")).toBe(prepared.urls[0]);
    stored = first.data.offers as HomezzOffer[];
    expect(stored[0]?.photos_hash).toBe(`jpeg-1024x768-contain-v2:${id}`);
    await adapter.updateListing(ctx, { propertyId: "p", externalId: "4315985" });
    expect(bodies).toHaveLength(2); expect(bodies[1]?.has("images[0]")).toBe(false);
    expect(JSON.stringify(first.data.portalResponse)).toContain(`${id}-***.jpg`);
  });
});