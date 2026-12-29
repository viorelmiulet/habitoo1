// SA1 — administratorul de platformă în aplicația de telefon: regulile pure (texte, întrebări, notificări). Date inventate.
import { describe, expect, it } from "vitest";

import { PlatformRegistration, PlatformSubscriptionRow } from "@/lib/api-schemas/mobile-platform";
import { MobileProfile } from "@/lib/api-schemas/mobile";
import {
  notificationPlatform,
  platformFigure,
  platformLinks,
  profileRole,
  registrationAlready,
  registrationAnaf,
  subscriptionAlready,
  subscriptionWindow,
  subscriptionsForPhone,
  toMobileRegistration,
  toMobileRegistrationRow,
  toMobileSubscriptionRow,
} from "@/lib/mobile-platform";
import type { RegistrationRequestDetails } from "@/lib/registration-request-details.functions";
import { defaultSubscriptionDates } from "@/lib/subscription-requests";

const ID = "11111111-1111-4111-8111-111111111111";

function details(over: { request?: Partial<RegistrationRequestDetails["request"]>; company?: Partial<RegistrationRequestDetails["company"]>; organization?: RegistrationRequestDetails["organization"] } = {}): RegistrationRequestDetails {
  return {
    request: { id: ID, agencyName: "Agenția Probă", fullName: "Ioana Marin", email: "ioana@example.com", phone: "0722000111", requestedPlan: "pro", requestedTerm: "trial_90d", createdAt: "2026-12-28T09:00:00.000Z", status: "pending", reviewedByName: null, reviewedAt: null, rejectionReason: null, ...over.request },
    company: { legalName: "PROBA IMOBILIARE SRL", cui: "12345678", tradeRegistryNumber: "J40/100/2020", registeredAddress: "Str. Exemplului 1", city: null, county: null, postalCode: null, companyStatus: "activa", companyStatusSince: null, companyVerifiedAt: "2026-12-28T09:00:00.000Z", vatPayer: true, fullSeat: "Str. Exemplului 1, București", ...over.company },
    organization: over.organization ?? null,
    contact: { loginEmail: "ioana@example.com", provider: "email" },
  };
}

describe("rolul trimis telefonului odată cu profilul", () => {
  it("doar un „da” curat din baza de date face un administrator de platformă", () => {
    expect(profileRole(true, null)).toEqual({ isPlatformAdmin: true, hasAgency: false });
    expect(profileRole(true, ID)).toEqual({ isPlatformAdmin: true, hasAgency: true });
    for (const answer of [false, null, undefined, "true", 1, { data: true }]) expect(profileRole(answer, ID).isPlatformAdmin).toBe(false);
    expect(profileRole(false, null)).toEqual({ isPlatformAdmin: false, hasAgency: false });
  });

  it("câmpurile noi sunt opționale: un răspuns fără ele (versiune instalată, server vechi) rămâne valid", () => {
    const old = { userId: ID, name: "Ana Exemplu", email: null, agencyName: "Agenția Exemplu", isAdmin: false };
    expect(MobileProfile.parse(old)).toEqual(old);
    expect(MobileProfile.parse({ ...old, isPlatformAdmin: true, hasAgency: false }).isPlatformAdmin).toBe(true);
  });
});

