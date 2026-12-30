// SA2 — operațiile de administrator chemate de telefon pentru agenții, utilizatori, tichete, activări și statistici.
// Rolul vine din baza de date, refuzul vine înaintea oricărei citiri, o acțiune se face o singură dată. Baza de date și
// nucleele site-ului sunt simulate: nicio agenție, cerere sau tichet real, niciun email și nicio notificare reală.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";

import * as schemas from "@/lib/api-schemas/mobile-platform-admin";

const ID = "55555555-5555-4555-8555-555555555555";
const ME = "66666666-6666-4666-8666-666666666666";
const REQUEST = "77777777-7777-4777-8777-777777777777";

const cores = vi.hoisted(() => ({
  listUsers: vi.fn(),
  setUserActive: vi.fn(),
  impersonation: vi.fn(),
  listTickets: vi.fn(),
  getTicket: vi.fn(),
  staffReply: vi.fn(),
  setTicketStatus: vi.fn(),
  listPortals: vi.fn(),
  resolvePortal: vi.fn(),
  activatePortal: vi.fn(),
  overview: vi.fn(),
  dashboard: vi.fn(),
  email: vi.fn(),
}));
vi.mock("@/lib/superadmin-users.server", () => ({ listPlatformUsersCore: cores.listUsers, setPlatformUserActiveCore: cores.setUserActive }));
vi.mock("@/lib/impersonation.functions", () => ({ assertNoActiveImpersonation: cores.impersonation }));
vi.mock("@/lib/support.server", () => ({ listAllTicketsCore: cores.listTickets, getTicketCore: cores.getTicket, staffReplyCore: cores.staffReply, setTicketStatusCore: cores.setTicketStatus }));
vi.mock("@/lib/portal-activation-requests.server", () => ({ listPortalActivationRequestsCore: cores.listPortals, resolvePortalActivationRequestCore: cores.resolvePortal }));
vi.mock("@/lib/portals.functions", () => ({ applyPortalActivationForOrg: cores.activatePortal }));
vi.mock("@/lib/superadmin-agency-overview.server", () => ({ agencyOverviewCore: cores.overview }));
vi.mock("@/lib/superadmin-dashboard.server", () => ({ superadminWeekAndTodoCore: cores.dashboard }));
// Dacă vreo cale ar ajunge la trimiterea de emailuri, testul o vede și pică.
vi.mock("@lovable.dev/email-js", () => ({ sendLovableEmail: cores.email }));

import {
  mobilePlatformAgencies,
  mobilePlatformAgency,
  mobilePlatformAgencyChange,
  mobilePlatformPortalDecide,
  mobilePlatformPortals,
  mobilePlatformStats,
  mobilePlatformTicket,
  mobilePlatformTicketReply,
  mobilePlatformTickets,
  mobilePlatformTicketStatus,
  mobilePlatformUserActive,
  mobilePlatformUsers,
} from "@/lib/mobile-platform-admin.server";

type Account = "superadmin" | "administrator de agenție" | "agent" | "cont fără drepturi";
const ROLE: Record<Account, { data: unknown; error: { message: string } | null }> = {
  superadmin: { data: true, error: null },
  "administrator de agenție": { data: false, error: null },
  agent: { data: false, error: null },
  "cont fără drepturi": { data: null, error: { message: "permission denied" } },
};

const FUTURE = "2099-01-01T00:00:00.000Z";
function org(extra: Record<string, unknown> = {}) {
  return {
    id: ID, name: "Agenția Probă", city: "Cluj-Napoca", status: "active", plan: "basic", is_trial: false, archived_at: null, suspended_reason: null,
    subscription_term: "12m", subscription_expires_at: FUTURE, subscription_grace_until: null, legacy_price_plan: null, is_demo: false, company_status: "activa",
    legal_name: "PROBA IMOBILIARE SRL", cui: "12345678", company_vat_payer: true, registered_seat: "Str. Probei nr. 1, Cluj-Napoca, jud. Cluj", registered_address: null,
    trade_registry_number: "J12/100/2020", legal_representative: "Ana Exemplu", legal_representative_title: "Administrator", email: "contact@example.com", phone: "0722000111",
    material_address: "Str. Probei nr. 1", postal_code: "400000", created_at: "2026-03-04T09:00:00.000Z",
    ...extra,
  };
}

