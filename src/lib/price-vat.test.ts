// TVA FINAL — butonul „+ TVA” de lângă preț, cu două stări. Numai date inventate.
import { describe, expect, it } from "vitest";
import {
  PLUS_VAT_LABEL, VAT_ROLLOUT_FIRST_MS, VAT_ROLLOUT_FIRST_PORTAL, VAT_ROLLOUT_REST_DELAY_MS, VAT_ROLLOUT_REST_MS, VAT_ROLLOUT_TOTAL_MS,
  partnerVatIncluded, pricePlusVat, vatIncluded, vatRolloutReleaseAt, vatRolloutShare, withPlusVat,
} from "./price-vat";
import { emptyTransaction, plusVatPlacement, transactionPayload } from "./property-transaction";
import { transactionFromProperty } from "@/components/app/PropertyTransactionFields";
import { formatPropertyListPrice, propertyCardPrice } from "./property-list-row";
import { offerOgMeta } from "./share";
import { planMultiOffer } from "./client-messages";
import { leadReplyFacts } from "./ai/lead-assist/reply";
import { mapPropertyToFeed, type PropertyRow } from "./site-feed/mapper";
import { mapPartnerListing } from "./partner-api/schema";
import { mapImmofluxItem, type ImmofluxItem } from "./property-import/immoflux/mapper";
import { planImmofluxImport, type ExistingImmofluxProperty } from "./property-import/immoflux/plan";
import { propertyColumns, type MobilePropertyFields } from "./mobile-property";

const ROW = {
  id: "11111111-1111-4111-8111-111111111111", organization_id: "22222222-2222-4222-8222-222222222222", reference: "HB-INV-1", title: "Apartament inventat",
  description: "Descriere inventată.", property_type: "apartment", category: null, transaction_kind: "sale", status: "active", publish_status: "published",
  price: 54000, currency: "EUR", for_sale: true, for_rent: false, sale_price: 54000, sale_currency: "EUR", negotiable: false, created_at: "2026-11-01T10:00:00Z",
} as unknown as PropertyRow;
const row = (extra: Record<string, unknown> = {}) => ({ ...ROW, ...extra }) as PropertyRow;
const FEED = { baseUrl: "https://crm.exemplu.test", publicSiteUrl: "https://exemplu.test" };

describe("regula butonului „+ TVA”", () => {
  it("neapăsat (implicit) = vat_included true; apăsat = vat_included false; niciodată null", () => {
    expect([pricePlusVat({}), vatIncluded({})]).toEqual([false, true]);
    expect([pricePlusVat(null), vatIncluded(undefined)]).toEqual([false, true]);
    expect([pricePlusVat({ price_plus_vat: false }), vatIncluded({ price_plus_vat: false })]).toEqual([false, true]);
    expect([pricePlusVat({ price_plus_vat: true }), vatIncluded({ price_plus_vat: true })]).toEqual([true, false]);
    // Coloana veche nu mai decide nimic: `false` era valoarea pusă implicit.
    expect(vatIncluded({ vat_included: false })).toBe(true);
    expect(vatIncluded({ vat_included: true, price_plus_vat: true })).toBe(false);
  });

  it("formularul: neapăsat la o ofertă nouă, trimis la salvare, citit din ofertă; o salvare fără buton nu îl atinge", () => {
    expect(emptyTransaction.price_plus_vat).toBe(false);
    expect(transactionPayload(emptyTransaction).price_plus_vat).toBe(false);
    expect(transactionPayload({ ...emptyTransaction, price_plus_vat: true }).price_plus_vat).toBe(true);
    expect(transactionFromProperty({ price_plus_vat: true }).price_plus_vat).toBe(true);
    expect(transactionFromProperty({ price_plus_vat: null }).price_plus_vat).toBe(false);
    expect(transactionFromProperty({}).price_plus_vat).toBe(false);
    const { price_plus_vat: _none, ...withoutButton } = emptyTransaction;
    expect(transactionPayload(withoutButton)).not.toHaveProperty("price_plus_vat");
  });

  it("butonul stă lângă prețul de vânzare; lângă chirie numai la o ofertă doar de închiriere", () => {
    expect(plusVatPlacement({ for_sale: true, for_rent: false })).toBe("sale");
    expect(plusVatPlacement({ for_sale: true, for_rent: true })).toBe("sale");
    expect(plusVatPlacement({ for_sale: false, for_rent: true })).toBe("rent");
    expect(plusVatPlacement({ for_sale: false, for_rent: false })).toBe("sale");
  });

  it("salvarea de pe telefon păstrează starea: operația instalată nu scrie butonul", () => {
    const fields = {
      title: "Apartament inventat", propertyType: "apartment", forSale: true, forRent: false, salePrice: 54000, saleCurrency: "EUR", rentPrice: null, rentCurrency: "EUR",
    } as unknown as MobilePropertyFields;
    const columns = propertyColumns(fields, null);
    expect(columns).toMatchObject({ for_sale: true, price: 54000, currency: "EUR" });
    expect(columns).not.toHaveProperty("price_plus_vat");
    expect(columns).not.toHaveProperty("vat_included");
  });
});

