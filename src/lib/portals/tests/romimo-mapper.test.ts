import { describe, expect, it } from "vitest";
import {
  extractBucharestSector,
  mapPropertyToRomimo,
  type RomimoMapperContext,
  type RomimoMapperProperty,
} from "../romimo/mapper";

const NOW = new Date("2026-09-22T05:36:00.000Z");

function images(count: number, patch: Partial<RomimoMapperProperty["images"][number]> = {}) {
  return Array.from({ length: count }, (_, index) => ({
    id: `img-${index + 1}`,
    includeInPublish: true,
    isConfidential: false,
    rank: index + 1,
    ...patch,
  }));
}

const baseProperty: RomimoMapperProperty = {
  id: "p-1",
  reference: "HB-1009",
  propertyType: "apartment",
  transactionKind: "sale",
  rooms: 2,
  title: "Apartament 2 camere Militari",
  description:
    "Apartament decomandat, situat la etajul 2, cu vedere spre bulevard, aproape de metrou și de centru comercial.",
  price: 55_000,
  currency: "EUR",
  salePrice: null,
  saleCurrency: null,
  county: "Bucureşti",
  city: "Bucureşti Sectorul 6",
  district: "Militari",
  lat: 44.435,
  lng: 26.02,
  location_precise: true,
  assignedTo: "agent-1",
  usableSurface: 52,
  builtSurface: 120,
  landSurface: 300,
  surface: 58,
  floor: 1,
  layout: "Decomandat",
  buildYear: 1985,
  heatingSystems: ["Centrală proprie", "Încălzire pardoseală"],
  images: images(3),
};

const baseContext: RomimoMapperContext = {
  agent: { fullName: "Marius Grigore", email: "marius@example.com", phone: "+40727151461" },
  organization: { phone: "0212345678", materialPhone: "0700000001" },
  publicBaseUrl: "https://crm.habitoo.ro",
  now: NOW,
};