/** O bază de date simulată: ține o agenție, îi aplică schimbările și notează fiecare apel. */
function fakeDb(account: Account, start: Record<string, unknown> | null = org()) {
  let state = start ? { ...start } : null;
  const calls: { table: string; steps: unknown[][] }[] = [];
  const rpc = vi.fn(async (name: string, _args?: unknown) => (name === "is_superadmin" ? ROLE[account] : { data: null, error: null }));
  const from = vi.fn((table: string) => {
    const steps: unknown[][] = [];
    calls.push({ table, steps });
    let patch: Record<string, unknown> | null = null;
    const settle = () => {
      if (patch && table === "organizations" && state) state = { ...state, ...patch };
      if (steps.some(([m]) => m === "insert" || m === "update")) return { data: null, error: null };
      if (steps.some(([m, , options]) => m === "select" && (options as { head?: boolean } | undefined)?.head)) return { count: table === "profiles" ? 3 : 41, error: null };
      return { data: state ? [state] : [], error: null };
    };
    const q: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "in", "is", "or", "order", "range", "limit", "insert"]) q[method] = (...args: unknown[]) => (steps.push([method, ...args]), q);
    q["update"] = (value: Record<string, unknown>) => (steps.push(["update", value]), (patch = value), q);
    q["maybeSingle"] = async () => (table === "portal_activation_requests" ? { data: { id: REQUEST, status: "pending" }, error: null } : { data: state, error: null });
    q["then"] = (done: (value: unknown) => unknown, failed?: (reason: unknown) => unknown) => Promise.resolve(settle()).then(done, failed);
    return q;
  });
  return { db: { rpc, from } as never, rpc, from, calls, current: () => state, writes: () => calls.filter((c) => c.steps.some(([m]) => m === "update" || m === "insert")) };
}

const user = (extra: Record<string, unknown> = {}) => ({ id: ID, full_name: "Dan Probă", email: "dan@example.com", phone: null, job_title: null, avatar_url: null, is_active: true, public_profile_hidden: false, created_at: "2026-01-01T00:00:00.000Z", organization_id: "o", organization_name: "Agenția Probă", roles: ["agent"], last_sign_in_at: "2026-12-28T09:00:00.000Z", ...extra });
const ticket = (status = "open") => ({ id: ID, subject: "Nu pot publica", category: "technical", status, createdAt: "2026-12-28T09:00:00.000Z", lastMessageAt: "2026-12-28T09:00:00.000Z", lastReplyByStaff: false, createdByName: "Dan Probă", organizationId: "o", organizationName: "Agenția Probă", messageCount: 1, contextPath: null, canReply: status !== "closed", messages: [{ id: REQUEST, body: "Bună ziua", createdAt: "2026-12-28T09:00:00.000Z", isStaff: false, isInternalNote: false, senderName: "Dan Probă", mine: false }, { id: ME, body: "notiță doar pentru suport", createdAt: "2026-12-28T09:05:00.000Z", isStaff: true, isInternalNote: true, senderName: "Sorin Admin", mine: true }] });
const portalRequest = (portalId: string, status = "pending") => ({ id: REQUEST, organizationId: ID, organizationName: "Agenția Probă", portalId, portalName: "Portal de probă", status, requestedAt: "2026-12-27T10:00:00.000Z", requestedByName: "Ana Exemplu", resolvedAt: status === "pending" ? null : "2026-12-28T10:00:00.000Z", rejectionReason: null, note: null, providerNotifyRequired: false, providerNotifiedAt: null, providerNotifyError: null });
const BASE = "https://crm.example.com";

beforeEach(() => {
  for (const fn of Object.values(cores)) fn.mockReset();
  cores.listUsers.mockResolvedValue({ users: [user(), user({ id: ME, full_name: "Sorin Admin", roles: ["superadmin"], organization_id: null, organization_name: null })], organizations: [] });
  cores.setUserActive.mockResolvedValue({ ok: true });
  cores.impersonation.mockResolvedValue(undefined);
  cores.listTickets.mockResolvedValue([ticket()]);
  cores.getTicket.mockResolvedValue(ticket());
  cores.staffReply.mockResolvedValue({ ok: true, repeated: false });
  cores.setTicketStatus.mockResolvedValue({ ok: true, changed: true });
  cores.listPortals.mockResolvedValue([portalRequest("clickimob")]);
  cores.resolvePortal.mockResolvedValue({ ok: true, providerNotify: null });
  cores.activatePortal.mockResolvedValue({ ok: true, activated: true });
  cores.overview.mockResolvedValue({ agencies: [], historyByAgency: {} });
  cores.dashboard.mockResolvedValue({ week: { activeAgencies: 4, paidAgencies: 3, trialAgencies: 1, activeUsers: 9, totalUsers: 20, newProperties: 12, newPropertiesPrev: 10 }, todo: { counts: { pendingRegistrations: 1, pendingSubscriptionRequests: 2, pendingPortalActivations: 3, openTickets: 4, failingConnections: 0 } } });
});

