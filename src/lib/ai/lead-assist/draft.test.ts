import { describe, expect, it } from "vitest";
import { publicOfferLink } from "@/lib/marketing/offer-link";
import { buildLeadAiRequest, groundedLeadDraft, leadPropertyPhrase, validatedLeadDraft, LEAD_AI_SYSTEM, type DraftProperty } from "./schema";

const LINK = "https://www.habitoo.ro/oferta/apartament-2-camere-militari-bucuresti-hb-1528";
const base: DraftProperty = {
  title: "Apartament 2 camere Militari", transaction_kind: "sale", property_type: "apartment", price: 180000, currency: "EUR",
  rooms: 2, surface: 60, usable_surface: 57, floor: 3, city: "București", district: "Militari", balcony: true, parking: null,
  description: null, status: "active", public_link: null,
};
const withLink = { ...base, public_link: LINK };
const ONE_ROOM = /\b(?:o|1|una)\s+camer/i;
const ROBOTIC = /Anunțul este activ|Prețul afișat|înregistrat|Proprietatea are|confirm disponibilitatea/;
const publicRow = { public_slug: "apartament-2-camere-militari-bucuresti-hb-1528", publish_status: "published", status: "active", deleted_at: null, archived_at: null, agencyHidden: false };

describe("linkul public al ofertei", () => {
  it("apare doar pentru oferte publice cu slug", () => {
    expect(publicOfferLink(publicRow)).toBe(LINK);
    expect(publicOfferLink({ ...publicRow, public_slug: null })).toBeNull();
    expect(publicOfferLink({ ...publicRow, publish_status: "draft" })).toBeNull();
    expect(publicOfferLink({ ...publicRow, status: "sold" })).toBeNull();
    expect(publicOfferLink({ ...publicRow, deleted_at: "2026-12-01" })).toBeNull();
    expect(publicOfferLink({ ...publicRow, archived_at: "2026-12-01" })).toBeNull();
    expect(publicOfferLink({ ...publicRow, agencyHidden: true })).toBeNull();
    expect(publicOfferLink(null)).toBeNull();
  });
  it("nu se construiește niciodată cu UUID", () => {
    expect(publicOfferLink({ ...publicRow, public_slug: "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b" })).toBeNull();
  });
});

describe("denumirea proprietății", () => {
  it("garsonieră și apartament cu 1 cameră → „garsoniera”, niciodată „o cameră”", () => {
    for (const p of [{ ...base, property_type: "studio", rooms: 1 }, { ...base, property_type: "studio", rooms: null }, { ...base, rooms: 1 }]) {
      expect(leadPropertyPhrase(p)).toBe("garsoniera din Militari");
      expect(groundedLeadDraft(p)).toContain("pentru garsoniera din Militari");
      expect(groundedLeadDraft(p)).not.toMatch(ONE_ROOM);
      expect(buildLeadAiRequest({ message: "Bună", property: p, history: [] }).messages[0]!.content).not.toMatch(/"camere":1/);
    }
  });
  it("apartament, casă, vilă, teren, spațiu comercial și birou sunt denumite corect", () => {
    expect(leadPropertyPhrase(base)).toBe("apartamentul cu 2 camere din Militari");
    expect(leadPropertyPhrase({ ...base, rooms: null, district: null, city: null })).toBe("apartamentul");
    expect(leadPropertyPhrase({ ...base, property_type: "house", rooms: 4, district: null, city: "Chiajna" })).toBe("casa din Chiajna");
    expect(leadPropertyPhrase({ ...base, property_type: "villa", rooms: 6, district: null })).toBe("vila din București");
    expect(leadPropertyPhrase({ ...base, property_type: "land", rooms: 1, surface: null, land_surface: 500, district: null, city: "Chiajna" })).toBe("terenul de 500 mp din Chiajna");
    expect(leadPropertyPhrase({ ...base, property_type: "land", rooms: null, surface: null, district: null, city: null })).toBe("terenul");
    expect(leadPropertyPhrase({ ...base, property_type: "commercial", district: null, city: null })).toBe("spațiul comercial");
    expect(leadPropertyPhrase({ ...base, property_type: "office", district: null, city: null })).toBe("biroul");
  });
});

describe("răspunsul determinist", () => {
  it("cu link: exact stilul cerut, linkul o singură dată", () => {
    expect(groundedLeadDraft(withLink)).toBe(`Bună ziua, ne-ați contactat pentru această ofertă ${LINK}. Cu ce informații vă putem ajuta?`);
  });
  it("fără link: descriere scurtă reală, fără frazele vechi și fără detalii nesolicitate", () => {
    const draft = groundedLeadDraft(base);
    expect(draft).toBe("Bună ziua, ne-ați contactat pentru apartamentul cu 2 camere din Militari. Cu ce informații vă putem ajuta?");
    expect(draft).not.toMatch(ROBOTIC);
    expect(draft).not.toContain("180"); expect(draft).not.toContain("57"); expect(draft).not.toContain("http");
    expect(groundedLeadDraft(null)).toBe("Bună ziua, vă mulțumim pentru mesaj. Cu ce informații vă putem ajuta?");
  });
  it("ofertă inactivă: fără link și cu mesajul de indisponibilitate", () => {
    for (const status of ["sold", "rented", "archived"]) {
      const draft = groundedLeadDraft({ ...withLink, status });
      expect(draft).not.toContain("http");
      expect(draft).toContain("pentru apartamentul cu 2 camere din Militari");
      expect(draft).toContain("nu mai este disponibilă, dar vă putem trimite oferte asemănătoare. Ce căutați exact?");
      expect(validatedLeadDraft("Bună ziua, ne-ați contactat pentru această ofertă {LINK}. Cu ce vă putem ajuta?", { ...withLink, status })).toBeNull();
    }
  });
});

