import { describe, expect, it } from "vitest";
import { OG_IMAGE_URL } from "@/components/marketing/public-head";
import type { PublicOffer } from "@/lib/public-offer.functions";
import { offerHead } from "./offer-head";

const PHOTO = "https://www.habitoo.ro/api/public/sites/v1/media/11111111-1111-1111-1111-111111111111.jpg";
const offer = (images: PublicOffer["images"]) => ({
  id: "22222222-2222-2222-2222-222222222222", slug: "garsoniera-test-1", title: "Garsonieră de test", description: "Descriere de test.",
  price: 50000, currency: "EUR", transactionKind: "sale", rooms: 1, usableSurface: 38, district: "Militari", city: "București", county: "București",
  agencyName: "Agenția Exemplu", propertyType: "studio", surface: null, landSurface: null, floor: 2, reference: "HB-3006",
  agent: { agencySlug: "agentia-exemplu", fullName: null, avatarUrl: null, phone: null, phoneIsAgent: false }, images, indexable: true, canonicalUrl: null, updatedAt: "2026-12-25T10:00:00.000Z",
}) as unknown as PublicOffer;
const content = (head: ReturnType<typeof offerHead>, key: string) =>
  head.meta.filter((m) => (m["property"] ?? m["name"]) === key).map((m) => m["content"]);
const image = (id: string, width: number | null, height: number | null) => ({ id, alt: null, isPrimary: true, width, height });

describe("SEA2 — metadatele paginii /oferta/<slug>", () => {
  it("oferta cu poze are prima poză în og:image și twitter:image, o singură dată", () => {
    const head = offerHead(offer([image("11111111-1111-1111-1111-111111111111", 1600, 1200), image("33333333-3333-3333-3333-333333333333", 800, 600)]));
    expect(content(head, "og:image")).toEqual([PHOTO]);
    expect(content(head, "twitter:image")).toEqual([PHOTO]);
    expect(content(head, "og:image:alt")).toEqual(["Garsonieră de test"]);
    expect(content(head, "twitter:image:alt")).toEqual(["Garsonieră de test"]);
    expect(content(head, "og:image:width")).toEqual(["1600"]);
    expect(content(head, "og:image:height")).toEqual(["1200"]);
    expect(content(head, "og:site_name")).toEqual(["Agenția Exemplu"]);
    const ld = head.scripts[0]?.children ?? "";
    expect(ld).toContain(`"primaryImageOfPage":{"@type":"ImageObject","url":"${PHOTO}"}`);
    expect(ld).not.toContain("og-cover.jpg");
  });

  it("dimensiunile necunoscute nu sunt inventate", () => {
    const head = offerHead(offer([image("11111111-1111-1111-1111-111111111111", null, null)]));
    expect(content(head, "og:image")).toEqual([PHOTO]);
    expect(content(head, "og:image:width")).toEqual([]);
    expect(content(head, "og:image:height")).toEqual([]);
  });

  it("oferta fără poze folosește OG_IMAGE_URL", () => {
    const head = offerHead(offer([]));
    expect(content(head, "og:image")).toEqual([OG_IMAGE_URL]);
    expect(content(head, "twitter:image")).toEqual([OG_IMAGE_URL]);
    expect(content(head, "og:image:width")).toEqual(["1200"]);
    expect(content(head, "og:image:height")).toEqual(["630"]);
    expect(head.scripts[0]?.children).toContain(`"primaryImageOfPage":{"@type":"ImageObject","url":"${OG_IMAGE_URL}"}`);
  });

  it("SEA3: title, description și nodul WebPage folosesc textele construite; og:title și og:description rămân", () => {
    const head = offerHead(offer([]));
    const title = "Garsonieră de vânzare, Militari, București – 38 mp | HB-3006";
    const description = "Garsonieră de vânzare în Militari, București: 38 mp utili, etaj 2, 50.000 €. Ofertă Agenția Exemplu, ref. HB-3006.";
    expect(head.meta.find((m) => "title" in m)).toEqual({ title });
    expect(content(head, "description")).toEqual([description]);
    expect(content(head, "og:title")).toEqual(["Garsonieră de test — București | Habitoo"]);
    expect(content(head, "og:description")[0]).toMatch(/^50\.000\s(€|EUR) · .* · Militari, București$/);
    const graph = (JSON.parse(head.scripts[0]?.children ?? "{}") as { "@graph": Record<string, unknown>[] })["@graph"];
    const page = graph.find((n) => n["@type"] === "WebPage");
    expect([page?.["name"], page?.["description"]]).toEqual([title, description]);
  });
});