describe("refuzul pe server pentru fiecare operație nouă", () => {
  const operations = (db: never): [string, () => Promise<unknown>][] => [
    ["listMobilePlatformAgencies", () => mobilePlatformAgencies(db, {})],
    ["getMobilePlatformAgency", () => mobilePlatformAgency(db, { id: ID })],
    ["changeMobilePlatformAgency (blocare)", () => mobilePlatformAgencyChange(db, { id: ID, action: "block" })],
    ["changeMobilePlatformAgency (deblocare)", () => mobilePlatformAgencyChange(db, { id: ID, action: "unblock" })],
    ["changeMobilePlatformAgency (plan)", () => mobilePlatformAgencyChange(db, { id: ID, action: "plan", plan: "pro" })],
    ["changeMobilePlatformAgency (prelungire)", () => mobilePlatformAgencyChange(db, { id: ID, action: "extend", term: "12m" })],
    ["listMobilePlatformUsers", () => mobilePlatformUsers(db, ME, {})],
    ["setMobilePlatformUserActive", () => mobilePlatformUserActive(db, ME, { id: ID, active: false })],
    ["listMobilePlatformTickets", () => mobilePlatformTickets(db, ME, {})],
    ["getMobilePlatformTicket", () => mobilePlatformTicket(db, ME, { id: ID })],
    ["replyMobilePlatformTicket", () => mobilePlatformTicketReply(db, ME, { id: ID, requestId: REQUEST, body: "Verificăm." })],
    ["setMobilePlatformTicketStatus", () => mobilePlatformTicketStatus(db, ME, { id: ID, status: "resolved" })],
    ["listMobilePlatformPortalRequests", () => mobilePlatformPortals(db, BASE, {})],
    ["decideMobilePlatformPortalRequest (aprobare)", () => mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" })],
    ["decideMobilePlatformPortalRequest (respingere)", () => mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "reject" })],
    ["getMobilePlatformStats", () => mobilePlatformStats(db)],
  ];

  for (const account of ["administrator de agenție", "agent", "cont fără drepturi"] as const) {
    it(`${account}: fiecare operație este refuzată înainte de orice citire sau acțiune`, async () => {
      const { db, rpc, from } = fakeDb(account);
      for (const [name, call] of operations(db)) await expect(call(), name).rejects.toMatchObject({ status: 403, message: "Acces rezervat administratorului platformei." });
      expect(from).not.toHaveBeenCalled();
      expect(rpc.mock.calls.every(([name]) => name === "is_superadmin")).toBe(true);
      for (const fn of Object.values(cores)) expect(fn).not.toHaveBeenCalled();
    });
  }

  it("rolul nu se ia din ce trimite telefonul: operațiile nu au niciun câmp de rol", () => {
    for (const schema of [schemas.PlatformAgenciesAsk, schemas.PlatformAgencyChangeAsk, schemas.PlatformUsersAsk, schemas.PlatformUserActiveAsk, schemas.PlatformTicketsAsk, schemas.PlatformTicketReplyAsk, schemas.PlatformTicketStatusAsk, schemas.PlatformPortalsAsk, schemas.PlatformPortalDecisionAsk]) {
      expect(Object.keys(schema.shape).some((key) => /role|admin|superadmin/i.test(key))).toBe(false);
    }
    // Un rol nu se poate acorda de pe telefon: singura schimbare pe un cont este activ / inactiv.
    expect(Object.keys(schemas.PlatformUserActiveAsk.shape).sort()).toEqual(["active", "id"]);
  });
});

