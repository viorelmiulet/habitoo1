// Reguli pentru importul hbsync: prefixul de perioadă, linkuri și telefoane.
import { describe, expect, it } from "vitest";
import { periodPrefix } from "@/routes/api/public/listings/upsert";

describe("periodPrefix", () => {
  it("mapează „luna” pe textul de închiriere lunară", () => {
    expect(periodPrefix("luna")).toBe("(închiriere - preț pe lună)");
    expect(periodPrefix("Lună")).toBe("(închiriere - preț pe lună)");
  });

  it("mapează „zi” pe textul de închiriere zilnică", () => {
    expect(periodPrefix("zi")).toBe("(închiriere - preț pe zi)");
  });

  it("păstrează alte valori ca atare, între paranteze", () => {
    expect(periodPrefix("saptamana")).toBe("(saptamana)");
  });
});

describe("toLenientNumber (câmpuri numerice trimise ca text de hbsync)", () => {
  it("transformă textul numeric în număr", async () => {
    const { toLenientNumber } = await import("@/routes/api/public/listings/upsert");
    expect(toLenientNumber("4", { int: true })).toBe(4);
    expect(toLenientNumber("P+4", { int: true })).toBe(4);
    expect(toLenientNumber("120,5 mp")).toBe(120.5);
  });
  it("textul gol sau fără cifre devine null", async () => {
    const { toLenientNumber } = await import("@/routes/api/public/listings/upsert");
    expect(toLenientNumber("", { int: true })).toBeNull();
    expect(toLenientNumber("nespecificat")).toBeNull();
  });
  it("numerele rămân neschimbate", async () => {
    const { toLenientNumber } = await import("@/routes/api/public/listings/upsert");
    expect(toLenientNumber(7, { int: true })).toBe(7);
    expect(toLenientNumber(null)).toBeNull();
  });
});

describe("normalizeListingUrl (linkul real al anunțului)", () => {
  it("acceptă imoradar și păstrează integral linkul extern și parametrii", async () => {
    const { buildListingRow, normalizeListingUrl } = await import("@/routes/api/public/listings/upsert");
    const url = "https://www.imoradar24.ro/link-extern/123?source=publi24&other=a%2Fb";
    expect(buildListingRow({ source: "imoradar", external_id: "123", url, is_owner: true }))
      .toMatchObject({ source: "imoradar", external_id: "123", url, is_owner: true, phone: null });
    expect(normalizeListingUrl("imoradar", url, "123")).toBe(url);
  });
  it("transformă linkurile Storia /ro/ad/ (404) în /ro/oferta/", async () => {
    const { normalizeListingUrl } = await import("@/routes/api/public/listings/upsert");
    expect(
      normalizeListingUrl("storia", "https://www.storia.ro/ro/ad/garsonier-aparatorii-patriei-IDIm8a", "x"),
    ).toBe("https://www.storia.ro/ro/oferta/garsonier-aparatorii-patriei-IDIm8a");
  });
  it("reface linkul Storia din id când lipsește", async () => {
    const { normalizeListingUrl } = await import("@/routes/api/public/listings/upsert");
    expect(normalizeListingUrl("storia", null, "cloud9-apartament-IDIYWW")).toBe(
      "https://www.storia.ro/ro/oferta/cloud9-apartament-IDIYWW",
    );
  });
  it("reface linkul Romimo din id când lipsește", async () => {
    const { normalizeListingUrl } = await import("@/routes/api/public/listings/upsert");
    expect(normalizeListingUrl("romimo", null, "0444e7f590hd7242d0i6ifg63457if12.html", "Calea Vitan")).toBe(
      "https://www.romimo.ro/anunturi/anunt/calea-vitan/0444e7f590hd7242d0i6ifg63457if12.html",
    );
  });
  it("nu inventează linkuri pentru id-uri necunoscute", async () => {
    const { normalizeListingUrl } = await import("@/routes/api/public/listings/upsert");
    expect(normalizeListingUrl("olx", null, "123")).toBeNull();
  });
});

