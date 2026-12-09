import { describe, expect, it } from "vitest";
import { agencyNav, agencyNavFor, withMarketDataNav } from "./AppSidebar";
import { activeNavigationPath, sidebarOpenStateKey, filterAiNavigation, AI_NAV_FEATURE } from "./sidebar-navigation";
import type { AiFeatureMap } from "@/lib/ai/features/keys";

const paths = (admin: boolean) => agencyNavFor(admin).flatMap(g => g.items.map(i => String(i.to)));
describe("meniul lateral compact", () => {
  it("păstrează ordinea celor trei secțiuni și grupurile", () => {
    expect(agencyNav.map(g => g.title ?? g.items[0]?.label)).toEqual([
      "Acasă", "Proprietăți", "Lead-uri", "Clienți", "Contracte", "Calendar", "Matching",
      "Colaborare", "Anunțuri particulari", "ACP", "Studio AI", "Floor Planner", "Comisioane", "Rapoarte", "Setări",
    ]);
    expect(agencyNav.filter(g => g.section).map(g => g.section)).toEqual(["Principal", "Organizare", "Piață și marketing", "Cont"]);
    expect(agencyNav.find(g => g.title === "Clienți")?.items.map(i => i.to)).toEqual(["/app/contacts", "/app/requests", "/app/potriviri-noi"]);
    expect(agencyNav.find(g => !g.title && g.items.some(i => i.to === "/app/contracts"))?.items.map(i => i.to)).toEqual(["/app/contracts"]);
    expect(agencyNav.find(g => g.title === "Calendar")?.items.map(i => i.to)).toEqual(["/app/calendar", "/app/activities"]);
    expect(agencyNav.find(g => g.title === "Rapoarte")?.items.map(i => i.to)).toEqual(["/app/reports", "/app/goals"]);
  });
  it("agentul nu vede administrarea agenției sau abonamentul", () => {
    expect(paths(false)).not.toContain("/app/team");
    expect(paths(false)).not.toContain("/abonament");
    expect(agencyNavFor(false).flatMap(g => g.items).find(i => i.to === "/app/settings")?.label).toBe("Profilul meu");
    expect(agencyNavFor(false).flatMap(g => g.items).map(i => i.label)).not.toContain("Setări agenție");
  });
  it("administratorul vede Agenți, Setări agenție și Alege abonamentul", () => {
    expect(paths(true)).toContain("/app/team");
    expect(paths(true)).toContain("/abonament");
    expect(agencyNavFor(true).flatMap(g => g.items).find(i => i.to === "/app/settings")?.label).toBe("Setări agenție");
  });
  it("meniul nu mai are grupul „Asistent AI”, dar are „Studio AI” ca element separat", () => {
    expect(agencyNav.some(g => g.title === "Asistent AI")).toBe(false);
    const all = agencyNav.flatMap(g => g.items.map(i => String(i.to)));
    for (const path of ["/app/ai", "/app/ai-crm", "/app/ai-manager", "/app/ai-marketing"]) expect(all).not.toContain(path);
    const studio = agencyNav.find(g => g.items.some(i => i.to === "/app/ai-media"));
    expect(studio?.title).toBeUndefined();
    expect(studio?.items.map(i => i.label)).toEqual(["Studio AI"]);
    const index = agencyNav.indexOf(studio!);
    expect(agencyNav[index - 1]?.title).toBe("ACP");
    expect(agencyNav[index + 1]?.items.map(i => i.label)).toEqual(["Floor Planner"]);
    expect(agencyNav[index + 2]?.section).toBe("Cont");
  });
  it("Studio AI urmează comutatorul lui, nu pe cel al asistentului", () => {
    const has = (features: Partial<AiFeatureMap>) => filterAiNavigation(agencyNav, features as AiFeatureMap).flatMap(g => g.items.map(i => String(i.to))).includes("/app/ai-media");
    expect(has({})).toBe(false);
    expect(has({ ai_assistant: true })).toBe(false);
    expect(has({ ai_media: true })).toBe(true);
    expect(AI_NAV_FEATURE).toEqual({ "/app/ai-media": "ai_media", "/app/floor-planner": "ai_floor_planner" });
  });
  it("„Floor Planner” stă imediat sub „Studio AI”, pentru agenți și administratori, și urmează comutatorul lui", () => {
    for (const admin of [true, false]) {
      const labels = agencyNavFor(admin).flatMap(g => g.items.map(i => i.label));
      expect(labels[labels.indexOf("Studio AI") + 1]).toBe("Floor Planner");
      expect(agencyNavFor(admin).flatMap(g => g.items).find(i => i.label === "Floor Planner")?.to).toBe("/app/floor-planner");
    }
    const visible = (features: Partial<AiFeatureMap>) => filterAiNavigation(agencyNav, features as AiFeatureMap).flatMap(g => g.items.map(i => i.label));
    expect(visible({ ai_media: true, ai_floor_planner: true })).toContain("Floor Planner");
    expect(visible({ ai_media: true, ai_floor_planner: false })).not.toContain("Floor Planner");
    expect(visible({ ai_media: true, ai_floor_planner: false })).toContain("Studio AI");
    expect(visible({ ai_media: false, ai_floor_planner: true })).toContain("Floor Planner");
    expect(visible({ ai_assistant: true })).not.toContain("Floor Planner");
  });
  it("Date piață rămâne numai pentru SuperAdmin", () => {
    expect(withMarketDataNav(agencyNav, false).flatMap(g => g.items).map(i => i.to)).not.toContain("/app/acp/date-piata");
    expect(withMarketDataNav(agencyNav, true).find(g => g.title === "ACP")?.items.map(i => i.to)).toContain("/app/acp/date-piata");
  });
  it("alege o singură pagină activă și păstrează starea per utilizator", () => {
    expect(activeNavigationPath("/app/properties/new", agencyNav)).toBe("/app/properties/new");
    expect(activeNavigationPath("/app/acp", agencyNav)).toBe("/app/acp");
    expect(sidebarOpenStateKey("user-a")).toBe("habitoo.sidebar.groups.user-a");
    expect(sidebarOpenStateKey("user-a")).not.toBe(sidebarOpenStateKey("user-b"));
  });
  it("„WhatsApp” apare sub „Acasă” pentru orice rol", () => {
    for (const admin of [true, false]) {
      const first = agencyNavFor(admin)[0];
      expect(first?.items.map(i => [i.label, i.to])).toEqual([["Acasă", "/app"], ["WhatsApp", "/app/whatsapp"]]);
    }
  });
});