describe("agenții", () => {
  it("filtrele și căutarea ajung la baza de date, iar lista vine pe pagini", async () => {
    const { db, calls } = fakeDb("superadmin");
    const page = await mobilePlatformAgencies(db, { filter: "blocked", search: "Cluj, (x)%", offset: 30 });
    const steps = calls[0]?.steps ?? [];
    expect(steps).toContainEqual(["range", 30, 60]);
    expect(steps).toContainEqual(["eq", "status", "suspended"]);
    expect(steps).toContainEqual(["or", "suspended_reason.is.null,suspended_reason.not.in.(subscription_expired,trial_expired)"]);
    // Semnele care ar schimba filtrul sunt scoase din textul căutat.
    expect(steps).toContainEqual(["or", "name.ilike.%Cluj x%,city.ilike.%Cluj x%"]);
    expect(page).toMatchObject({ next: null, agencies: [{ name: "Agenția Probă", plan: "Basic", state: { label: "Activă" } }] });
    expect(page.filters.map((f) => f.label)).toEqual(["Toate", "Active", "În probă", "Expirate", "Blocate"]);
    expect(() => schemas.PlatformAgencies.parse(page)).not.toThrow();
  });

  it("fișa: datele firmei, abonamentul, numărul de agenți și de anunțuri, contactul", async () => {
    const { db } = fakeDb("superadmin");
    const sheet = await mobilePlatformAgency(db, { id: ID });
    expect(sheet.figures).toEqual([{ label: "Agenți activi", value: "3" }, { label: "Anunțuri", value: "41" }]);
    expect(sheet.contact).toEqual({ name: "Ana Exemplu", phone: "0722000111", email: "contact@example.com" });
    expect(sheet.sections.map((s) => s.title)).toEqual(["Abonament", "Date firmă"]);
    expect(sheet.sections[0]?.lines.find((l) => l.label === "Perioadă")?.value).toContain("12 luni");
    expect(sheet.sections[1]?.lines.map((l) => l.label)).toEqual(expect.arrayContaining(["Denumire legală", "Sediul social", "Reg. Com.", "Reprezentant", "Email", "Telefon"]));
    expect(() => schemas.PlatformAgency.parse(sheet)).not.toThrow();
  });

  it("agenție fără abonament: „Fără termen”, se poate prelungi și bloca, nu apare ca expirată", async () => {
    const { db } = fakeDb("superadmin", org({ subscription_term: null, subscription_expires_at: null }));
    const sheet = await mobilePlatformAgency(db, { id: ID });
    expect(sheet.state.label).toBe("Activă");
    expect(sheet.sections[0]?.lines.find((l) => l.label === "Perioadă")?.value).toBe("Fără termen · Fără termen");
    expect(sheet.sections[0]?.lines.some((l) => l.label === "Valabilitate")).toBe(false);
    expect(sheet.note).toBeNull();
    expect(sheet.terms.map((t) => t.label)).toEqual(["14 zile de probă", "30 de zile de probă", "Perioadă de probă (90 de zile)", "30 de zile", "12 luni"]);
    expect(sheet.block?.question).toBe("Blochezi agenția „Agenția Probă”?");
    const list = await mobilePlatformAgencies(db, {});
    expect(list.agencies[0]?.validity).toBe("Fără termen");
  });

  it("blocare: starea devine suspendată prin funcția site-ului; a doua blocare nu mai scrie nimic", async () => {
    const { db, current, writes } = fakeDb("superadmin");
    const first = await mobilePlatformAgencyChange(db, { id: ID, action: "block" });
    expect(first).toMatchObject({ done: true, message: "Agenția a fost blocată.", agency: { state: { label: "Blocată" }, block: null } });
    expect(first.agency.unblock?.question).toBe("Deblochezi agenția „Agenția Probă”?");
    expect(current()).toMatchObject({ status: "suspended" });
    expect(writes().map((w) => w.steps.find(([m]) => m === "update"))).toEqual([["update", { status: "suspended" }]]);
    const second = await mobilePlatformAgencyChange(db, { id: ID, action: "block" });
    expect(second).toMatchObject({ done: false, message: "Agenția „Agenția Probă” era deja oprită. Nu s-a schimbat nimic acum." });
    expect(writes()).toHaveLength(1);
  });

  it("deblocare: starea revine activă; o agenție care nu era blocată nu se schimbă", async () => {
    const { db, current, writes } = fakeDb("superadmin", org({ status: "suspended" }));
    expect(await mobilePlatformAgencyChange(db, { id: ID, action: "unblock" })).toMatchObject({ done: true, message: "Agenția a fost deblocată.", agency: { state: { label: "Activă" }, unblock: null } });
    expect(current()).toMatchObject({ status: "active" });
    expect(await mobilePlatformAgencyChange(db, { id: ID, action: "unblock" })).toMatchObject({ done: false });
    expect(writes()).toHaveLength(1);
  });

  it("agenția oprită la expirare nu se deblochează: se repornește prin prelungire, cu funcția bazei de date", async () => {
    const { db, rpc, writes } = fakeDb("superadmin", org({ status: "suspended", suspended_reason: "subscription_expired", subscription_expires_at: "2026-01-01T00:00:00.000Z" }));
    const sheet = await mobilePlatformAgency(db, { id: ID });
    expect([sheet.state.label, sheet.block, sheet.unblock]).toEqual(["Expirată", null, null]);
    await expect(mobilePlatformAgencyChange(db, { id: ID, action: "unblock" })).rejects.toMatchObject({ status: 409 });
    expect(writes()).toHaveLength(0);
    expect(await mobilePlatformAgencyChange(db, { id: ID, action: "extend", term: "30d" })).toMatchObject({ done: true, message: "Termenul abonamentului a fost setat la 30 de zile." });
    expect(rpc).toHaveBeenCalledWith("set_organization_subscription", { _org: ID, _term: "30d" });
  });

  it("schimbarea planului: scrie planul și rândul din jurnal, ca pe site; același plan nu scrie nimic; Solo fără termen anual este refuzat", async () => {
    const { db, writes, current } = fakeDb("superadmin");
    expect(await mobilePlatformAgencyChange(db, { id: ID, action: "plan", plan: "basic" })).toMatchObject({ done: false, message: "Agenția „Agenția Probă” are deja planul Basic. Nu s-a schimbat nimic acum." });
    expect(writes()).toHaveLength(0);
    expect(await mobilePlatformAgencyChange(db, { id: ID, action: "plan", plan: "pro" })).toMatchObject({ done: true, message: "Planul agenției a fost salvat." });
    expect(current()).toMatchObject({ plan: "pro" });
    const audit = writes().find((w) => w.table === "audit_logs")?.steps.find(([m]) => m === "insert")?.[1];
    expect(audit).toMatchObject({ organization_id: ID, action: "organization.plan_changed", old_values: { plan: "basic" }, new_values: { plan: "pro" } });

    const monthly = fakeDb("superadmin", org({ subscription_term: "30d" }));
    await expect(mobilePlatformAgencyChange(monthly.db, { id: ID, action: "plan", plan: "solo" })).rejects.toMatchObject({ status: 409, message: "Planul Solo are numai plată anuală. Schimbă întâi termenul." });
    expect(monthly.writes()).toHaveLength(0);
    await expect(mobilePlatformAgencyChange(monthly.db, { id: ID, action: "plan", plan: "platinum" })).rejects.toMatchObject({ status: 400 });
    await expect(mobilePlatformAgencyChange(monthly.db, { id: ID, action: "extend", term: "100y" })).rejects.toMatchObject({ status: 400 });
  });

  it("o schimbare pe care baza de date nu a primit-o nu este anunțată ca reușită", async () => {
    const { db } = fakeDb("superadmin");
    // Baza de date răspunde fără eroare, dar agenția rămâne cum era.
    const frozen = { ...(db as unknown as { from: (t: string) => Record<string, (...a: unknown[]) => unknown> }) };
    const original = frozen.from;
    (db as unknown as { from: unknown }).from = (table: string) => {
      const q = original(table);
      q["update"] = () => q;
      return q;
    };
    await expect(mobilePlatformAgencyChange(db, { id: ID, action: "block" })).rejects.toMatchObject({ status: 409, message: "Agenția nu a putut fi schimbată. Încearcă din nou." });
  });

  it("agenția care nu există: 404; ștergerea nu există ca acțiune", async () => {
    const { db } = fakeDb("superadmin", null);
    await expect(mobilePlatformAgency(db, { id: ID })).rejects.toMatchObject({ status: 404, message: "Agenția nu a fost găsită." });
    expect(schemas.PlatformAgencyChangeAsk.shape.action.options).toEqual(["plan", "extend", "block", "unblock"]);
  });
});

