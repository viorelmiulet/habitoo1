import { describe, expect, it, vi } from "vitest";
import { mapPropertyToFeed, type PropertyRow } from "./mapper";
import { feedCommissionOption } from "./handlers.server";
import { commissionSinglePercent } from "@/lib/property-commission";

const row = (over: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111", organization_id: "org", reference: "RF-1", title: "Apartament", property_type: "apartment",
  transaction_kind: "sale", for_sale: true, for_rent: false, status: "active", price: 100000, currency: "EUR", tags: [],
  commission: null, collab_commission_percent: 40, ...over,
}) as unknown as PropertyRow;

const DEFAULTS = { default_commission_sale: "0%", default_commission_rent: "50%" };
const militari = (p: PropertyRow, agency: typeof DEFAULTS | null = DEFAULTS) => mapPropertyToFeed(p, { baseUrl: "https://crm.example", commission: { agency } });

describe("comisionul în feedul Imobiliare Militari", () => {
  it("0% propriu este valoare, nu lipsă", () => {
    const feed = militari(row({ commission: " 0% " }), null);
    expect(feed.comision_vanzare).toEqual({ text: "0%", procent: 0 });
    expect(feed.comision_inchiriere).toBeNull();
    expect(feed.comisioncumparator).toBeNull();
  });

  it("fără comision propriu: implicit 0% la vânzare și 50% la închiriere", () => {
    expect(militari(row()).comision_vanzare).toEqual({ text: "0%", procent: 0 });
    const rent = militari(row({ transaction_kind: "rent", for_sale: false, for_rent: true }));
    expect(rent.comision_inchiriere).toEqual({ text: "50%", procent: 50 });
    expect(rent.comision_vanzare).toBeNull();
    const both = militari(row({ for_rent: true }));
    expect(both.comision_vanzare).toEqual({ text: "0%", procent: 0 });
    expect(both.comision_inchiriere).toEqual({ text: "50%", procent: 50 });
  });

  it("comisionul propriu are prioritate față de implicit, pe ambele tranzacții", () => {
    const both = militari(row({ for_rent: true, commission: "2,5 % + TVA" }));
    expect(both.comision_vanzare).toEqual({ text: "2,5 % + TVA", procent: 2.5 });
    expect(both.comision_inchiriere).toEqual({ text: "2,5 % + TVA", procent: 2.5 });
  });

  it("fără comision propriu și fără implicit: null", () => {
    const feed = militari(row({ commission: "   " }), null);
    expect(feed).toHaveProperty("comision_vanzare", null);
    expect(feed).toHaveProperty("comision_inchiriere", null);
    expect(militari(row(), { default_commission_sale: "", default_commission_rent: "50%" }).comision_vanzare).toBeNull();
  });

  it("text neclar: se păstrează textul, procentul lipsește", () => {
    for (const text of ["1 chirie", "2-3%", "2% - 3%", "între 1 și 2%", "negociabil", "2% + 19% TVA", "1.000 EUR"]) {
      expect(militari(row({ commission: text }), null).comision_vanzare, text).toEqual({ text, procent: null });
    }
  });

  it("procent clar", () => {
    expect([["0%", 0], ["0", 0], ["50%", 50], ["2", 2], ["2,5 % + TVA", 2.5], ["50% din chirie", 50], ["2.5%", 2.5]].map(([t]) => commissionSinglePercent(t as string)))
      .toEqual([0, 0, 50, 2, 2.5, 50, 2.5]);
    expect(commissionSinglePercent(null)).toBeNull();
    expect(commissionSinglePercent("")).toBeNull();
  });

  it("comisionul de colaborare nu apare nicăieri", () => {
    const json = JSON.stringify(militari(row({ commission: "2%", collab_commission_percent: 37 })));
    expect(json).not.toContain("collab");
    expect(json).not.toContain("37");
  });
});

describe("celelalte feeduri nu primesc câmpurile", () => {
  const reader = (data: unknown) => {
    const maybeSingle = vi.fn(async () => ({ data, error: null }));
    const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }));
    return { db: { from }, from };
  };

  it("alt portal, token de site: fără citire și fără câmpuri", async () => {
    for (const portal of ["clickimob", "mvaimobiliare", "imobli", null]) {
      const { db, from } = reader(DEFAULTS);
      const commission = await feedCommissionOption(db, { portal, organizationId: "org" });
      expect(commission).toBeUndefined();
      expect(from).not.toHaveBeenCalled();
      const feed = mapPropertyToFeed(row({ commission: "2%" }), { baseUrl: "https://crm.example", commission });
      expect(feed).not.toHaveProperty("comision_vanzare");
      expect(feed).not.toHaveProperty("comision_inchiriere");
      expect(feed.comisioncumparator).toBeNull();
    }
  });

  it("Imobiliare Militari: implicitul agenției se citește o singură dată pe cerere", async () => {
    const { db, from } = reader(DEFAULTS);
    const commission = await feedCommissionOption(db, { portal: "imobiliaremilitari", organizationId: "org" });
    expect(from).toHaveBeenCalledTimes(1);
    expect(commission).toEqual({ agency: DEFAULTS });
    const feeds = [row(), row({ id: "22222222-2222-4222-8222-222222222222" })].map((p) => mapPropertyToFeed(p, { baseUrl: "https://crm.example", commission }));
    expect(feeds.every((f) => f.comision_vanzare?.procent === 0)).toBe(true);
    expect(from).toHaveBeenCalledTimes(1);
  });
});