describe("cereri de înscriere", () => {
  it("rândul din listă are aceleași rânduri ca pe site, cu starea ANAF", () => {
    const row = toMobileRegistrationRow({ id: ID, agency_name: "Agenția Probă", legal_name: "PROBA IMOBILIARE SRL", cui: "12345678", trade_registry_number: "J40/100/2020", full_name: "Ioana Marin", created_at: "2026-12-28T09:00:00.000Z", anaf_status: "inactiva", anaf_inactive_since: "2025-03-03", anaf_verified_at: "2026-12-27T10:00:00.000Z" });
    expect(row.company).toBe("PROBA IMOBILIARE SRL · CIF 12345678 · Reg. Com. J40/100/2020");
    expect(row.requested).toBe("Cerută pe 28 dec. 2026");
    expect(row.anaf).toMatch(/^ANAF: Inactivă din .* · verificată la /);
    expect(row.anafWarning).toBe(true);
    const plain = toMobileRegistrationRow({ id: ID, agency_name: "A", legal_name: "B", cui: "1", trade_registry_number: "J", full_name: "C", created_at: "2026-12-28T09:00:00.000Z" });
    expect(plain.anaf).toBeNull();
    expect(plain.anafWarning).toBe(false);
  });

  it("cererea în așteptare are întrebările de aprobare și de respingere; motivul e opțional, ca pe site", () => {
    const shown = PlatformRegistration.parse(toMobileRegistration(details()));
    expect(shown.statusLabel).toBe("În așteptare");
    expect(shown.resolved).toBeNull();
    expect(shown.approve?.question).toBe("Aprobi cererea agenției „Agenția Probă”?");
    expect(shown.approve?.warning).toContain("emailul de confirmare");
    expect(shown.reject).toMatchObject({ reasonRequired: false, reasonMax: 1000 });
    expect(shown.contact).toEqual({ name: "Ioana Marin", phone: "0722000111", email: "ioana@example.com" });
    expect(shown.sections.map((s) => s.title)).toEqual(["Cerere", "Firmă", "Cont"]);
    expect(shown.sections[1]?.lines).toContainEqual({ label: "CIF", value: "RO12345678" });
    expect(shown.sections[1]?.lines).toContainEqual({ label: "Sediul social", value: "Str. Exemplului 1, București" });
  });

  it("starea firmei la ANAF: activă, inactivă cu avertisment, radiată, neverificată", () => {
    expect(registrationAnaf(details().company)).toMatchObject({ label: "Activă la ANAF", tone: "good" });
    const inactive = details({ company: { companyStatus: "inactiva", companyStatusSince: "2025-03-03" } });
    expect(registrationAnaf(inactive.company)).toMatchObject({ label: "Inactivă fiscal din 3 mar. 2025", tone: "waiting" });
    expect(toMobileRegistration(inactive).approve?.warning).toContain("inactivă fiscal");
    expect(registrationAnaf(details({ company: { companyStatus: "radiata" } }).company)).toMatchObject({ label: "Radiată la ANAF", tone: "bad" });
    expect(registrationAnaf(details({ company: { companyStatus: null, companyVerifiedAt: null } }).company)).toEqual({ label: "Neverificată la ANAF", detail: null, tone: "quiet" });
  });

  it("cererea rezolvată nu mai are butoane și spune cine a rezolvat-o", () => {
    const approved = toMobileRegistration(details({ request: { status: "approved", reviewedByName: "Sorin Admin", reviewedAt: "2026-12-29T08:00:00.000Z" } }));
    expect(approved.approve).toBeNull();
    expect(approved.reject).toBeNull();
    expect(approved.resolved).toBe("Aprobată de Sorin Admin pe 29 dec. 2026.");
    const rejected = toMobileRegistration(details({ request: { status: "rejected", reviewedByName: "Sorin Admin", reviewedAt: "2026-12-29T08:00:00.000Z", rejectionReason: "Firmă radiată" } }));
    expect(rejected.resolved).toBe("Respinsă de Sorin Admin pe 29 dec. 2026. Motiv: Firmă radiată");
    expect(registrationAlready({ status: "approved", reviewedByName: "Sorin Admin", reviewedAt: "2026-12-29T08:00:00.000Z" })).toBe("Cererea a fost deja aprobată de Sorin Admin pe 29 dec. 2026. Nu s-a schimbat nimic acum.");
    expect(registrationAlready({ status: "rejected", reviewedByName: null, reviewedAt: null })).toBe("Cererea a fost deja respinsă. Nu s-a schimbat nimic acum.");
  });

  it("fără telefon și fără email, fișa nu inventează contact", () => {
    const shown = toMobileRegistration({ ...details({ request: { phone: " ", email: null } }), contact: { loginEmail: null, provider: null } });
    expect(shown.contact).toEqual({ name: "Ioana Marin", phone: null, email: null });
    expect(shown.sections.map((s) => s.title)).toEqual(["Cerere", "Firmă"]);
  });
});

