import { describe, expect, it } from "vitest";

import { SIGN_IN_INACTIVE, SIGN_IN_NO_AGENCY, signInDecision } from "./mobile-sign-in";

const ORG = "11111111-1111-4111-8111-111111111111";
const active = { organization_id: ORG, is_active: true };

describe("GL1 — cine intră în aplicație după Google", () => {
  it("contul bun, cu agenție activă sau în perioada gratuită, intră", () => {
    expect(signInDecision({ profile: active, superadmin: false, org: { status: "active" } })).toEqual({ allowed: true, message: null });
    expect(signInDecision({ profile: active, superadmin: false, org: { status: "trial" } })).toEqual({ allowed: true, message: null });
  });

  it("contul Google fără agenție nu intră și primește textul cerut", () => {
    const text = "Acest cont Google nu are o agenție în Habitoo. Creează agenția pe www.habitoo.ro sau cere o invitație administratorului.";
    expect(SIGN_IN_NO_AGENCY).toBe(text);
    expect(signInDecision({ profile: null, superadmin: false, org: null })).toEqual({ allowed: false, message: text });
    expect(signInDecision({ profile: { organization_id: null, is_active: true }, superadmin: false, org: null })).toEqual({ allowed: false, message: text });
  });

  it("contul dezactivat primește același mesaj ca după intrarea cu parolă", () => {
    expect(signInDecision({ profile: { organization_id: ORG, is_active: false }, superadmin: false, org: { status: "active" } })).toEqual({ allowed: false, message: SIGN_IN_INACTIVE });
    expect(SIGN_IN_INACTIVE).toBe("Contul este dezactivat.");
  });

  it("agenția suspendată, arhivată, anulată sau expirată oprește intrarea cu propoziția CRM-ului", () => {
    const stop = (org: Parameters<typeof signInDecision>[0]["org"]) => signInDecision({ profile: active, superadmin: false, org });
    expect(stop({ status: "suspended" })).toEqual({ allowed: false, message: "Contul agenției tale este suspendat. Contactează administratorul platformei." });
    expect(stop({ status: "suspended", suspended_reason: "subscription_expired" }).message).toBe("Abonamentul agenției a expirat. Accesul este oprit, iar datele agenției sunt păstrate. Sună la 0767 941 512 pentru activare.");
    expect(stop({ status: "active", archived_at: "2026-12-01T00:00:00Z" }).allowed).toBe(false);
    expect(stop({ status: "cancelled" }).allowed).toBe(false);
    expect(stop({ status: "pending_approval" }).allowed).toBe(false);
  });

  it("superadministratorul fără agenție intră, dar unul dezactivat nu", () => {
    expect(signInDecision({ profile: { organization_id: null, is_active: true }, superadmin: true, org: null }).allowed).toBe(true);
    expect(signInDecision({ profile: { organization_id: null, is_active: false }, superadmin: true, org: null }).allowed).toBe(false);
  });
});
