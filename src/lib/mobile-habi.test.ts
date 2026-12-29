import { describe, expect, it } from "vitest";

import { habiPage, habiRoute, habiSuggestions, plainAnswer } from "./mobile-habi";

const PROPERTY = "00000000-0000-4000-8000-000000000001";
const LEAD = "00000000-0000-4000-8000-000000000002";

describe("Habi pe telefon", () => {
  it("arată aceleași sugestii ca pe site, după ecran", () => {
    expect(habiSuggestions(habiPage({ home: true })).map((s) => s.label)).toEqual(["Ce am de făcut azi?", "Lead-uri fără follow-up"]);
    expect(habiSuggestions(habiPage({ propertyId: PROPERTY })).map((s) => s.label)).toEqual(["Verifică anunțul", "Scrie descriere", "Postare pentru social media"]);
    expect(habiSuggestions(habiPage({ leadId: LEAD })).map((s) => s.label)).toEqual(["Propune răspuns", "Ce proprietăți i se potrivesc?"]);
    expect(habiSuggestions(habiPage({})).map((s) => s.label)).toEqual(["Prioritățile mele", "Clienții mei activi"]);
  });

  it("o sugestie apăsată își păstrează ruta, iar textul ei nu devine notă pentru marketing", () => {
    const page = habiPage({ propertyId: PROPERTY });
    expect(habiRoute("Verifică anunțul", page)).toEqual({ route: { kind: "listing_check" }, typed: false });
    expect(habiRoute("Scrie un titlu și o descriere pentru această proprietate.", page)).toEqual({ route: { kind: "marketing", contentType: "listing", channel: "site" }, typed: false });
  });

  it("HA2: un mesaj scris liber ajunge la același asistent, de pe orice ecran", () => {
    expect(habiRoute("Ce am de făcut azi?", habiPage({}))).toEqual({ route: { kind: "chat" }, typed: true });
    expect(habiRoute("Salut, cum merge piața?", habiPage({ leadId: LEAD }))).toEqual({ route: { kind: "chat" }, typed: true });
    expect(habiRoute("Creează un task pentru mâine", habiPage({}))).toEqual({ route: { kind: "chat" }, typed: true });
    expect(habiRoute("Fă o analiză ACP pentru HB-120", habiPage({ home: true }))).toEqual({ route: { kind: "chat" }, typed: true });
  });

  it("HA2: butonul „Ce am de făcut azi?” de pe Acasă rămâne scurtătură", () => {
    expect(habiRoute("Ce am de făcut azi?", habiPage({ home: true }))).toEqual({ route: { kind: "daily" }, typed: false });
  });

  it("legăturile către site rămân doar cu numele lor", () => {
    expect(plainAnswer("Lead-uri noi\n- [Ana Pop](/app/leads?lead=1)\n- [Bloc (nou)](/app/properties/2)")).toBe("Lead-uri noi\n- Ana Pop\n- Bloc (nou)");
    expect(plainAnswer("**Atenție**: 2 vizionări")).toBe("Atenție: 2 vizionări");
  });
});
