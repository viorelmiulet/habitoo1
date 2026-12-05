import { describe, expect, it } from "vitest";
import { mapPropertyToStoria } from "./mapper";
import { STORIA_MAX_IMAGES, storiaImageWarning } from "./images";
import { checkListing, type ListingCheckInput } from "@/lib/listing-check/rules";
import type { PropertyImageRow, PropertyRow } from "@/lib/site-feed/mapper";

const img = (id: string, over: Partial<PropertyImageRow> = {}) =>
  ({ id, is_primary: false, is_floor_plan: false, position: 1, is_confidential: false, include_in_publish: true, url: `https://cdn.test/${id}.jpg`, ...over }) as unknown as PropertyImageRow;
const p = {
  id: "11111111-1111-1111-1111-111111111111", title: "Apartament 3 camere Cotroceni", description: "x".repeat(120),
  property_type: "apartment", transaction_kind: "sale", status: "active", publish_status: "published", deleted_at: null,
  for_sale: true, for_rent: false, sale_price: 129000, sale_currency: "EUR", currency: "EUR", rooms: 3, usable_surface: 78,
  lat: 44.43, lng: 26.06, location_precise: true, county: "București", city: "București", reference: "HBT-7", negotiable: false,
} as unknown as PropertyRow;
const agent = { full_name: "Ana Popescu", email: "ana@test.ro", phone: "0722333444" } as never;
const base = "https://crm.habitoo.ro";
const FP = "3a0083b02e22";
const media = (id: string) => `${base}/api/public/sites/v1/media/${id}_${FP}`;
/** Principala e a treia în ordinea CRM, ca să se vadă că urcă pe primul loc. */
const gallery = (n: number) => Array.from({ length: n }, (_, i) => img(`p${String(i).padStart(2, "0")}`, { is_primary: i === 2, position: i }));
const plan = img("plan", { is_floor_plan: true, position: 99 });
const map = (images: PropertyImageRow[]) => {
  const r = mapPropertyToStoria(p, { baseUrl: base, agent, images, watermark: FP });
  if (!r.ok) throw new Error(r.reasons.join(" "));
  return { ad: r.listings[0]!.advert, warnings: r.warnings };
};
const limitWarnings = (w: string[]) => w.filter((x) => x.startsWith("Storia acceptă maximum"));

describe("Storia: maximum 20 de poze, cu releveul inclus", () => {
  it("limita este 20", () => expect(STORIA_MAX_IMAGES).toBe(20));

  it("30 poze + releveu: exact 20, principala prima, ordinea CRM, releveul ultimul", () => {
    const { ad, warnings } = map([...gallery(30), plan]);
    const order = ["p02", "p00", "p01", ...Array.from({ length: 16 }, (_, i) => `p${String(i + 3).padStart(2, "0")}`), "plan"];
    expect(ad.images.map((i) => i.url)).toEqual(order.map(media));
    expect(ad.images).toHaveLength(20);
    expect(ad.floor_plan).toBe(media("plan"));
    expect(limitWarnings(warnings)).toEqual(["Storia acceptă maximum 20 poze; 11 poze nu au fost trimise."]);
  });

  it("10 poze + releveu: toate, fără avertisment", () => {
    const { ad, warnings } = map([...gallery(10), plan]);
    expect(ad.images).toHaveLength(11);
    expect(ad.images[0]?.url).toBe(media("p02"));
    expect(ad.images.at(-1)?.url).toBe(media("plan"));
    expect(limitWarnings(warnings)).toEqual([]);
  });

  it("fără releveu: primele 20", () => {
    const { ad, warnings } = map(gallery(30));
    expect(ad.images).toHaveLength(20);
    expect(ad.images[0]?.url).toBe(media("p02"));
    expect(ad.images.at(-1)?.url).toBe(media("p19"));
    expect("floor_plan" in ad).toBe(false);
    expect(limitWarnings(warnings)).toEqual(["Storia acceptă maximum 20 poze; 10 poze nu au fost trimise."]);
  });

  it("20 poze + releveu: se omite o poză obișnuită, nu releveul", () => {
    const { ad, warnings } = map([...gallery(20), plan]);
    expect(ad.images).toHaveLength(20);
    expect(ad.images.at(-1)?.url).toBe(media("plan"));
    expect(ad.images.some((i) => i.url === media("p19"))).toBe(false);
    expect(limitWarnings(warnings)).toEqual(["Storia acceptă maximum 20 poze; 1 poză nu a fost trimisă."]);
  });

  it("exact la limită nu avertizează; pozele confidențiale nu se trimit și nu se numără", () => {
    expect(limitWarnings(map([...gallery(19), plan]).warnings)).toEqual([]);
    const hidden = gallery(30).map((image, i) => (i >= 15 ? { ...image, is_confidential: true } : image)) as PropertyImageRow[];
    const { ad, warnings } = map(hidden);
    expect(ad.images).toHaveLength(15);
    expect(limitWarnings(warnings)).toEqual([]);
  });

  it("avertismentul apare doar când se omit poze", () => {
    expect(storiaImageWarning(0)).toBeNull();
    expect(storiaImageWarning(20)).toBeNull();
    expect(storiaImageWarning(21)).toBe("Storia acceptă maximum 20 poze; 1 poză nu a fost trimisă.");
    expect(storiaImageWarning(31)).toBe("Storia acceptă maximum 20 poze; 11 poze nu au fost trimise.");
  });
});

function checkInput(n: number, portal = "storia"): ListingCheckInput {
  return {
    property: { status: "active", publish_status: "published" },
    images: Array.from({ length: n }, (_, i) => ({ isPrimary: i === 0, isConfidential: false, includeInPublish: true, storagePath: `p${i}`, sourceUrl: null, url: null })),
    publications: [{ portal, portalName: portal, enabled: true, lastError: null }],
    portalReports: [], duplicateDescription: false, zoneMedianPerSqm: null,
  };
}
describe("Verifică anunțul: Storia", () => {
  const find = (input: ListingCheckInput) => checkListing(input).issues.find((i) => i.code === "storia_images_limit");
  it("avertizează pe fișă, fără să blocheze, când se omit poze", () => {
    expect(find(checkInput(31))).toMatchObject({ severity: "optional", tab: "media", message: "Storia acceptă maximum 20 poze; 11 poze nu au fost trimise." });
  });
  it("nu apare la 20 de poze, la poze nepublicabile sau când Storia nu e bifat", () => {
    expect(find(checkInput(20))).toBeUndefined();
    const input = checkInput(31);
    input.images.forEach((image, i) => { if (i >= 20) image.includeInPublish = false; });
    expect(find(input)).toBeUndefined();
    expect(find(checkInput(31, "lacheie"))).toBeUndefined();
    const off = checkInput(31);
    off.publications[0]!.enabled = false;
    expect(find(off)).toBeUndefined();
  });
});