describe("afișarea prețului", () => {
  it("apăsat: „+ TVA” după preț; neapăsat: doar prețul, fără nicio mențiune", () => {
    expect(PLUS_VAT_LABEL).toBe("+ TVA");
    expect(withPlusVat("54.000 €", { price_plus_vat: true })).toBe("54.000 € + TVA");
    expect(withPlusVat("54.000 €", { price_plus_vat: false })).toBe("54.000 €");
    expect(withPlusVat("54.000 €", { vat_included: false })).toBe("54.000 €");
  });

  it("lista Proprietăți și cardul", () => {
    expect(formatPropertyListPrice(54000, "EUR", "sale", 54, true)).toMatchObject({ main: "54.000 € + TVA", suffix: null, perSquareMeter: "1.000 €/m²" });
    expect(formatPropertyListPrice(54000, "EUR", "sale", 54)).toMatchObject({ main: "54.000 €", perSquareMeter: "1.000 €/m²" });
    expect(formatPropertyListPrice(2500, "EUR", "rent", null, true)).toMatchObject({ main: "2.500 € + TVA", suffix: "/lună" });
    expect(formatPropertyListPrice(null, "EUR", "sale", null, true).main).toBe("—");
    expect(propertyCardPrice({ price: 54000, currency: "EUR", transaction_kind: "sale", price_plus_vat: true })).toBe("54.000 € + TVA");
    expect(propertyCardPrice({ price: 54000, currency: "EUR", transaction_kind: "sale" })).toBe("54.000 €");
    expect(propertyCardPrice({ price: 2500, currency: "EUR", transaction_kind: "rent", price_plus_vat: true })).toBe("2.500 € + TVA / lună");
  });

  it("pagina publică a ofertei (previzualizarea de distribuire) și oferta trimisă clientului", () => {
    const offer = { id: "1", title: "Spațiu inventat", price: 54000, currency: "EUR", transactionKind: "sale", rooms: null, usableSurface: null, district: null, city: "Orașul Test", agencyName: "Agenția Inventată", images: [] };
    expect(offerOgMeta({ ...offer, pricePlusVat: true }).description.split(" · ")[0]).toMatch(/^54\.000\s(€|EUR) \+ TVA$/);
    expect(offerOgMeta(offer).description).not.toContain("TVA");
    const property = { title: "Spațiu inventat", property_type: "commercial", price: 54000, currency: "EUR", transaction_kind: "sale" };
    const text = (extra: Record<string, unknown>) => planMultiOffer({ firstName: "Ana", choices: [{ key: "a", property: { ...property, ...extra }, link: "https://exemplu.test/oferta/a" }, { key: "b", property: { ...property, ...extra }, link: "https://exemplu.test/oferta/b" }] }).text ?? "";
    expect(text({ price_plus_vat: true })).toContain("+ TVA");
    expect(text({})).not.toContain("TVA");
  });

  it("răspunsul pregătit pentru un lead știe regula", () => {
    const base = { title: "Spațiu inventat", property_type: "commercial", transaction_kind: "sale", status: "active", price: 54000, currency: "EUR" };
    expect(leadReplyFacts({ ...base, price_plus_vat: true } as never)["tva"]).toBe("la preț se adaugă TVA");
    expect(leadReplyFacts(base as never)["tva"]).toBe("prețul afișat este cel final, nu se adaugă TVA");
  });
});