describe("utilizatori", () => {
  it("listă cu rol, agenție și ultima intrare; căutarea; propriul cont nu se poate dezactiva", async () => {
    const { db } = fakeDb("superadmin");
    const page = await mobilePlatformUsers(db, ME, {});
    expect(page.users.map((u) => [u.name, u.role, u.agency, u.toggle?.label ?? null])).toEqual([["Dan Probă", "Agent", "Agenția Probă", "Dezactivează"], ["Sorin Admin", "Superadmin", "Fără agenție", null]]);
    expect(page.users[0]?.lastSignIn).toMatch(/^Ultima intrare: 28 dec\. 2026/);
    expect(page.users[0]?.toggle?.ask.question).toBe("Dezactivezi contul „Dan Probă” (Agenția Probă)?");
    expect((await mobilePlatformUsers(db, ME, { search: "PROBĂ" })).users.map((u) => u.name)).toEqual(["Dan Probă"]);
    expect(() => schemas.PlatformUsers.parse(page)).not.toThrow();
  });

  it("dezactivare și reactivare prin nucleul site-ului; a doua oară nu se mai cheamă nimic", async () => {
    const { db } = fakeDb("superadmin");
    expect(await mobilePlatformUserActive(db, ME, { id: ID, active: false })).toMatchObject({ done: true, message: "Contul a fost dezactivat.", user: { state: { label: "Inactiv" }, toggle: { active: true, label: "Reactivează" } } });
    expect(cores.impersonation).toHaveBeenCalledWith(ME);
    expect(cores.setUserActive).toHaveBeenCalledWith(ME, { userId: ID, isActive: false });
    cores.listUsers.mockResolvedValue({ users: [user({ is_active: false })], organizations: [] });
    expect(await mobilePlatformUserActive(db, ME, { id: ID, active: false })).toMatchObject({ done: false, message: "Contul „Dan Probă” era deja dezactivat. Nu s-a schimbat nimic acum." });
    expect(cores.setUserActive).toHaveBeenCalledTimes(1);
    expect(await mobilePlatformUserActive(db, ME, { id: ID, active: true })).toMatchObject({ done: true, message: "Contul a fost reactivat." });
  });

  it("refuzurile site-ului ajung cu propoziția lor: propriul cont, sesiune de acces în alt cont", async () => {
    const { db } = fakeDb("superadmin");
    cores.setUserActive.mockRejectedValue(new Error("Nu îți poți dezactiva propriul cont de superadmin."));
    await expect(mobilePlatformUserActive(db, ME, { id: ME, active: false })).rejects.toMatchObject({ status: 409, message: "Nu îți poți dezactiva propriul cont de superadmin." });
    cores.impersonation.mockRejectedValue(new Error("Acțiune blocată: ieși mai întâi din sesiunea de acces la contul utilizatorului."));
    await expect(mobilePlatformUserActive(db, ME, { id: ID, active: false })).rejects.toMatchObject({ status: 409 });
    cores.listUsers.mockResolvedValue({ users: [], organizations: [] });
    await expect(mobilePlatformUserActive(db, ME, { id: ID, active: false })).rejects.toMatchObject({ status: 404 });
  });
});