describe("ciorna modelului", () => {
  it("marcajul devine linkul real, o singură dată", () => {
    const out = validatedLeadDraft("Bună ziua, vă mulțumim pentru mesaj legat de oferta {LINK}. Ce detalii v-ar fi de folos?", withLink, "Bună, mă interesează");
    expect(out).toBe(`Bună ziua, vă mulțumim pentru mesaj legat de oferta ${LINK}. Ce detalii v-ar fi de folos?`);
    const twice = validatedLeadDraft("Bună ziua, ne-ați contactat pentru oferta {LINK}. O găsiți aici {LINK}. Cu ce vă putem ajuta?", withLink);
    expect(twice!.split(LINK).length - 1).toBe(1);
  });
  it("URL-urile inventate de model sunt eliminate", () => {
    const out = validatedLeadDraft("Bună ziua, ne-ați contactat pentru oferta {LINK}. Mai multe pe https://exemplu.ro/oferta/3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b și www.altsite.com/x. Cu ce vă putem ajuta?", withLink);
    expect(out).toContain(LINK);
    expect(out).not.toMatch(/exemplu|altsite|3f2b8c1e/);
    expect(out!.match(/https?:\/\//g)).toHaveLength(1);
  });
  it("link disponibil dar nefolosit, sau marcaj fără link → fallback", () => {
    expect(validatedLeadDraft("Bună ziua, vă mulțumim pentru mesaj. Cu ce vă putem ajuta?", withLink)).toBeNull();
    expect(validatedLeadDraft("Bună ziua, ne-ați contactat pentru oferta {LINK}. Cu ce vă putem ajuta?", base)).toBeNull();
  });
  it("răspuns scurt la o întrebare concretă, doar din date", () => {
    const ok = "Bună ziua, ne-ați contactat pentru apartamentul cu 2 camere din Militari. Prețul este 180.000 €. Cu ce alte informații vă putem ajuta?";
    expect(validatedLeadDraft(ok, base, "Cât costă?")).toBe(ok);
  });
  it("cifră, adresă, dată sau disponibilitate inventată → fallback", () => {
    const start = "Bună ziua, ne-ați contactat pentru apartamentul din Militari.";
    for (const bad of [
      `${start} Prețul este 150.000 €. Cu ce vă putem ajuta?`,
      `${start} Are 3 camere. Cu ce vă putem ajuta?`,
      `${start} Se află pe Strada Lujerului nr. 2. Cu ce vă putem ajuta?`,
      `${start} Putem stabili o vizionare sâmbătă?`,
      `${start} Vă convine mâine la 11:00?`,
      `${start} Este disponibil imediat. Cu ce vă putem ajuta?`,
      `${start} Proprietatea are 2 camere. Cu ce vă putem ajuta?`,
      `${start} Anunțul este activ în Habitoo. Cu ce vă putem ajuta?`,
      `${start} Vă stăm la dispoziție.`,
    ]) {
      expect(validatedLeadDraft(bad, base, "Bună, mă interesează"), bad).toBeNull();
    }
    expect(validatedLeadDraft(`${start} Putem stabili o vizionare sâmbătă?`, base, "Se poate vizionare sâmbătă?")).not.toBeNull();
  });
  it("garsoniera nu e numită „o cameră” sau „apartament”", () => {
    const studio = { ...base, rooms: 1 };
    expect(validatedLeadDraft("Bună ziua, ne-ați contactat pentru apartamentul cu o cameră din Militari. Cu ce vă putem ajuta?", studio)).toBeNull();
    expect(validatedLeadDraft("Bună ziua, ne-ați contactat pentru oferta cu 1 camere. Cu ce vă putem ajuta?", studio)).toBeNull();
    expect(validatedLeadDraft("Bună ziua, ne-ați contactat pentru garsoniera din Militari. Cu ce vă putem ajuta?", studio)).not.toBeNull();
  });
  it("cererea către model nu mai conține propoziții fixe; schema JSON rămâne", () => {
    const content = buildLeadAiRequest({ message: "Bună", property: withLink, history: [] }).messages[0]!.content;
    expect(content).not.toMatch(/lista verificată|Prețul afișat|Proprietatea are/);
    expect(content).toContain('"link_public":true'); expect(content).not.toContain(LINK);
    expect(content).toContain('"pret":"180.000 €"'); expect(content).toContain('"suprafata":"57 mp"');
    expect(LEAD_AI_SYSTEM).toContain('"intent":"viewing"|"question"|"negotiation"|"other"');
    expect(LEAD_AI_SYSTEM).toContain("{LINK}");
  });
});