describe("feed și Partner API", () => {
  it("ofertele vechi, cu `false` pus implicit, ies cu true; „+ TVA” apăsat iese cu false", () => {
    expect(mapPropertyToFeed(row({ vat_included: false, price_plus_vat: false }), FEED).tvainclus).toBe(true);
    expect(mapPropertyToFeed(row({ vat_included: true, price_plus_vat: false }), FEED).tvainclus).toBe(true);
    expect(mapPropertyToFeed(row({}), FEED).tvainclus).toBe(true);
    expect(mapPropertyToFeed(row({ vat_included: false, price_plus_vat: true }), FEED).tvainclus).toBe(false);
    expect(mapPropertyToFeed(row({ price_plus_vat: true }), FEED).pretfaratva).toBeNull();
  });

  it("Partner API: aceeași regulă pe fiecare ofertă, inclusiv vânzare și închiriere împreună", () => {
    expect(mapPartnerListing(row({ vat_included: false }), []).offers).toEqual([{ type: "sale", price: 54000, currency: "EUR", vat_included: true, negotiable: false }]);
    const both = mapPartnerListing(row({ for_rent: true, rent_price: 400, rent_currency: "EUR", price_plus_vat: true }), []).offers;
    expect(both.map((offer) => [offer.type, offer.vat_included])).toEqual([["sale", false], ["rent", false]]);
    // Sincronizarea poate da valoarea eșalonată a portalului; fără ea, regula butonului.
    expect(mapPartnerListing(row({}), [], undefined, false).offers[0]!.vat_included).toBe(false);
  });
});

describe("import IMMOFLUX cu plus_vat", () => {
  const context = { organizationId: "org-inventat", assignedTo: "agent-inventat" };
  const item = (extra: Partial<ImmofluxItem> = {}): ImmofluxItem => ({
    id: 900001, category_id: 1, subcategory_id: 101, transaction_id: 1, price: 54000, price_currency: 1, title: { ro: "Apartament inventat" },
    city: { name: "Bucuresti Sector 3" }, zone: { name: "Titan" }, latitude: "44.42", longitude: "26.15", exact_location: 1, images: [], ...extra,
  });
  const mapped = (extra: Partial<ImmofluxItem> = {}) => {
    const result = mapImmofluxItem(item(extra), context);
    if (!result.ok) throw new Error("nemapat");
    return result.row as unknown as Record<string, unknown>;
  };
  const existing = (fill: Record<string, unknown>): ExistingImmofluxProperty => ({
    id: "p1", external_id: "900001", county: null, city: null, county_siruta_code: null, uat_siruta_code: null, locality_siruta_code: null, district: null,
    lat: null, lng: null, location_precise: false, known_image_urls: [], fill,
  });

  it("plus_vat activ la sursă = „+ TVA” apăsat; altfel neapăsat; coloana veche nu se mai scrie", () => {
    for (const on of [1, true, "1"] as const) expect(mapped({ plus_vat: on as never })["price_plus_vat"]).toBe(true);
    for (const off of [0, false, null, undefined] as const) expect(mapped({ plus_vat: off as never })["price_plus_vat"]).toBe(false);
    expect(mapped({ plus_vat: 1 })).not.toHaveProperty("vat_included");
    expect(vatIncluded(mapped({ plus_vat: 1 }))).toBe(false);
    expect(vatIncluded(mapped({}))).toBe(true);
  });

  it("la reimport, plus_vat activ apasă butonul unei oferte care nu îl avea; fără plus_vat, alegerea agentului rămâne", () => {
    const patchOf = (extra: Partial<ImmofluxItem>, fill: Record<string, unknown>) => {
      const planned = planImmofluxImport([item(extra)], [existing(fill)], context).items[0]!;
      return planned.action === "update" ? (planned.patch as Record<string, unknown>) : null;
    };
    expect(patchOf({ plus_vat: 1 }, { price_plus_vat: false })).toMatchObject({ price_plus_vat: true });
    expect(patchOf({ plus_vat: 0 }, { price_plus_vat: true }) ?? {}).not.toHaveProperty("price_plus_vat");
    expect(patchOf({ plus_vat: 0 }, { price_plus_vat: false }) ?? {}).not.toHaveProperty("price_plus_vat");
    expect(patchOf({ plus_vat: 1 }, { price_plus_vat: true }) ?? {}).not.toHaveProperty("price_plus_vat");
  });
});

