// SA1 — operațiile de administrator chemate de telefon: rolul vine din baza de date, refuzul vine înaintea oricărei citiri,
// o cerere se rezolvă o singură dată. Nucleele site-ului sunt simulate: nicio cerere, agenție sau adresă reală, niciun email.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformDecisionInput } from "@/lib/api-schemas/mobile-platform";
import type { RegistrationRequestDetails } from "@/lib/registration-request-details.functions";

const ID = "22222222-2222-4222-8222-222222222222";

const cores = vi.hoisted(() => ({
  approve: vi.fn(),
  details: vi.fn(),
  listSubscriptions: vi.fn(),
  resolveSubscription: vi.fn(),
  counts: vi.fn(),
  email: vi.fn(),
}));
vi.mock("@/lib/registration-approval.server", () => ({ approveRegistrationCore: cores.approve }));
vi.mock("@/lib/registration-request-details.server", () => ({ registrationRequestDetailsCore: cores.details }));
vi.mock("@/lib/subscription-requests.server", () => ({ listSubscriptionRequestsCore: cores.listSubscriptions, resolveSubscriptionRequestCore: cores.resolveSubscription }));
vi.mock("@/lib/platform-counts.server", () => ({ readPlatformCounts: cores.counts }));
// Dacă vreo cale ar ajunge la trimiterea de emailuri, testul o vede și pică.
vi.mock("@lovable.dev/email-js", () => ({ sendLovableEmail: cores.email }));

import { mobilePlatformHome, mobileRegistration, mobileRegistrationDecide, mobileRegistrations, mobileSubscriptionDecide, mobileSubscriptions } from "@/lib/mobile-platform.server";

type Account = "superadmin fără agenție" | "superadmin cu agenție" | "administrator de agenție" | "agent" | "cont fără drepturi";
/** Ce răspunde baza de date la `is_superadmin()` pentru fiecare cont; agenția nu contează, doar rolul. */
const ROLE: Record<Account, { data: unknown; error: { message: string } | null }> = {
  "superadmin fără agenție": { data: true, error: null },
  "superadmin cu agenție": { data: true, error: null },
  "administrator de agenție": { data: false, error: null },
  agent: { data: false, error: null },
  "cont fără drepturi": { data: null, error: { message: "permission denied" } },
};

function fakeDb(account: Account, rows: unknown[] = []) {
  const rpc = vi.fn(async (name: string, _args?: unknown) => (name === "is_superadmin" ? ROLE[account] : { data: null, error: null }));
  const query = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: rows, error: null }) };
  const from = vi.fn(() => query);
  return { db: { rpc, from } as never, rpc, from };
}

function details(status = "pending", extra: Partial<RegistrationRequestDetails["request"]> = {}): RegistrationRequestDetails {
  return {
    request: { id: ID, agencyName: "Agenția Probă", fullName: "Ioana Marin", email: "ioana@example.com", phone: "0722000111", requestedPlan: "pro", requestedTerm: "trial_90d", createdAt: "2026-12-28T09:00:00.000Z", status, reviewedByName: null, reviewedAt: null, rejectionReason: null, ...extra },
    company: { legalName: "PROBA IMOBILIARE SRL", cui: "12345678", tradeRegistryNumber: "J40/100/2020", registeredAddress: null, city: null, county: null, postalCode: null, companyStatus: "activa", companyStatusSince: null, companyVerifiedAt: "2026-12-28T09:00:00.000Z", vatPayer: true, fullSeat: null },
    organization: null,
    contact: { loginEmail: "ioana@example.com", provider: "email" },
  };
}
const subscription = (status = "pending") => ({ id: ID, plan: "pro", term: "12m", status, note: null, requested_at: "2026-12-28T08:12:00.000Z", reviewed_at: null, rejection_reason: null, organizationName: "Agenția Probă", legacyPricePlan: null, requestedByName: "Ana Exemplu", organizations: { plan: "basic", subscription_expires_at: null } });

beforeEach(() => {
  for (const fn of Object.values(cores)) fn.mockReset();
  cores.counts.mockResolvedValue({ registrations: 3, subscriptions: 2, tickets: 5 });
  cores.details.mockResolvedValue(details());
  cores.approve.mockResolvedValue({ ok: true, organizationId: null, emailSent: true });
  cores.listSubscriptions.mockResolvedValue([subscription()]);
  cores.resolveSubscription.mockResolvedValue({ ok: true });
});