describe("import fără telefoane", () => {
  it("ignoră phone și telefonul din descriere, păstrând descrierea integrală", async () => {
    const { buildListingRow } = await import("@/routes/api/public/listings/upsert");
    const description = "Sunați la 0722 123 456 oricând";
    const row = buildListingRow({ source: "olx", external_id: "a", phone: "0744555666", description });
    expect(row.phone).toBeNull();
    expect(row.description).toBe(description);
  });

  it("păstrează telefonul primit pentru sursa anuntul", async () => {
    const { buildListingRow } = await import("@/routes/api/public/listings/upsert");
    const row = buildListingRow({ source: "anuntul", external_id: "a1", phone: "0744555666" });
    expect(row).toMatchObject({ source: "anuntul", external_id: "a1", phone: "0744555666" });
  });

  it("respinge rândurile cu sursa facebook, cu mesaj în română, fără a opri restul lotului", async () => {
    const { splitRejectedSources, FACEBOOK_SOURCE_REJECTED } = await import("@/routes/api/public/listings/upsert");
    const storia = { source: "storia", external_id: "s1" };
    const result = splitRejectedSources([{ source: "facebook", external_id: "fb1" }, storia, { source: "Facebook" }]);
    expect(result.accepted).toEqual([storia]);
    expect(result.errors).toEqual([
      { reference: "fb1", message: FACEBOOK_SOURCE_REJECTED },
      { reference: "invalid", message: FACEBOOK_SOURCE_REJECTED },
    ]);
    expect(FACEBOOK_SOURCE_REJECTED).toBe("Sursa Facebook nu mai este acceptată în Anunțuri particulari.");
  });

  it("trimite valorile de localizare ale sursei în coloane separate, fără să schimbe formatul primit", async () => {
    const { buildListingRow } = await import("@/routes/api/public/listings/upsert");
    expect(buildListingRow({ source: "olx", external_id: "g1", city: "Bucuresti", zone: "Sector 1", neighborhood: "Militari" }))
      .toMatchObject({
        city: "Bucuresti", zone: "Sector 1", neighborhood: "Militari",
        source_city: "Bucuresti", source_county: null, source_zone: "Sector 1", source_neighborhood: "Militari",
      });
    expect(buildListingRow({ source: "olx", external_id: "g2" }))
      .toMatchObject({ source_city: null, source_county: null, source_zone: null, source_neighborhood: null });
  });

  it("păstrează telefonul primit pentru sursa homezz, dar nu pentru storia", async () => {
    const { buildListingRow } = await import("@/routes/api/public/listings/upsert");
    expect(buildListingRow({ source: "homezz", external_id: "hz1", phone: "0744555666" }))
      .toMatchObject({ source: "homezz", external_id: "hz1", phone: "0744555666" });
    expect(buildListingRow({ source: "storia", external_id: "st1", phone: "0744555666" }).phone).toBeNull();
  });

  it("același anunț cu sursa storia rămâne fără telefon", async () => {
    const { buildListingRow } = await import("@/routes/api/public/listings/upsert");
    const row = buildListingRow({ source: "storia", external_id: "a1", phone: "0744555666" });
    expect(row.phone).toBeNull();
  });
});

describe("preserveExistingFields", () => {
  it("păstrează linkul și pozele, fără a recupera telefonul vechi", async () => {
    const { preserveExistingFields } = await import("@/routes/api/public/listings/upsert");
    const rows: Record<string, unknown>[] = [{ source: "olx", external_id: "a", url: null, phone: null }];
    const existing = [
      { source: "olx", external_id: "a", url: "https://www.olx.ro/d/oferta/x", phone: "0722123456", images: ["i"] },
    ];
    preserveExistingFields(rows, existing);
    expect(rows[0]).toMatchObject({ url: "https://www.olx.ro/d/oferta/x", phone: null, images: ["i"] });
  });
});

describe("parseStoriaPrice", () => {
  it("citește prețul de vânzare și de închiriere din pagina Storia", async () => {
    const { parseStoriaPrice } = await import("@/routes/api/public/listings/upsert");
    expect(parseStoriaPrice('"salePrice":{"value":180000,"currency":"EUR"')).toEqual({ price: 180000, currency: "EUR" });
    expect(parseStoriaPrice('"rentalPrice":{"value":1299,"currency":"EUR"')).toEqual({ price: 1299, currency: "EUR" });
    expect(parseStoriaPrice("<html>fără preț</html>")).toBeNull();
  });
});