describe("mapPropertyToRomimo", () => {
  it("mapează o ofertă completă într-un DTO corect", async () => {
    const result = await mapPropertyToRomimo(baseProperty, baseContext);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dto.ad).toMatchObject({
      active: true,
      promoted: false,
      externalid: "HB-1009",
      category: 338,
      price: 55_000,
      currency: "EUR",
      title: baseProperty.title,
      validFrom: NOW.toISOString(),
    });
    const validTo = new Date(result.dto.ad?.validTo as string);
    expect(validTo.getMonth()).toBe((NOW.getMonth() + 12) % 12);
    expect(result.dto.location).toMatchObject({
      countyName: "bucuresti",
      cityName: "sector 6",
      areaName: "Militari",
      latitude: 44.435,
      longitude: 26.02,
    });
    expect(result.dto.contact).toMatchObject({
      contactName: "Marius Grigore",
      contactEmail: "marius@example.com",
      contactPhone: "+40727151461",
    });
    expect(result.dto.properties).toEqual([
      { key: "livingspace", value: "52" },
      { key: "roomno", value: "2 camere" },
      { key: "yearofbuilding", value: "1985" },
      { key: "storey", value: "Etaj 1" },
      { key: "resfeatures", value: "Decomandat" },
    ]);
    expect(result.dto.pictures).toEqual([
      { url: "https://crm.habitoo.ro/api/public/sites/v1/media/img-1", rank: 1 },
      { url: "https://crm.habitoo.ro/api/public/sites/v1/media/img-2", rank: 2 },
      { url: "https://crm.habitoo.ro/api/public/sites/v1/media/img-3", rank: 3 },
    ]);

  });

  it("generează referința când lipsește, fără să respingă oferta", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, reference: null },
      { ...baseContext, generateReference: async () => "HB-1010" },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.dto.ad?.externalid).toBe("HB-1010");
  });

  it("extrage sectorul din „Bucureşti Sectorul 6“, tolerant la diacritice", async () => {
    for (const city of ["Bucureşti Sectorul 6", "Bucuresti sector 5", "București Sectorul 3"]) {
      const result = await mapPropertyToRomimo({ ...baseProperty, city }, baseContext);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.dto.location?.cityName).toMatch(/^sector [1-6]$/);
    }
  });

  it("respinge oferta fără descriere", async () => {
    const result = await mapPropertyToRomimo({ ...baseProperty, description: null }, baseContext);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("descriere");
  });

  it("respinge tipurile de proprietate neacceptate (teren)", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, propertyType: "land" },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("neacceptat încă");
  });

  it("respinge când nu există niciun telefon de contact", async () => {
    const result = await mapPropertyToRomimo(baseProperty, {
      ...baseContext,
      agent: { fullName: "Marius Grigore", email: "marius@example.com", phone: null },
      organization: { phone: null, materialPhone: null },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("telefon");
  });

  it("nu folosește niciodată telefonul agenției", async () => {
    const result = await mapPropertyToRomimo(baseProperty, {
      ...baseContext,
      agent: { fullName: "Marius Grigore", email: "marius@example.com", phone: null },
      organization: { phone: "0212345678", materialPhone: "0700000001" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("Agentul Marius Grigore nu are telefon în profil");
    expect(JSON.stringify(result)).not.toContain("0212345678");
  });

  it("respinge titlul peste 100 de caractere", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, title: "T".repeat(200) },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("100");
  });

  it("respinge Bucureștiul fără sector identificabil", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, city: "Bucureşti" },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("sector");
  });

  it("mapează categoriile: garsonieră 343, casă vânzare 347, închiriere apartament 313, casă închiriere 44", async () => {
    const cases: [Partial<RomimoMapperProperty>, number][] = [
      [{ rooms: 0 }, 343],
      [{ propertyType: "house" }, 347],
      [{ transactionKind: "rent", rooms: 2 }, 313],
      [{ propertyType: "house", transactionKind: "rent" }, 44],
      [{ rooms: 7 }, 342],
    ];
    for (const [patch, expected] of cases) {
      const result = await mapPropertyToRomimo({ ...baseProperty, ...patch }, baseContext);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.dto.ad?.category).toBe(expected);
    }
  });

  it("trunchiază descrierea peste 10.000 de caractere fără respingere", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, description: "D".repeat(12_000) },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((result.dto.ad?.text as string).length).toBe(10_000);
      expect(result.warnings.join(" ")).toContain("trunchiată");
    }
  });

  it("adună toate motivele de respingere, nu doar primul", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, title: null, description: null, propertyType: "land" },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it("folosește floor pentru storey, ignorând floor_label (HB-1009: Etaj 1)", async () => {
    const result = await mapPropertyToRomimo({ ...baseProperty, floor: 1 }, baseContext);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dto.properties).toContainEqual({ key: "storey", value: "Etaj 1" });
      expect(result.dto.properties).not.toContainEqual({ key: "storey", value: "Etaj 2" });
    }
  });

  it("calculează storey pentru demisol, parter și peste etajul 20", async () => {
    const cases: [number, string][] = [
      [-1, "Demisol"],
      [0, "Parter"],
      [20, "Etaj 20"],
      [23, "Ultimul etaj"],
    ];
    for (const [floor, expected] of cases) {
      const result = await mapPropertyToRomimo({ ...baseProperty, floor }, baseContext);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.dto.properties).toContainEqual({ key: "storey", value: expected });
    }
  });

  it("respinge o compartimentare nepotrivită (Open space)", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, layout: "Open space" },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("Compartimentarea");
  });

  it("casă: propertyspace din suprafața construită și încălzire potrivită", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, propertyType: "house", heatingSystems: ["Centrală proprie"] },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dto.properties).toContainEqual({ key: "propertyspace", value: "120" });
      expect(result.dto.properties).toContainEqual({ key: "heating", value: "Centrala proprie" });
      expect(result.dto.properties).not.toContainEqual({ key: "resfeatures", value: "Decomandat" });
    }
  });

  it("casă: încălzire necunoscută dar array ne-gol → Altele", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, propertyType: "house", heatingSystems: ["Pompă de căldură"] },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.dto.properties).toContainEqual({ key: "heating", value: "Altele" });
  });

  it("casă: respinge când heating_systems e gol", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, propertyType: "house", heatingSystems: [] },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("încălzire");
  });

  it("casă: respinge când nu există nicio suprafață de proprietate", async () => {
    const result = await mapPropertyToRomimo(
      {
        ...baseProperty,
        propertyType: "house",
        builtSurface: null,
        landSurface: null,
        surface: null,
      },
      baseContext,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("suprafața construită");
  });

  it("respinge oferta fără suprafață utilă", async () => {
    const result = await mapPropertyToRomimo({ ...baseProperty, usableSurface: null }, baseContext);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("suprafața utilă");
  });

  it("respinge oferta fără an de construcție", async () => {
    const result = await mapPropertyToRomimo({ ...baseProperty, buildYear: null }, baseContext);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons.join(" ")).toContain("anul construcției");
  });

  it("trimite doar primele 20 de poze, cu rank corect", async () => {
    const result = await mapPropertyToRomimo({ ...baseProperty, images: images(25) }, baseContext);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dto.pictures).toHaveLength(20);
    expect(result.dto.pictures?.[0]).toEqual({
      url: "https://crm.habitoo.ro/api/public/sites/v1/media/img-1",
      rank: 1,
    });
    expect(result.dto.pictures?.[19]).toEqual({
      url: "https://crm.habitoo.ro/api/public/sites/v1/media/img-20",
      rank: 20,
    });
    expect(result.warnings.join(" ")).toContain("maximum 20");
  });

  it("acceptă oferta fără poze eligibile, doar cu avertisment", async () => {
    const result = await mapPropertyToRomimo(
      {
        ...baseProperty,
        images: [
          ...images(2, { includeInPublish: false }),
          ...images(1, { isConfidential: true }),
        ],
      },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dto.pictures).toEqual([]);
      expect(result.warnings).toContain("Oferta nu are nicio poză eligibilă pentru publicare.");
    }
  });

  it("preferă sale_price/sale_currency când există", async () => {
    const result = await mapPropertyToRomimo(
      { ...baseProperty, price: 50_000, salePrice: 55_500.4, saleCurrency: "eur" },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.dto.ad?.price).toBe(55_500);
      expect(result.dto.ad?.currency).toBe("EUR");
    }
  });
});

