import { describe, expect, it } from "vitest";
import { clientFirstName, clientOfferLink, matchMessage, multiMatchMessage, offerLine, planMultiOffer, sendOfferMessage, CLIENT_OFFERS_MAX } from "./client-messages";
import { propertyName } from "./property-naming";
import { templateMatchMessage } from "./active-matching/plan";
import { shortReportText, type OwnerReportData } from "./owner-reports/report";

const UUID = "614b08b7-704f-4b90-8787-8b670118bcbe";
const SLUG = "apartament-2-camere-militari-bucuresti-hb-1528";
const LINK = `https://www.habitoo.ro/oferta/${SLUG}`;
const row = { id: UUID, public_slug: SLUG, publish_status: "published", status: "active", deleted_at: null, archived_at: null, property_type: "apartment", rooms: 2, surface: 57, land_surface: null, city: "București", district: "Militari", price: 180000, currency: "EUR", transaction_kind: "sale" };
const studio = { ...row, property_type: "studio", rooms: 1, district: "Chiajna", price: null };
const ONE_ROOM = /\b(?:o|1|una)\s+camer/i;
const noBrand = (text: string) => expect(text.replace(/https:\/\/www\.habitoo\.ro\/\S+/g, "")).not.toMatch(/habitoo/i);

describe("linkul din mesajele către clienți", () => {
  it("ofertă publică → link cu slug; nepublică → niciun link; niciodată UUID", () => {
    expect(clientOfferLink(row)).toBe(LINK);
    expect(clientOfferLink(row)).not.toContain(UUID);
    for (const off of [{ publish_status: "draft" }, { status: "sold" }, { public_slug: null }, { public_slug: UUID }, { deleted_at: "2026-12-01" }]) {
      expect(clientOfferLink({ ...row, ...off })).toBeNull();
    }
    expect(clientOfferLink(row, true)).toBeNull();
  });
});

describe("denumirea proprietății", () => {
  it("garsonieră, niciodată „o cameră”; casă și teren denumite corect", () => {
    for (const p of [studio, { ...row, rooms: 1, district: "Chiajna" }]) {
      expect(propertyName(p, "bare")).toBe("garsonieră în Chiajna");
      expect(propertyName(p, "indefinite")).toBe("o garsonieră în Chiajna");
      expect(matchMessage({ property: p, link: null })).not.toMatch(ONE_ROOM);
    }
    expect(propertyName({ ...row, property_type: "house", rooms: 4, district: null }, "indefinite")).toBe("o casă în București");
    expect(propertyName({ ...row, property_type: "villa", rooms: 5, district: null, city: null }, "definite")).toBe("vila");
    expect(propertyName({ ...row, property_type: "land", rooms: 1, surface: null, land_surface: 500, district: null, city: "Chiajna" }, "bare")).toBe("teren de 500 mp în Chiajna");
    expect(propertyName({ ...row, property_type: "commercial", district: null, city: null }, "indefinite")).toBe("un spațiu comercial");
    expect(propertyName({ ...row, property_type: "office", district: null, city: null }, "definite")).toBe("biroul");
    expect(propertyName(row, "definite", "din", true)).toBe("apartamentul dumneavoastră cu 2 camere din Militari");
  });
});