describe("tichete", () => {
  it("deschise și rezolvate, pe pagini, prin nucleul site-ului", async () => {
    const { db } = fakeDb("superadmin");
    const open = await mobilePlatformTickets(db, ME, { offset: 30 });
    expect(cores.listTickets).toHaveBeenLastCalledWith(expect.anything(), { status: "unresolved" }, { offset: 30, limit: 31 });
    expect(open.tickets[0]).toMatchObject({ subject: "Nu pot publica", agency: "Agenția Probă", status: { label: "Deschis" }, waiting: true });
    // Un tichet rezolvat sau unul la care suportul a răspuns ultimul nu mai „așteaptă răspuns”.
    cores.listTickets.mockResolvedValueOnce([ticket("resolved"), { ...ticket(), lastReplyByStaff: true }]);
    expect((await mobilePlatformTickets(db, ME, {})).tickets.map((t) => t.waiting)).toEqual([false, false]);
    await mobilePlatformTickets(db, ME, { filter: "resolved" });
    expect(cores.listTickets).toHaveBeenLastCalledWith(expect.anything(), { status: "done" }, { offset: 0, limit: 31 });
    cores.listTickets.mockResolvedValue(Array.from({ length: 31 }, (_, i) => ({ ...ticket(), id: `${ID.slice(0, -2)}${String(i).padStart(2, "0")}` })));
    const full = await mobilePlatformTickets(db, ME, {});
    expect([full.tickets.length, full.next]).toEqual([30, 30]);
    expect(() => schemas.PlatformTickets.parse(full)).not.toThrow();
  });

  it("conversația: notițele interne nu ajung pe telefon; stările au întrebare cu tichetul și agenția", async () => {
    const { db } = fakeDb("superadmin");
    const detail = await mobilePlatformTicket(db, ME, { id: ID });
    expect(detail.messages.map((m) => m.body)).toEqual(["Bună ziua"]);
    expect(JSON.stringify(detail)).not.toContain("notiță doar pentru suport");
    expect(detail.statuses.map((s) => [s.label, s.current, s.ask === null])).toEqual([["Deschis", true, true], ["În lucru", false, false], ["Rezolvat", false, false], ["Închis", false, false]]);
    expect(detail.statuses[2]?.ask?.question).toBe("Treci tichetul „Nu pot publica” (Agenția Probă) în starea „Rezolvat”?");
    expect(() => schemas.PlatformTicket.parse(detail)).not.toThrow();
  });

  it("răspunsul pleacă o singură dată: cheia telefonului ajunge la nucleu, care spune când mesajul exista deja", async () => {
    const { db } = fakeDb("superadmin");
    const first = await mobilePlatformTicketReply(db, ME, { id: ID, requestId: REQUEST, body: "  Verificăm acum.  " });
    expect(cores.staffReply).toHaveBeenCalledWith(expect.objectContaining({ userId: ME }), { ticketId: ID, body: "Verificăm acum.", isInternalNote: false }, { id: REQUEST });
    expect(first).toMatchObject({ message: "Răspuns trimis.", repeated: false });
    cores.staffReply.mockResolvedValue({ ok: true, repeated: true });
    expect(await mobilePlatformTicketReply(db, ME, { id: ID, requestId: REQUEST, body: "Verificăm acum." })).toMatchObject({ repeated: true });
    await expect(mobilePlatformTicketReply(db, ME, { id: ID, requestId: REQUEST, body: " a " })).rejects.toMatchObject({ status: 400 });
    await expect(mobilePlatformTicketReply(db, ME, { id: ID, requestId: REQUEST, body: "x".repeat(5001) })).rejects.toMatchObject({ status: 400 });
    expect(cores.staffReply).toHaveBeenCalledTimes(2);
  });

  it("schimbarea stării: aceeași stare nu cheamă nucleul și nu anunță pe nimeni", async () => {
    const { db } = fakeDb("superadmin");
    expect(await mobilePlatformTicketStatus(db, ME, { id: ID, status: "open" })).toMatchObject({ done: false, message: "Tichetul era deja „Deschis”. Nu s-a schimbat nimic acum." });
    expect(cores.setTicketStatus).not.toHaveBeenCalled();
    expect(await mobilePlatformTicketStatus(db, ME, { id: ID, status: "resolved" })).toMatchObject({ done: true, message: "Tichetul este acum „Rezolvat”." });
    expect(cores.setTicketStatus).toHaveBeenCalledWith(expect.objectContaining({ userId: ME }), { ticketId: ID, status: "resolved" });
    // Altcineva a schimbat-o între timp: nucleul spune că nu a schimbat nimic.
    cores.setTicketStatus.mockResolvedValue({ ok: true, changed: false });
    expect(await mobilePlatformTicketStatus(db, ME, { id: ID, status: "closed" })).toMatchObject({ done: false });
  });
});