describe("extractBucharestSector", () => {
  it("recunoaște variantele cu/fără diacritice", () => {
    expect(extractBucharestSector("Bucureşti Sectorul 6")).toBe(6);
    expect(extractBucharestSector("Bucuresti Sector 2")).toBe(2);
    expect(extractBucharestSector("sectorul 1")).toBe(1);
    expect(extractBucharestSector("Bucureşti")).toBeNull();
    expect(extractBucharestSector(null)).toBeNull();
  });
});

describe("mapPropertyToRomimo — garsonieră (studio)", () => {
  const studioBase: RomimoMapperProperty = {
    ...baseProperty,
    propertyType: "studio",
    rooms: null,
    title: "Garsonieră modernă Militari",
  };

  it("garsonieră la vânzare → categoria 343, roomno 1 cameră chiar fără număr de camere", async () => {
    const result = await mapPropertyToRomimo(
      { ...studioBase, transactionKind: "sale" },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dto.ad?.category).toBe(343);
    expect(result.dto.properties).toContainEqual({ key: "roomno", value: "1 cameră" });
    // Restul caracteristicilor se aplică ca la apartamente.
    expect(result.dto.properties).toContainEqual({ key: "livingspace", value: "52" });
    expect(result.dto.properties).toContainEqual({ key: "storey", value: "Etaj 1" });
    expect(result.dto.properties).toContainEqual({ key: "resfeatures", value: "Decomandat" });
    expect(result.dto.properties).toContainEqual({ key: "yearofbuilding", value: "1985" });
  });

  it("garsonieră la închiriere → categoria 318, roomno 1 cameră", async () => {
    const result = await mapPropertyToRomimo(
      { ...studioBase, transactionKind: "rent" },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dto.ad?.category).toBe(318);
    expect(result.dto.properties).toContainEqual({ key: "roomno", value: "1 cameră" });
  });

  it("garsonieră cu rooms = 1 păstrează 1 cameră", async () => {
    const result = await mapPropertyToRomimo(
      { ...studioBase, transactionKind: "sale", rooms: 1 },
      baseContext,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.dto.ad?.category).toBe(343);
    expect(result.dto.properties).toContainEqual({ key: "roomno", value: "1 cameră" });
  });
});
