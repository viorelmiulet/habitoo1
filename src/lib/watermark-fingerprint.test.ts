import { describe, expect, it, vi } from "vitest";
import { watermarkFingerprint } from "@/lib/watermark";
import { feedImageUrl, mapImage, type PropertyImageRow } from "@/lib/site-feed/mapper";
import { imo24ImageUrls } from "@/lib/portals/imo24/publish";
import { parseMediaId } from "@/lib/site-feed/media-redirect.server";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BASE = "https://crm.habitoo.ro";
const org = {
  logo_path: "org-a/logo.png",
  watermark_enabled: true,
  watermark_position: "center",
  watermark_scale_percent: 35,
  watermark_opacity_percent: 20,
  watermark_margin_percent: 4,
};

describe("watermarkFingerprint", () => {
  it("este scurtă, stabilă și se schimbă la fiecare câmp", () => {
    const fp = watermarkFingerprint(org)!;
    expect(fp).toMatch(/^[0-9a-f]{12}$/);
    expect(watermarkFingerprint({ ...org })).toBe(fp);
    const variants = [
      { ...org, watermark_position: "bottom-right" },
      { ...org, watermark_scale_percent: 30 },
      { ...org, watermark_opacity_percent: 60 },
      { ...org, watermark_margin_percent: 8 },
      { ...org, logo_path: "org-a/logo-nou.png" },
    ].map((o) => watermarkFingerprint(o));
    expect(new Set([fp, ...variants]).size).toBe(6);
  });

  it("lipsește când watermark-ul e oprit sau logo-ul nu poate fi aplicat", () => {
    expect(watermarkFingerprint({ ...org, watermark_enabled: false })).toBeNull();
    expect(watermarkFingerprint({ ...org, logo_path: null })).toBeNull();
    expect(watermarkFingerprint({ ...org, logo_path: "org-a/logo.svg" })).toBeNull();
    expect(watermarkFingerprint(null)).toBeNull();
  });
});

describe("adresa pozei în feed", () => {
  it("fără watermark rămâne exact ca înainte", () => {
    expect(feedImageUrl(BASE, ID)).toBe(`${BASE}/api/public/sites/v1/media/${ID}`);
    expect(feedImageUrl(BASE, ID, null)).toBe(`${BASE}/api/public/sites/v1/media/${ID}`);
    expect(mapImage({ id: ID } as PropertyImageRow, BASE, watermarkFingerprint({ ...org, watermark_enabled: false })).src)
      .toBe(`${BASE}/api/public/sites/v1/media/${ID}`);
  });

  it("conține amprenta doar când watermark-ul e activ, înaintea extensiei", () => {
    const fp = watermarkFingerprint(org)!;
    expect(mapImage({ id: ID } as PropertyImageRow, BASE, fp).src).toBe(`${BASE}/api/public/sites/v1/media/${ID}_${fp}`);
    const row = [{ id: ID, include_in_publish: true, is_confidential: false, storage_path: "o/a.jpg" }] as never;
    expect(imo24ImageUrls(row, { baseUrl: BASE, watermark: true, fingerprint: fp }).urls).toEqual([`${BASE}/api/public/sites/v1/media/${ID}_${fp}.jpg`]);
    expect(imo24ImageUrls(row, { baseUrl: BASE, watermark: false, fingerprint: null }).urls).toEqual([`${BASE}/api/public/sites/v1/media/${ID}.jpg`]);
  });

  it("două agenții cu setări diferite primesc adrese diferite; cea fără watermark, adresa veche", () => {
    const a = watermarkFingerprint(org);
    const b = watermarkFingerprint({ ...org, logo_path: "org-b/logo.png", watermark_position: "bottom-left" });
    const c = watermarkFingerprint({ ...org, logo_path: "org-c/logo.png", watermark_enabled: false });
    expect(a).not.toBe(b);
    expect(feedImageUrl(BASE, ID, a)).not.toBe(feedImageUrl(BASE, ID, b));
    expect(feedImageUrl(BASE, ID, c)).toBe(feedImageUrl(BASE, ID));
  });
});

describe("ruta media cu amprentă", () => {
  it("recunoaște ID-ul cu amprentă veche, nouă sau fără, cu sau fără extensie", () => {
    for (const raw of [ID, `${ID}.jpg`, `${ID}_abc123abc123`, `${ID}_abc123abc123.jpg`, `${ID}_0000000000000000.webp`]) {
      expect(parseMediaId(raw)).toBe(ID);
    }
    expect(parseMediaId(`${ID}_xyz`)).toBeNull();
    expect(parseMediaId(`${ID}/../x`)).toBeNull();
  });

  it("servește aceeași variantă curentă indiferent de amprenta din adresă", async () => {
    const seen: unknown[] = [];
    vi.doMock("@/lib/site-feed/property-media.server", () => ({
      propertyMediaTarget: async (id: unknown) => { seen.push(id); return "https://storage.example/watermarked/current/a.jpg"; },
    }));
    vi.doMock("@/lib/site-feed/development-media.server", () => ({ developmentMediaTarget: async () => null }));
    const { Route } = await import("@/routes/api/public/sites/v1/media.$id");
    const get = (Route.options.server as any).handlers.GET as (a: { params: { id: string }; request: Request }) => Promise<Response>;
    for (const seg of [`${ID}.jpg`, `${ID}_aaaaaaaaaaaa.jpg`, `${ID}_bbbbbbbbbbbb`]) {
      const res = await get({ params: { id: seg }, request: new Request(`${BASE}/api/public/sites/v1/media/${seg}`) });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://storage.example/watermarked/current/a.jpg");
    }
    expect(seen).toEqual([ID, ID, ID]);
    const bad = await get({ params: { id: `${ID}_nu` }, request: new Request(`${BASE}/x`) });
    expect(bad.status).toBe(404);
  });
});
