import { describe, expect, it } from "vitest";

import { LeadStage, LeadSummary, ListLeadsInput, ListLeadsOutput } from "@/lib/api-schemas/mobile";

const lead = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Client Exemplu",
  phone: null,
  wants: "",
  source: "",
  stage: "new" as const,
  createdAt: "2026-12-23T08:15:00.000Z",
  propertyId: null,
  propertyTitle: null,
};

describe("listMobileLeads", () => {
  it("acceptă doar etapele cunoscute, iar etapa e opțională", () => {
    for (const stage of LeadStage.options) expect(ListLeadsInput.parse({ stage })).toEqual({ stage });
    expect(ListLeadsInput.parse({})).toEqual({});
    expect(ListLeadsInput.parse({ offset: 60, stage: "viewing" })).toEqual({ offset: 60, stage: "viewing" });
    expect(ListLeadsInput.safeParse({ stage: "archived" }).success).toBe(false);
    expect(ListLeadsInput.safeParse({ stage: "" }).success).toBe(false);
  });

  it("textul căutat e opțional, tăiat de spații și de cel mult 100 de caractere", () => {
    expect(ListLeadsInput.parse({})).not.toHaveProperty("q");
    expect(ListLeadsInput.parse({ q: "  Popescu  " })).toEqual({ q: "Popescu" });
    expect(ListLeadsInput.parse({ q: "   " })).toEqual({ q: "" });
    expect(ListLeadsInput.parse({ q: "a".repeat(100), stage: "new", offset: 60 })).toEqual({ q: "a".repeat(100), stage: "new", offset: 60 });
    expect(ListLeadsInput.safeParse({ q: "a".repeat(101) }).success).toBe(false);
    expect(ListLeadsInput.safeParse({ q: 42 }).success).toBe(false);
  });

  it("numărătorile pe etape pot lipsi, pot fi goale sau parțiale", () => {
    expect(ListLeadsOutput.parse({ leads: [], hasMore: false, stageCounts: null }).stageCounts).toBeNull();
    expect(ListLeadsOutput.parse({ leads: [], hasMore: false, stageCounts: {} }).stageCounts).toEqual({});
    expect(ListLeadsOutput.parse({ leads: [], hasMore: true, stageCounts: { new: 3, won: 0 } }).stageCounts).toEqual({ new: 3, won: 0 });
    expect(ListLeadsOutput.safeParse({ leads: [], hasMore: false }).success).toBe(false);
    expect(ListLeadsOutput.safeParse({ leads: [], hasMore: false, stageCounts: { new: "3" } }).success).toBe(false);
  });

  it("titlul proprietății poate fi null, iar câmpurile vechi rămân", () => {
    expect(LeadSummary.parse(lead).propertyTitle).toBeNull();
    expect(LeadSummary.parse({ ...lead, propertyId: "22222222-2222-4222-8222-222222222222", propertyTitle: "Apartament 2 camere" }).propertyTitle).toBe("Apartament 2 camere");
    const { propertyTitle: _omitted, ...old } = lead;
    expect(LeadSummary.safeParse(old).success).toBe(false);
    expect(Object.keys(LeadSummary.shape).slice(0, 8)).toEqual(["id", "name", "phone", "wants", "source", "stage", "createdAt", "propertyId"]);
    expect(ListLeadsOutput.parse({ leads: [lead], hasMore: false, stageCounts: null }).leads).toHaveLength(1);
  });
});