describe("refuzul pe server", () => {
  const calls = (db: never) => [
    () => mobilePlatformHome(db, "https://crm.habitoo.ro"),
    () => mobileRegistrations(db),
    () => mobileRegistration(db, { id: ID }),
    () => mobileRegistrationDecide(db, "u", { id: ID, decision: "approve" }),
    () => mobileRegistrationDecide(db, "u", { id: ID, decision: "reject", reason: "x" }),
    () => mobileSubscriptions(db),
    () => mobileSubscriptionDecide(db, "u", { id: ID, decision: "approve" }),
    () => mobileSubscriptionDecide(db, "u", { id: ID, decision: "reject", reason: "x" }),
  ];

  for (const account of ["administrator de agenție", "agent", "cont fără drepturi"] as const) {
    it(`${account}: fiecare operație este refuzată înainte de orice citire sau acțiune`, async () => {
      const { db, rpc, from } = fakeDb(account);
      for (const call of calls(db)) await expect(call()).rejects.toMatchObject({ status: 403, message: "Acces rezervat administratorului platformei." });
      expect(from).not.toHaveBeenCalled();
      expect(rpc.mock.calls.every(([name]) => name === "is_superadmin")).toBe(true);
      for (const fn of Object.values(cores)) expect(fn).not.toHaveBeenCalled();
    });
  }

  for (const account of ["superadmin fără agenție", "superadmin cu agenție"] as const) {
    it(`${account}: vede cifrele și cererile, indiferent de agenție`, async () => {
      const { db } = fakeDb(account, [{ id: ID, agency_name: "Agenția Probă", legal_name: "PROBA SRL", cui: "1", trade_registry_number: "J1", full_name: "Ioana Marin", created_at: "2026-12-28T09:00:00.000Z" }]);
      const home = await mobilePlatformHome(db, "https://crm.habitoo.ro");
      expect(home).toMatchObject({ registrations: 3, subscriptions: 2, tickets: 5 });
      expect(home.links.web).toBe("https://crm.habitoo.ro/superadmin");
      expect((await mobileRegistrations(db)).requests.map((r) => r.agencyName)).toEqual(["Agenția Probă"]);
      expect((await mobileRegistration(db, { id: ID })).approve).not.toBeNull();
      expect((await mobileSubscriptions(db)).pending).toBe(1);
    });
  }

  it("rolul nu poate fi trimis de telefon: câmpurile în plus din cerere sunt aruncate", () => {
    const sent = PlatformDecisionInput.parse({ id: ID, decision: "approve", isSuperadmin: true, isPlatformAdmin: true, role: "superadmin" });
    expect(sent).toEqual({ id: ID, decision: "approve" });
  });

  it("o numărătoare care nu a putut fi citită ajunge necunoscută, nu zero", async () => {
    cores.counts.mockResolvedValue({ subscriptions: 2 });
    const { db } = fakeDb("superadmin fără agenție");
    expect(await mobilePlatformHome(db, "https://crm.habitoo.ro")).toMatchObject({ registrations: null, subscriptions: 2, tickets: null });
  });
});

describe("aprobarea și respingerea cererilor de înscriere", () => {
  it("aprobă prin nucleul site-ului, o singură dată", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.details.mockResolvedValueOnce(details()).mockResolvedValueOnce(details("approved", { reviewedByName: "Sorin Admin", reviewedAt: "2026-12-29T08:00:00.000Z" }));
    const result = await mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "approve" });
    expect(cores.approve).toHaveBeenCalledTimes(1);
    expect(cores.approve.mock.calls[0]?.[0]).toMatchObject({ userId: "admin-1" });
    expect(cores.approve.mock.calls[0]?.[1]).toEqual({ requestId: ID });
    expect(result.done).toBe(true);
    expect(result.message).toBe("Cererea a fost aprobată. Agenția a fost creată, iar solicitantul a primit emailul de confirmare.");
    expect(result.request.approve).toBeNull();
    expect(cores.email).not.toHaveBeenCalled();
  });

  it("aprobare dublă: a doua apăsare nu mai cheamă nimic și spune cine a rezolvat cererea", async () => {
    const { db, rpc } = fakeDb("superadmin cu agenție");
    cores.details.mockResolvedValue(details("approved", { reviewedByName: "Sorin Admin", reviewedAt: "2026-12-29T08:00:00.000Z" }));
    const again = await mobileRegistrationDecide(db, "admin-2", { id: ID, decision: "approve" });
    expect(again.done).toBe(false);
    expect(again.message).toBe("Cererea a fost deja aprobată de Sorin Admin pe 29 dec. 2026. Nu s-a schimbat nimic acum.");
    expect(cores.approve).not.toHaveBeenCalled();
    const reject = await mobileRegistrationDecide(db, "admin-2", { id: ID, decision: "reject", reason: "prea târziu" });
    expect(reject.done).toBe(false);
    expect(rpc.mock.calls.some(([name]) => name === "reject_registration_request")).toBe(false);
  });

  it("două aprobări în același timp: baza de date o refuză pe a doua, iar telefonul află că altcineva a fost mai rapid", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.details.mockResolvedValueOnce(details()).mockResolvedValue(details("approved", { reviewedByName: "Alt Admin", reviewedAt: "2026-12-29T08:00:00.000Z" }));
    cores.approve.mockRejectedValue(new Error("Cererea a fost deja analizată."));
    const result = await mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "approve" });
    expect(result).toMatchObject({ done: false, message: "Cererea a fost deja aprobată de Alt Admin pe 29 dec. 2026. Nu s-a schimbat nimic acum." });
  });

  it("un refuz al regulilor (cererea rămâne în așteptare) ajunge cu propoziția lui; o eroare tehnică nu", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.approve.mockRejectedValueOnce(new Error("Utilizatorul aparține deja unei agenții."));
    await expect(mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "approve" })).rejects.toMatchObject({ status: 409, message: "Utilizatorul aparține deja unei agenții." });
    cores.approve.mockRejectedValueOnce(new Error('duplicate key value violates unique constraint "organizations_slug_key"'));
    await expect(mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "approve" })).rejects.not.toHaveProperty("status");
  });

  it("respinge prin aceeași funcție a bazei de date ca site-ul; motivul pleacă doar când a fost scris", async () => {
    const { db, rpc } = fakeDb("superadmin fără agenție");
    cores.details.mockResolvedValueOnce(details()).mockResolvedValueOnce(details("rejected", { rejectionReason: "Firmă radiată" }));
    const result = await mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "reject", reason: "  Firmă radiată " });
    expect(rpc).toHaveBeenCalledWith("reject_registration_request", { _request_id: ID, _reason: "Firmă radiată" });
    expect(result).toMatchObject({ done: true, message: "Cererea a fost respinsă." });
    expect(cores.approve).not.toHaveBeenCalled();
    cores.details.mockResolvedValueOnce(details()).mockResolvedValueOnce(details("rejected"));
    await mobileRegistrationDecide(db, "admin-1", { id: ID, decision: "reject", reason: "   " });
    expect(rpc).toHaveBeenLastCalledWith("reject_registration_request", { _request_id: ID });
  });

  it("o cerere care nu există răspunde 404", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.details.mockRejectedValue(new Error("Cererea nu a fost găsită."));
    await expect(mobileRegistration(db, { id: ID })).rejects.toMatchObject({ status: 404 });
  });
});