describe("potriviri", () => {
  it("o ofertă publică: scurt, cu link și prenume", () => {
    const text = matchMessage({ firstName: "Ana", property: row, link: clientOfferLink(row) });
    expect(text).toBe(`Bună ziua, Ana, avem o ofertă care se potrivește cu ce căutați: ${LINK}. Vă interesează să o vedeți?`);
    expect(templateMatchMessage({ clientFirstName: null, property: row, link: LINK })).toBe(`Bună ziua, avem o ofertă care se potrivește cu ce căutați: ${LINK}. Vă interesează să o vedeți?`);
    noBrand(text);
  });
  it("ofertă nepublică: fără link și fără promisiuni online", () => {
    const text = matchMessage({ property: row, link: clientOfferLink({ ...row, publish_status: "draft" }), signature: "Agenția Demo\n0722 000 000" });
    expect(text).toBe("Bună ziua, avem o ofertă care se potrivește cu ce căutați: un apartament cu 2 camere în Militari, la 180.000 €. Vă interesează să aflați mai multe?\n\nAgenția Demo\n0722 000 000");
    expect(text).not.toMatch(/http|poze|online|\/oferta\//);
    noBrand(text);
  });
  it("mai multe oferte: câte un rând, maximum 5", () => {
    const offers = Array.from({ length: 8 }, (_, i) => (i === 1 ? { property: studio, link: `${LINK}-g` } : { property: row, link: `${LINK}-${i}` }));
    const text = multiMatchMessage({ firstName: "Ana", offers });
    const lines = text.split("\n");
    expect(lines[0]).toBe("Bună ziua, Ana, avem câteva oferte care se potrivesc cu ce căutați:");
    expect(lines.filter((l) => l.startsWith("• "))).toHaveLength(CLIENT_OFFERS_MAX);
    expect(lines[1]).toBe(`• Apartament cu 2 camere în Militari – 180.000 € – ${LINK}-0`);
    expect(lines[2]).toBe(`• Garsonieră în Chiajna – ${LINK}-g`);
    expect(lines.at(-1)).toBe("Vă interesează vreuna?");
    expect(text).not.toMatch(ONE_ROOM);
    expect(offerLine({ ...row, transaction_kind: "rent", price: 450 }, null)).toBe("• Apartament cu 2 camere în Militari – 450 €/lună");
    noBrand(text);
  });
  it("Trimite toate: un singur mesaj cu N rânduri, cel mult 5, în ordinea selecției", () => {
    const pick = (i: number) => ({ key: `p${i}`, property: i === 2 ? studio : row, link: `${LINK}-${i}` });
    const three = planMultiOffer({ choices: [pick(3), pick(2), pick(1), pick(2)] });
    expect(three.offers.map((o) => o.key)).toEqual(["p3", "p2", "p1"]);
    expect(three.text!.split("\n").filter((l) => l.startsWith("• "))).toEqual([
      `• Apartament cu 2 camere în Militari – 180.000 € – ${LINK}-3`,
      `• Garsonieră în Chiajna – ${LINK}-2`,
      `• Apartament cu 2 camere în Militari – 180.000 € – ${LINK}-1`,
    ]);
    expect(three.note).toBeNull();
    expect(three.text).not.toMatch(ONE_ROOM);
    noBrand(three.text!);
    const seven = planMultiOffer({ choices: Array.from({ length: 7 }, (_, i) => pick(i)) });
    expect(seven.offers.map((o) => o.key)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
    expect(seven.text!.split("\n").filter((l) => l.startsWith("• "))).toHaveLength(5);
    expect(seven.note).toBe("Mesajul include primele 5 oferte din cele 7.");
  });
  it("Trimite toate: ofertele nepublice sunt lăsate deoparte, fără UUID în mesaj", () => {
    const draft = { key: "d", property: { ...row, publish_status: "draft" }, link: clientOfferLink({ ...row, publish_status: "draft" }) };
    const mixed = planMultiOffer({ choices: [draft, { key: "a", property: row, link: clientOfferLink(row) }, { key: "b", property: studio, link: `${LINK}-g` }] });
    expect(mixed.offers.map((o) => o.key)).toEqual(["a", "b"]);
    expect(mixed.text).toContain(LINK);
    expect(mixed.text).not.toContain(UUID);
    expect(mixed.note).toBe("Ofertele nepublice (1) nu sunt incluse.");
    const none = planMultiOffer({ choices: [draft] });
    expect(none.text).toBeNull();
    expect(none.offers).toEqual([]);
    expect(none.note).toBe("Nicio ofertă nu este publică, deci nu există link de trimis.");
  });
  it("prenumele se folosește doar când arată a nume", () => {
    expect(clientFirstName("Maria Popescu")).toBe("Maria");
    expect(clientFirstName("0722123456")).toBeNull();
    expect(clientFirstName("client olx")).toBeNull();
  });
});

describe("Trimite oferta și raportul pentru proprietar", () => {
  it("Trimite oferta: link cu slug, niciodată UUID", () => {
    const text = sendOfferMessage({ property: studio, link: LINK });
    expect(text).toBe(`Bună ziua, vă trimitem oferta pentru garsoniera din Chiajna: ${LINK}. Vă interesează să o vedeți?`);
    expect(text).not.toContain(UUID);
    noBrand(text);
  });
  const data = {
    week: { start: "2026-11-30", end: "2026-12-06" }, property: { title: "Apartament", reference: "HB-1", price: 180000, currency: "EUR", city: "București" },
    views: null, portals: [], leads: { total: 0, bySource: [] }, messages: 0, viewings: { planned: 0, done: 0, feedback: 0 }, acp: null,
    recommendation: "keep", agent: { name: "Ana Ionescu", phone: null, email: null }, agency: { name: "Agenția Demo", accent: null },
  } as unknown as OwnerReportData;
  it("raport: ton natural, link doar pentru anunț public", () => {
    const withLink = shortReportText(data, null, { subject: propertyName(row, "definite", "din", true), link: clientOfferLink(row), firstName: "Dan" });
    expect(withLink.split("\n")[0]).toMatch(/^Bună ziua, Dan, vă trimitem o scurtă actualizare despre apartamentul dumneavoastră cu 2 camere din Militari, pentru perioada /);
    expect(withLink).toContain(`Anunțul poate fi văzut aici: ${LINK}`);
    expect(withLink).toContain("Vă stăm la dispoziție");
    noBrand(withLink);
    const hidden = shortReportText(data, null, { subject: null, link: clientOfferLink({ ...row, publish_status: "draft" }) });
    expect(hidden).toContain("despre proprietatea dumneavoastră");
    expect(hidden).not.toMatch(/http|\/oferta\//);
  });
});
