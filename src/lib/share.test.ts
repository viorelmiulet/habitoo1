import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SHARE_NOT_PUBLIC, canShareFiles, offerOgMeta, offerShareUrl, shareLinks } from "./share";

const ID = "f0611cec-8aa7-4577-92a2-fdd50d347e0c";
const SLUG = "apartament-3-camere-floreasca-bucuresti-hb-1528";
const offer = { id: ID, public_slug: SLUG, publish_status: "published", status: "active", deleted_at: null, archived_at: null };

describe("linkuri de distribuire", () => {
  it("codează corect Facebook, WhatsApp și LinkedIn", () => {
    const link = offerShareUrl(offer);
    expect(link).toBe(`https://www.habitoo.ro/oferta/${SLUG}`);
    if (!link) throw new Error("fără link");
    const l = shareLinks(link, "Apartament 3 camere & terasă – 120.000 €");
    expect(l.facebook).toBe(`https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fwww.habitoo.ro%2Foferta%2F${SLUG}`);
    expect(l.linkedin).toBe(`https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fwww.habitoo.ro%2Foferta%2F${SLUG}`);
    expect(Object.values(l).join(" ")).not.toContain(ID);
    expect(l.whatsapp.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(l.whatsapp.slice("https://wa.me/?text=".length))).toBe(`Apartament 3 camere & terasă – 120.000 €\n\n${link}`);
    expect(l.whatsapp).not.toMatch(/[ &€]/);
  });
  it("ofertă nepublică sau fără slug: niciun link, niciodată cu UUID", () => {
    for (const p of [
      null,
      { ...offer, public_slug: null },
      { ...offer, public_slug: ID },
      { ...offer, publish_status: "draft" },
      { ...offer, status: "sold" },
      { ...offer, archived_at: "2026-12-01T00:00:00Z" },
      { ...offer, deleted_at: "2026-12-01T00:00:00Z" },
      { ...offer, agencyHidden: true },
    ]) expect(offerShareUrl(p)).toBeNull();
    expect(SHARE_NOT_PUBLIC).toBe("Oferta nu este publică");
  });
  it("niciun cod de distribuire nu mai construiește /oferta/<id>", () => {
    for (const file of ["src/lib/share.ts", "src/lib/meta/post-core.ts", "src/lib/meta/post.functions.ts", "src/components/app/PropertyPromotionTab.tsx", "src/components/app/MetaPostDialog.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/\/oferta\/\$\{/);
      expect(src, file).not.toMatch(/offerShareUrl\((?:p\.id|propertyId|props\.propertyId)\)/);
    }
    const tab = readFileSync("src/components/app/PropertyPromotionTab.tsx", "utf8");
    expect(tab.match(/disabled: !offerLink, disabledHint: offerLink \? undefined : SHARE_NOT_PUBLIC/g)).toHaveLength(2);
    expect(tab).toContain("disabled={!offerLink} title={offerLink ? undefined : SHARE_NOT_PUBLIC}");
    expect(readFileSync("src/lib/meta/post-handlers.server.ts", "utf8")).toContain('if (!offerLink) throw new Error("Oferta nu este publică.");');
  });
});

describe("butoanele de telefon", () => {
  const file = [new File(["x"], "a.jpg", { type: "image/jpeg" })];
  it("apar doar când canShare acceptă fișiere", () => {
    expect(canShareFiles({ canShare: () => true, share: async () => {} }, file)).toBe(true);
    expect(canShareFiles({ canShare: (d) => !d?.files, share: async () => {} }, file)).toBe(false);
    expect(canShareFiles({ share: async () => {} }, file)).toBe(false);
    expect(canShareFiles(undefined, file)).toBe(false);
  });
});

describe("previzualizarea /oferta/<id>", () => {
  const base = { id: ID, title: "Apartament", price: 120000, currency: "EUR", transactionKind: "sale", rooms: 3, usableSurface: 72, district: "Militari", city: "București", agencyName: "MRM IMOBILIARE" };
  it("og:image este prima poză a anunțului, cu .jpg și dimensiuni", () => {
    const og = offerOgMeta({ ...base, images: [{ id: "11111111-1111-1111-1111-111111111111", width: 1600, height: 1200 }] });
    expect(og.image).toBe("https://www.habitoo.ro/api/public/sites/v1/media/11111111-1111-1111-1111-111111111111.jpg");
    expect([og.width, og.height]).toEqual([1600, 1200]);
    expect(og.siteName).toBe("MRM IMOBILIARE");
    expect(og.description).toMatch(/3 camere · 72 mp utili · Militari, București$/);
  });
  it("fără poze folosește coperta generică", () => {
    expect(offerOgMeta({ ...base, images: [] }).image).toBe("https://www.habitoo.ro/assets/og-cover.jpg");
  });
});
