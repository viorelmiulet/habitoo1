import { describe, expect, it } from "vitest";
import { publicHead } from "@/components/marketing/public-head";
import { buildStaticSitemapXml } from "@/lib/blog-discovery";
import type { PublicPartner } from "@/lib/public-partners";
import { agencyPageHead } from "./agency-head";
import { agencyPageMissing, agencyPagePath, paginationPages, PROFILE_MAX_PAGE, profilePageParam } from "./agency-seo";

type Agency = Parameters<typeof agencyPageHead>[0];
type Offers = Parameters<typeof agencyPageHead>[1];
const agency = { name: "Agenția Exemplu", slug: "agentia-exemplu", description: "Agenție de test.", metaDescription: null, logoUrl: null, city: "București", phone: null, email: null, website: null, currentAccess: true, offerCount: 60 } as unknown as Agency;
const item = (n: number) => ({ slug: `oferta-${n}`, title: `Oferta ${n}`, price: 1, currency: "EUR", transactionKind: "sale", rooms: 2, surface: 50, city: null, district: null, imageId: null });
const offers = (page: number, count: number, total = 60): Offers => ({ page, total, pages: Math.max(1, Math.ceil(total / 24)), items: Array.from({ length: count }, (_, i) => item((page - 1) * 24 + i + 1)) }) as Offers;
const robots = (head: ReturnType<typeof publicHead>) => head.meta.filter((m) => m["name"] === "robots").map((m) => m["content"]);
const canonical = (head: ReturnType<typeof publicHead>) => head.links.filter((l) => l.rel === "canonical").map((l) => l.href);
const title = (head: ReturnType<typeof publicHead>) => head.meta.find((m) => "title" in m)?.["title"];
const description = (head: ReturnType<typeof publicHead>) => head.meta.find((m) => m["name"] === "description")?.["content"];

describe("SEA4 — sitemap-pages", () => {
  it("conține /agentii, dar niciun profil de agenție", () => {
    const partners: PublicPartner[] = [{ slug: "agentia-exemplu", name: "Agenția Exemplu", logoUrl: null }, { slug: "alta-agentie", name: "Altă agenție", logoUrl: null }];
    const xml = buildStaticSitemapXml(true, [], new Date("2026-12-25T10:00:00Z"), partners);
    expect(xml).toContain("<loc>https://www.habitoo.ro/agentii</loc>");
    expect(xml).not.toMatch(/\/agentii\/[^<]/);
  });
});

describe("SEA4 — paginile /agentii/{slug}", () => {
  it("pagina 1: indexabilă, canonical fără parametru", () => {
    const head = agencyPageHead(agency, offers(1, 24));
    expect(canonical(head)).toEqual(["https://www.habitoo.ro/agentii/agentia-exemplu"]);
    expect(robots(head)).toEqual([]);
    expect(title(head)).toBe("Agenția Exemplu din București — oferte imobiliare | Habitoo");
    expect(description(head)).toBe("Agenție de test.");
    expect(agencyPagePath("agentia-exemplu", 1)).toBe("/agentii/agentia-exemplu");
  });
  it("?pagina=1 și valorile invalide înseamnă pagina 1, deci canonical fără parametru", () => {
    for (const value of [undefined, null, "", "1", 1, "abc", 0, "0", -3, "-3", Number.NaN, 0.9]) {
      expect(profilePageParam(value)).toBe(1);
      expect(agencyPagePath("agentia-exemplu", profilePageParam(value))).toBe("/agentii/agentia-exemplu");
    }
    expect([profilePageParam("2"), profilePageParam(2.7), profilePageParam("30")]).toEqual([2, 2, 30]);
  });
  it("pagina 2 cu oferte: indexabilă, canonical către ea însăși, titlu și descriere cu „pagina 2”", () => {
    const head = agencyPageHead(agency, offers(2, 24));
    expect(canonical(head)).toEqual(["https://www.habitoo.ro/agentii/agentia-exemplu?pagina=2"]);
    expect(robots(head)).toEqual([]);
    expect(title(head)).toBe("Agenția Exemplu din București — oferte imobiliare | Habitoo – pagina 2");
    expect(description(head)).toBe("Agenție de test – pagina 2");
    expect(head.meta.find((m) => m["property"] === "og:url")?.["content"]).toBe("https://www.habitoo.ro/agentii/agentia-exemplu?pagina=2");
  });
  it("o pagină peste ultima răspunde 404; pagina 1 fără oferte nu", () => {
    expect(agencyPageMissing(4, offers(4, 0, 0))).toBe(true);
    expect(agencyPageMissing(PROFILE_MAX_PAGE + 1, offers(1, 24))).toBe(true);
    expect(agencyPageMissing(3, offers(3, 12))).toBe(false);
    expect(agencyPageMissing(1, offers(1, 0, 0))).toBe(false);
  });
  it("profil fără oferte: noindex, follow", () => {
    const head = agencyPageHead({ ...agency, offerCount: 0 }, offers(1, 0, 0));
    expect(robots(head)).toEqual(["noindex, follow"]);
    expect(canonical(head)).toEqual(["https://www.habitoo.ro/agentii/agentia-exemplu"]);
  });
  it("paginile de eroare și cele private rămân noindex, nofollow", () => {
    expect(robots(publicHead({ path: "/agentii", title: "T", description: "D", noindex: true }))).toEqual(["noindex, nofollow"]);
    expect(robots(publicHead({ path: "/x", title: "T", description: "D", noindex: "follow" }))).toEqual(["noindex, follow"]);
    expect(robots(publicHead({ path: "/x", title: "T", description: "D" }))).toEqual([]);
  });
  it("numerele paginilor, cu prescurtare când sunt multe", () => {
    expect(paginationPages(1, 3)).toEqual([1, 2, 3]);
    expect(paginationPages(1, 20)).toEqual([1, 2, "…", 19, 20]);
    expect(paginationPages(10, 20)).toEqual([1, 2, "…", 9, 10, 11, "…", 19, 20]);
    expect(paginationPages(4, 20)).toEqual([1, 2, 3, 4, 5, "…", 19, 20]);
    expect(paginationPages(20, 20)).toEqual([1, 2, "…", 19, 20]);
  });
});
