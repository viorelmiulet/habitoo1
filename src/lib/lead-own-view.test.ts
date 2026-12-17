// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { LEAD_LIST_DEFAULTS, leadForDetail, leadMatchesFilters, leadViewScope, leadVisibleInOwnView, type LeadFilters } from "@/lib/lead-pipeline";
import { validateListSearch } from "@/lib/list-state";
import { agencyLeadsViewKey, clearAgencyLeadsView, readAgencyLeadsView, writeAgencyLeadsView } from "@/lib/agency-leads-view";

const row = (assigned_to: string | null) => ({ name: "Ana", phone: null, email: null, assigned_to, source: null, campaign: null });

describe("LV1 — regula „lead-urile mele”", () => {
  it("al meu = asignat mie sau neasignat; al altui agent nu", () => {
    expect(leadVisibleInOwnView({ assigned_to: "admin" }, "admin")).toBe(true);
    expect(leadVisibleInOwnView({ assigned_to: null }, "admin")).toBe(true);
    expect(leadVisibleInOwnView({ assigned_to: "agent" }, "admin")).toBe(false);
    expect(leadVisibleInOwnView({ assigned_to: "agent" }, undefined)).toBe(false);
  });

  it("adminul cu comutatorul oprit vede doar ale lui, fără filtrul Agent; pornit, vede tot și poate filtra", () => {
    expect(leadViewScope({ canToggle: true, showAgency: false }, "agent")).toEqual({ ownView: true, showAgentFilter: false, agent: "all" });
    expect(leadViewScope({ canToggle: true, showAgency: true }, "agent")).toEqual({ ownView: false, showAgentFilter: true, agent: "agent" });
    // Agentului îi arată RLS oricum doar lead-urile lui: fără restrângere în plus și fără filtrul Agent.
    expect(leadViewScope({ canToggle: false, showAgency: false }, "agent")).toEqual({ ownView: false, showAgentFilter: false, agent: "all" });
  });

  it("o valoare veche `onlyMine: true` salvată nu mai ajunge în filtre și nu schimbă afișarea", () => {
    expect("onlyMine" in LEAD_LIST_DEFAULTS).toBe(false);
    const restored = validateListSearch(LEAD_LIST_DEFAULTS, { onlyMine: true, q: "ana" });
    expect(restored).toEqual({ q: "ana" });
    const filters = { ownView: false, userId: "admin", agent: "all", source: "all", campaign: "all", q: "", onlyMine: true } as LeadFilters;
    expect(leadMatchesFilters(row("agent"), filters)).toBe(true);
  });

  it("linkul direct găsește lead-ul și în afara vizualizării proprii", () => {
    const leads = [{ id: "l1", assigned_to: "admin" }, { id: "l2", assigned_to: "agent" }];
    expect(leadForDetail(leads, "l2")).toEqual(leads[1]);
    expect(leadForDetail(leads, "lipsa")).toBeNull();
    expect(leadForDetail(leads, undefined)).toBeNull();
  });
});

describe("LV1 — alegerea „Lead-urile agenției” ține doar cât sesiunea", () => {
  beforeEach(() => { clearAgencyLeadsView(); sessionStorage.clear(); localStorage.clear(); });

  it("oprit implicit, per utilizator, doar în sessionStorage și șters la deconectare", () => {
    expect(readAgencyLeadsView("u1")).toBe(false);
    writeAgencyLeadsView("u1", true);
    expect(readAgencyLeadsView("u1")).toBe(true);
    expect(readAgencyLeadsView("u2")).toBe(false);
    expect(sessionStorage.getItem(agencyLeadsViewKey("u1"))).toBe("1");
    expect(localStorage.length).toBe(0);
    clearAgencyLeadsView();
    expect(readAgencyLeadsView("u1")).toBe(false);
    expect(sessionStorage.getItem(agencyLeadsViewKey("u1"))).toBeNull();
  });
});