describe("activări de portal", () => {
  it("portal fără date de conectare: aprobarea îl activează cu funcția site-ului", async () => {
    const { db } = fakeDb("superadmin");
    const list = await mobilePlatformPortals(db, BASE, {});
    expect(list.requests[0]).toMatchObject({ agencyName: "Agenția Probă", portalName: "Portal de probă", site: null, approve: { question: "Activezi Portal de probă pentru „Agenția Probă”?" } });
    cores.listPortals.mockResolvedValueOnce([portalRequest("clickimob")]).mockResolvedValueOnce([portalRequest("clickimob", "approved")]);
    const done = await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" });
    expect(cores.activatePortal).toHaveBeenCalledWith({ organizationId: ID, portalId: "clickimob", activated: true, actorId: ME });
    expect(done).toMatchObject({ done: true, message: "Portalul a fost activat pentru agenție.", request: { pending: false, approve: null, reject: null } });
    expect(() => schemas.PlatformPortals.parse(list)).not.toThrow();
  });

  it("portal care cere date de conectare sau contul agenției: fără aprobare pe telefon, doar drumul spre site", async () => {
    const { db } = fakeDb("superadmin");
    for (const portalId of ["ofera", "storia", "portal-necunoscut"]) {
      cores.listPortals.mockResolvedValue([portalRequest(portalId)]);
      const row = (await mobilePlatformPortals(db, BASE, {})).requests[0];
      expect(row?.approve, portalId).toBeNull();
      expect(row?.site, portalId).toEqual({ label: "Deschide activarea pe site", note: "Activarea acestui portal cere date de conectare, care se introduc numai pe site.", url: `${BASE}/superadmin/portals?org=${ID}` });
      expect(row?.reject, portalId).not.toBeNull();
      await expect(mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" }), portalId).rejects.toMatchObject({ status: 409 });
    }
    expect(cores.activatePortal).not.toHaveBeenCalled();
    expect(cores.resolvePortal).not.toHaveBeenCalled();
  });

  it("portal cu cerere de cheie: aprobarea trece prin nucleul site-ului; respingerea duce motivul", async () => {
    const { db } = fakeDb("superadmin");
    cores.listPortals.mockResolvedValue([portalRequest("imospot")]);
    cores.resolvePortal.mockResolvedValue({ ok: true, providerNotify: { status: "sent" } });
    expect(await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" })).toMatchObject({ done: true, message: "Cererea a fost aprobată, iar portalul a primit cererea de cheie." });
    expect(cores.resolvePortal).toHaveBeenLastCalledWith(ME, { requestId: REQUEST, status: "approved" });
    cores.resolvePortal.mockResolvedValue({ ok: true, providerNotify: { status: "failed" } });
    expect((await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" })).message).toContain("nu a ajuns la portal");
    cores.resolvePortal.mockResolvedValue({ ok: true, providerNotify: null });
    expect(await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "reject", reason: "  Fără contract.  " })).toMatchObject({ done: true, message: "Cererea a fost respinsă." });
    expect(cores.resolvePortal).toHaveBeenLastCalledWith(ME, { requestId: REQUEST, status: "rejected", reason: "Fără contract." });
    expect(cores.activatePortal).not.toHaveBeenCalled();
  });

  it("cererea rezolvată deja de altcineva: nu se mai încearcă nimic și se spune asta", async () => {
    const { db } = fakeDb("superadmin");
    cores.listPortals.mockResolvedValue([portalRequest("clickimob", "approved")]);
    expect(await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "reject" })).toMatchObject({ done: false, message: "Cererea a fost deja aprobată. Nu s-a schimbat nimic acum." });
    // A fost rezolvată chiar în timpul apăsării: nucleul refuză, iar telefonul află cine a fost mai rapid, nu o eroare.
    cores.listPortals.mockReset();
    cores.listPortals.mockResolvedValueOnce([portalRequest("imospot")]).mockResolvedValue([portalRequest("imospot", "rejected")]);
    cores.resolvePortal.mockRejectedValue(new Error("Cererea a fost deja rezolvată."));
    expect(await mobilePlatformPortalDecide(db, ME, BASE, { id: REQUEST, decision: "approve" })).toMatchObject({ done: false, message: "Cererea a fost deja respinsă. Nu s-a schimbat nimic acum." });
    expect(cores.activatePortal).not.toHaveBeenCalled();
  });
});