describe("activarea și respingerea cererilor de abonament", () => {
  it("activează prin nucleul site-ului, cu perioada pe care site-ul o propune singur", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.listSubscriptions.mockResolvedValueOnce([subscription()]).mockResolvedValueOnce([subscription("approved")]);
    const result = await mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "approve" });
    expect(cores.resolveSubscription).toHaveBeenCalledTimes(1);
    const [, userId, sent] = cores.resolveSubscription.mock.calls[0] as [unknown, string, { requestId: string; status: string; starts: string; expires: string }];
    expect(userId).toBe("admin-1");
    expect(sent).toMatchObject({ requestId: ID, status: "approved" });
    expect(sent.starts).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/);
    expect(sent.expires).toMatch(/^\d{4}-\d{2}-\d{2}T23:59:59\.999Z$/);
    expect(Date.parse(sent.expires) - Date.parse(sent.starts)).toBeGreaterThan(360 * 86_400_000);
    expect(result.done).toBe(true);
    expect(result.message).toMatch(/^Abonamentul a fost activat până pe /);
    expect(result.request.pending).toBe(false);
  });

  it("respingerea fără motiv este refuzată înainte de orice scriere; cu motiv, pleacă motivul", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    await expect(mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "reject", reason: "  " })).rejects.toMatchObject({ status: 400, message: "Completează motivul respingerii." });
    expect(cores.resolveSubscription).not.toHaveBeenCalled();
    cores.listSubscriptions.mockResolvedValueOnce([subscription()]).mockResolvedValueOnce([subscription("rejected")]);
    const result = await mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "reject", reason: "Plata nu a fost primită." });
    expect(cores.resolveSubscription.mock.calls[0]?.[2]).toEqual({ requestId: ID, status: "rejected", reason: "Plata nu a fost primită." });
    expect(result).toMatchObject({ done: true, message: "Cererea a fost respinsă." });
  });

  it("activare dublă: cererea deja rezolvată nu se mai trimite, iar răspunsul o spune", async () => {
    const { db } = fakeDb("superadmin cu agenție");
    cores.listSubscriptions.mockResolvedValue([subscription("approved")]);
    const again = await mobileSubscriptionDecide(db, "admin-2", { id: ID, decision: "approve" });
    expect(again).toMatchObject({ done: false, message: "Cererea a fost deja activată. Nu s-a schimbat nimic acum." });
    expect(cores.resolveSubscription).not.toHaveBeenCalled();
  });

  it("două activări în același timp și un refuz al regulilor", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.listSubscriptions.mockResolvedValueOnce([subscription()]).mockResolvedValueOnce([subscription("approved")]);
    cores.resolveSubscription.mockRejectedValueOnce(new Error("Cererea a fost deja rezolvată."));
    expect(await mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "approve" })).toMatchObject({ done: false });
    cores.listSubscriptions.mockResolvedValue([subscription()]);
    cores.resolveSubscription.mockRejectedValueOnce(new Error("Planul nu permite numărul actual de agenți activi."));
    await expect(mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "approve" })).rejects.toMatchObject({ status: 409, message: "Planul nu permite numărul actual de agenți activi." });
  });

  it("o cerere care nu e în listă răspunde 404", async () => {
    const { db } = fakeDb("superadmin fără agenție");
    cores.listSubscriptions.mockResolvedValue([]);
    await expect(mobileSubscriptionDecide(db, "admin-1", { id: ID, decision: "approve" })).rejects.toMatchObject({ status: 404 });
  });
});