describe("cereri de abonament", () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: ID, plan: "pro", term: "12m", status: "pending", note: " Trecem la zece conturi. ", requested_at: "2026-12-28T08:12:00.000Z", reviewed_at: null, rejection_reason: null, organizationName: "Agenția Probă", legacyPricePlan: null, requestedByName: "Ana Exemplu", organizations: { plan: "basic", subscription_expires_at: "2027-01-05T21:59:59.000Z" }, ...over });

  it("arată planul cerut lângă cel actual și perioada propusă de site la activare", () => {
    const shown = PlatformSubscriptionRow.parse(toMobileSubscriptionRow(row(), "2026-12-29"));
    expect(shown.requestedPlan).toBe("Pro · anual");
    expect(shown.currentPlan).toBe("Basic · expiră pe 5 ian. 2027");
    expect(shown.requester).toBe("Ana Exemplu · 28 dec. 2026, 10:12");
    expect(shown.note).toBe("Trecem la zece conturi.");
    expect(shown.approve?.question).toBe("Activezi abonamentul Pro · anual pentru „Agenția Probă”?");
    expect(shown.approve?.warning).toBe("Începe pe 29 dec. 2026 și expiră pe 29 dec. 2027. Alte date se pot alege doar pe site.");
    expect(shown.reject).toMatchObject({ reasonRequired: true, reasonLabel: "Motivul respingerii" });
  });

  it("perioada este exact cea pe care fereastra de pe site o completează singură", () => {
    for (const term of ["30d", "12m"] as const) {
      const web = defaultSubscriptionDates(term, "2026-12-29");
      expect(subscriptionWindow(term, "2026-12-29")).toMatchObject({ starts: `${web.start}T00:00:00.000Z`, expires: `${web.expires}T23:59:59.999Z` });
    }
    expect(subscriptionWindow("30d", "2026-12-29").expiryDay).toBe("28 ian. 2027");
  });

  it("cererea rezolvată nu mai are butoane; agenția fără plan cunoscut nu primește unul inventat", () => {
    const rejected = toMobileSubscriptionRow(row({ status: "rejected", reviewed_at: "2026-12-18T10:00:00.000Z", rejection_reason: "Plata nu a fost primită.", organizations: null }));
    expect(rejected.pending).toBe(false);
    expect(rejected.approve).toBeNull();
    expect(rejected.reject).toBeNull();
    expect(rejected.resolved).toBe("Respins pe 18 dec. 2026. Motiv: Plata nu a fost primită.");
    expect(rejected.currentPlan).toBe("Necunoscut");
    expect(subscriptionAlready("approved")).toBe("Cererea a fost deja activată. Nu s-a schimbat nimic acum.");
    expect(subscriptionAlready("cancelled")).toBe("Cererea a fost deja anulată de agenție. Nu s-a schimbat nimic acum.");
  });

  it("lista de pe telefon: toate cele în așteptare, apoi cele mai noi 50 rezolvate", () => {
    const rows = [{ id: "a", status: "approved" }, { id: "b", status: "pending" }, ...Array.from({ length: 60 }, (_, i) => ({ id: `r${i}`, status: "rejected" })), { id: "c", status: "pending" }];
    const shown = subscriptionsForPhone(rows);
    expect(shown.slice(0, 2).map((r) => r.id)).toEqual(["b", "c"]);
    expect(shown).toHaveLength(52);
    expect(shown[2]?.id).toBe("a");
  });
});

describe("cifre, adrese și notificări", () => {
  it("o numărătoare necitită rămâne necunoscută, nu zero", () => {
    expect(platformFigure(undefined)).toBeNull();
    expect(platformFigure(Number.NaN)).toBeNull();
    expect(platformFigure(-1)).toBeNull();
    expect(platformFigure(0)).toBe(0);
    expect(platformFigure(3)).toBe(3);
  });

  it("paginile SuperAdmin se deschid pe domeniul CRM, niciodată pe lovable.app", () => {
    const links = platformLinks("https://crm.habitoo.ro");
    expect(links).toEqual({
      agencies: "https://crm.habitoo.ro/superadmin/agencies",
      users: "https://crm.habitoo.ro/superadmin/users",
      tickets: "https://crm.habitoo.ro/superadmin/support",
      portals: "https://crm.habitoo.ro/superadmin/portals",
      stats: "https://crm.habitoo.ro/superadmin/statistici",
      web: "https://crm.habitoo.ro/superadmin",
    });
    for (const url of Object.values(links)) expect(url).not.toContain("lovable.app");
  });

  it("notificarea de administrator numește cererea ei; celelalte nu", () => {
    expect(notificationPlatform(`/superadmin/cereri-abonament?request=${ID.toUpperCase()}`)).toEqual({ kind: "subscription", id: ID });
    expect(notificationPlatform("/superadmin/cereri-abonament")).toEqual({ kind: "subscription", id: null });
    expect(notificationPlatform("/superadmin/cereri-abonament?request=nu-e-id")).toEqual({ kind: "subscription", id: null });
    expect(notificationPlatform("/superadmin/agencies#cereri-inscriere")).toEqual({ kind: "registration", id: null });
    for (const link of ["/superadmin/agencies", "/superadmin/support", "/app/leads", "/abonament", "https://example.com/superadmin/cereri-abonament", "//example.com/superadmin/cereri-abonament", null, undefined, ""]) expect(notificationPlatform(link)).toBeNull();
  });
});