describe("trecerea treptată false → true către portalurile cu Partner API", () => {
  const START = "2027-01-02T08:00:00.000Z";
  const start = Date.parse(START);
  const id = (n: number) => `${n.toString(16).padStart(8, "0")}-0000-4000-8000-000000000001`;
  const old = (n: number, extra: Record<string, unknown> = {}) => ({ id: id(n), created_at: "2026-11-01T10:00:00Z", vat_included: false, price_plus_vat: false, ...extra });
  const MIN = 60_000;

  it("locul anunțului în fereastră este stabil și între 0 și 1", () => {
    expect(vatRolloutShare(id(0))).toBe(0);
    expect(vatRolloutShare(id(0x80000000))).toBe(0.5);
    expect(vatRolloutShare(id(0xffffffff))).toBeLessThan(1);
    expect(vatRolloutShare("nu-este-uuid")).toBe(0);
  });

  it("primul portal primește tot în 10 minute; celelalte încep la 15 minute și termină la 135", () => {
    expect(VAT_ROLLOUT_FIRST_PORTAL).toBe("imox");
    expect([VAT_ROLLOUT_FIRST_MS, VAT_ROLLOUT_REST_DELAY_MS, VAT_ROLLOUT_REST_MS, VAT_ROLLOUT_TOTAL_MS]).toEqual([10 * MIN, 15 * MIN, 120 * MIN, 135 * MIN]);
    const half = old(0x80000000);
    expect(vatRolloutReleaseAt("imox", half.id, START)).toBe(start + 5 * MIN);
    expect(vatRolloutReleaseAt("alt-portal", half.id, START)).toBe(start + 75 * MIN);
    expect(partnerVatIncluded(half, "imox", START, start + 5 * MIN - 1)).toBe(false);
    expect(partnerVatIncluded(half, "imox", START, start + 5 * MIN)).toBe(true);
    expect(partnerVatIncluded(half, "alt-portal", START, start + 10 * MIN)).toBe(false);
    expect(partnerVatIncluded(half, "alt-portal", START, start + 75 * MIN)).toBe(true);
    // Cât primul portal este în lucru, celelalte nu primesc nimic.
    for (let n = 0; n < 200; n++) expect(partnerVatIncluded(old(n * 0x147ae14), "alt-portal", START, start + VAT_ROLLOUT_REST_DELAY_MS - 1)).toBe(false);
    for (let n = 0; n < 200; n++) expect(partnerVatIncluded(old(n * 0x147ae14), "imox", START, start + VAT_ROLLOUT_FIRST_MS)).toBe(true);
    for (let n = 0; n < 200; n++) expect(partnerVatIncluded(old(n * 0x147ae14), "alt-portal", START, start + VAT_ROLLOUT_TOTAL_MS)).toBe(true);
  });

  it("pe fiecare trecere de 5 minute pleacă o parte mică, niciodată înapoi", () => {
    const listings = Array.from({ length: 2000 }, (_, n) => old(Math.floor((n + 0.5) * (0x1_0000_0000 / 2000))));
    let before = 0;
    for (let t = 0; t <= VAT_ROLLOUT_TOTAL_MS; t += 5 * MIN) {
      const released = listings.filter((listing) => partnerVatIncluded(listing, "alt-portal", START, start + t)).length;
      expect(released).toBeGreaterThanOrEqual(before);
      // 2.000 de anunțuri în 120 de minute: cel mult 84 pe o trecere de 5 minute.
      expect(released - before).toBeLessThanOrEqual(84);
      before = released;
    }
    expect(before).toBe(2000);
  });

  it("nu se eșalonează: „+ TVA” apăsat, anunțurile noi, cele care trimiteau deja true; înainte de pornire portalul păstrează ce are", () => {
    const early = start + 1;
    expect(partnerVatIncluded(old(0xf0000000, { price_plus_vat: true }), "alt-portal", START, early)).toBe(false);
    expect(partnerVatIncluded(old(0xf0000000, { price_plus_vat: true }), "alt-portal", START, start + VAT_ROLLOUT_TOTAL_MS)).toBe(false);
    expect(partnerVatIncluded(old(0xf0000000, { vat_included: true }), "alt-portal", START, early)).toBe(true);
    expect(partnerVatIncluded(old(0xf0000000, { created_at: "2027-01-02T08:00:01Z" }), "alt-portal", START, early)).toBe(true);
    expect(partnerVatIncluded(old(0xf0000000), "alt-portal", null, early)).toBe(false);
    expect(partnerVatIncluded(old(0xf0000000, { vat_included: true }), "alt-portal", null, early)).toBe(true);
    // Fără eșalonare (teste, mediul demonstrativ): regula butonului.
    expect(partnerVatIncluded(old(0xf0000000), "alt-portal", undefined, early)).toBe(true);
  });
});