describe("statistici", () => {
  it("cifrele din „Stare agenții” și „Dashboard global”, cu numele de pe site", async () => {
    const { db } = fakeDb("superadmin");
    cores.overview.mockResolvedValue({ agencies: [{ status: "active", archivedAt: null, isTrial: false, subscriptionTerm: "12m", subscriptionExpiresAt: FUTURE }, { status: "suspended", archivedAt: null, isTrial: true, subscriptionTerm: "trial_14d", subscriptionExpiresAt: "2026-01-01T00:00:00.000Z" }], historyByAgency: {} });
    const stats = await mobilePlatformStats(db);
    expect(stats.partial).toBeNull();
    expect(stats.sections.map((s) => [s.title, s.figures.map((f) => `${f.label}=${f.value}`)])).toEqual([
      ["Stare agenții", ["Active=1", "În probă=1", "Expiră curând / în grație=0", "Suspendate sau expirate=1"]],
      ["Ultimele 7 zile", ["Agenții active=4", "Utilizatori activi=9 din 20", "Proprietăți noi=12"]],
      ["De rezolvat", ["Cereri de înscriere=1", "Cereri de abonament=2", "Activări portal=3", "Tichete de suport=4", "Conexiuni de portal=0"]],
    ]);
    expect(stats.sections[1]?.figures.map((f) => f.hint)).toEqual(["3 plătite · 1 în probă", "autentificați în ultimele 7 zile", "+2 față de săpt. trecută"]);
    expect(() => schemas.PlatformStats.parse(stats)).not.toThrow();
  });

  it("o citire care nu merge își lasă cifrele „–”, fără zerouri inventate și fără să oprească restul", async () => {
    const { db } = fakeDb("superadmin");
    cores.dashboard.mockRejectedValue(new Error("timeout"));
    const stats = await mobilePlatformStats(db);
    expect(stats.sections[0]?.figures.every((f) => f.value === "0")).toBe(true);
    expect(stats.sections[1]?.figures.every((f) => f.value === "–" && f.hint === null)).toBe(true);
    expect(stats.sections[2]?.figures.every((f) => f.value === "–")).toBe(true);
    expect(stats.partial).toBe("O parte din cifre nu a putut fi citită. Trage în jos ca să reîncerci.");
  });
});

describe("nicio dată secretă în răspunsurile către telefon", () => {
  const SECRET = "SECRET-4b1d";

  it("schemele scot orice câmp nedeclarat, iar niciuna nu declară chei, parole sau setări de conectare", () => {
    const names = Object.values(schemas).flatMap((schema) => JSON.stringify(z.toJSONSchema(schema)).match(/"[A-Za-z_]+":/g) ?? []);
    expect(names.length).toBeGreaterThan(50);
    expect(names.filter((name) => /password|parol|api_?key|credential|token|secret|settings|webhook/i.test(name))).toEqual([]);
    const parsed = schemas.PlatformPortalRow.parse({ id: REQUEST, agencyName: "A", portalName: "P", requested: "r", note: null, pending: true, state: { label: "În așteptare", tone: "waiting" }, resolved: null, approve: null, reject: null, site: null, credentials: { api_key: SECRET }, settings: { token: SECRET } });
    expect(JSON.stringify(parsed)).not.toContain(SECRET);
  });

  it("fișa agenției, utilizatorii și cererile de portal nu duc mai departe câmpuri pe care nu le numesc", async () => {
    const { db } = fakeDb("superadmin", org({ partner_api_key: SECRET, smtp_password: SECRET, portal_credentials: { key: SECRET } }));
    cores.listUsers.mockResolvedValue({ users: [user({ encrypted_password: SECRET, recovery_token: SECRET })], organizations: [] });
    cores.listPortals.mockResolvedValue([{ ...portalRequest("mvaimobiliare"), credentials: { api_key: SECRET }, settings: { allow_live: true, key: SECRET } }]);
    const everything = [
      await mobilePlatformAgencies(db, {}),
      await mobilePlatformAgency(db, { id: ID }),
      await mobilePlatformUsers(db, ME, {}),
      await mobilePlatformPortals(db, BASE, {}),
    ];
    expect(JSON.stringify(everything)).not.toContain(SECRET);
    // Lista de agenții cere doar coloane de stare, niciodată tot rândul.
    const { db: listDb, calls } = fakeDb("superadmin");
    await mobilePlatformAgencies(listDb, {});
    expect(calls[0]?.steps[0]).toEqual(["select", "id,name,city,status,plan,is_trial,archived_at,suspended_reason,subscription_term,subscription_expires_at,subscription_grace_until"]);
    // Operațiile de portal nu citesc tabelul conexiunilor, unde stau datele de acces.
    const { db: portalDb, from } = fakeDb("superadmin");
    await mobilePlatformPortals(portalDb, BASE, {});
    await mobilePlatformPortalDecide(portalDb, ME, BASE, { id: REQUEST, decision: "reject" });
    expect(from.mock.calls.map(([table]) => table)).not.toContain("portal_connections");
  });
});
