// SA1 — operațiile de administrator chemate de telefon pentru fișa agenției și a utilizatorului, ștergeri, „Stare
// agenții”, „Jurnal audit”, „Elemente șterse” și „Date de test”: refuz pentru agent și administrator de agenție înaintea
// oricărei citiri, confirmările cerute de server, paginarea și contractul (numai adăugiri). Baza de date și nucleele
// site-ului sunt simulate: nicio agenție, cont sau anunț real, niciun email, nicio ștergere reală.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

import * as schemas from "@/lib/api-schemas/mobile-platform-control";
import { contractBreaks, type ContractOp } from "@/lib/mobile-contract-compare";

const ORG = "55555555-5555-4555-8555-555555555555";
const OTHER_ORG = "44444444-4444-4444-8444-444444444444";
const USER = "33333333-3333-4333-8333-333333333333";
const COLLEAGUE = "22222222-2222-4222-8222-222222222222";
const STRANGER = "11111111-1111-4111-8111-111111111111";
const ME = "66666666-6666-4666-8666-666666666666";
const JOB = "77777777-7777-4777-8777-777777777777";
const ROW = "88888888-8888-4888-8888-888888888888";
const BASE = "https://crm.example.com";

const cores = vi.hoisted(() => ({
  listUsers: vi.fn(),
  updateUser: vi.fn(),
  hideProfile: vi.fn(),
  reassign: vi.fn(),
  impersonation: vi.fn(),
  myRequests: vi.fn(),
  requestAccess: vi.fn(),
  credits: vi.fn(),
  setAi: vi.fn(),
  setBonus: vi.fn(),
  saveDetails: vi.fn(),
  superadminOrgs: vi.fn(),
  preview: vi.fn(),
  readJob: vi.fn(),
  startDeletion: vi.fn(),
  demoDeps: vi.fn(),
  demoReset: vi.fn(),
  overview: vi.fn(),
  qaStatus: vi.fn(),
  qaSeed: vi.fn(),
  qaPurge: vi.fn(),
  email: vi.fn(),
}));
vi.mock("@/lib/superadmin-users.server", () => ({ listPlatformUsersCore: cores.listUsers, updatePlatformUserCore: cores.updateUser, setPlatformUserPublicProfileHiddenCore: cores.hideProfile, reassignUserDataCore: cores.reassign }));
vi.mock("@/lib/impersonation.functions", () => ({ assertNoActiveImpersonation: cores.impersonation }));
vi.mock("@/lib/impersonation.server", () => ({ listMyImpersonationRequestsCore: cores.myRequests, requestImpersonationCore: cores.requestAccess }));
vi.mock("@/lib/superadmin-agency-admin.server", () => ({ readOrganizationAiCredits: cores.credits, setOrganizationAiEnabledCore: cores.setAi, setOrganizationBonusCreditsCore: cores.setBonus, saveAgencyDetailsCore: cores.saveDetails }));
vi.mock("@/lib/account-deletion-preview.server", () => ({ superadminOrganizationIds: cores.superadminOrgs, deletionPreviewCore: cores.preview, readDeletionJob: cores.readJob }));
vi.mock("@/lib/account-deletion.server", () => ({ startAccountDeletion: cores.startDeletion, supabaseDeletionStore: () => ({ store: true }) }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/review-demo-reset.server", () => ({ realReviewDemoResetDeps: cores.demoDeps, resetReviewDemoCore: cores.demoReset }));
vi.mock("@/lib/superadmin-agency-overview.server", () => ({ agencyOverviewCore: cores.overview }));
vi.mock("@/lib/qa-actions.server", () => ({ qaStatusCore: cores.qaStatus, seedQaDemoCore: cores.qaSeed, purgeQaDemoCore: cores.qaPurge }));
// Dacă vreo cale ar ajunge la trimiterea de emailuri, testul o vede și pică.
vi.mock("@lovable.dev/email-js", () => ({ sendLovableEmail: cores.email }));

import { auditSince, toDeletionJob } from "@/lib/mobile-platform-control";
import {
  mobilePlatformAgencyAct,
  mobilePlatformAgencyCard,
  mobilePlatformAgencyStates,
  mobilePlatformAudit,
  mobilePlatformDeleted,
  mobilePlatformDeletedRestore,
  mobilePlatformDeletion,
  mobilePlatformDeletionJob,
  mobilePlatformDeletionStart,
  mobilePlatformQa,
  mobilePlatformQaAct,
  mobilePlatformUser,
  mobilePlatformUserAct,
} from "@/lib/mobile-platform-control.server";

type Account = "superadmin" | "administrator de agenție" | "agent" | "cont fără drepturi";
const ROLE: Record<Account, { data: unknown; error: { message: string } | null }> = {
  superadmin: { data: true, error: null },
  "administrator de agenție": { data: false, error: null },
  agent: { data: false, error: null },
  "cont fără drepturi": { data: null, error: { message: "permission denied" } },
};

function org(extra: Record<string, unknown> = {}) {
  return {
    id: ORG, name: "Agenția Probă", city: "Cluj-Napoca", status: "active", plan: "basic", is_trial: false, archived_at: null, archived_by: null, suspended_reason: null,
    subscription_term: "12m", subscription_expires_at: "2099-01-01T00:00:00.000Z", subscription_grace_until: null, legal_name: "PROBA IMOBILIARE SRL", cui: "12345678",
    trade_registry_number: "J12/100/2020", email: "contact@example.com", phone: "0722000111", postal_code: "400000", material_phone: null, material_email: null,
    material_website: null, material_address: "Str. Probei nr. 1", public_hidden_by_admin: false, ai_enabled: false, ai_bonus_credits: 0, review_demo: false,
    review_demo_partner_of: null, is_demo: false, created_at: "2026-03-04T09:00:00.000Z",
    ...extra,
  };
}

type Tables = Record<string, Record<string, unknown>[]>;
/** O bază de date simulată: câte o listă pe tabel, schimbările aplicate agenției și fiecare apel notat. */
function fakeDb(account: Account, tables: Tables = {}) {
  const rows: Tables = { organizations: [org()], profiles: [], user_roles: [], portal_connections: [], audit_logs: [], properties: [], leads: [], ...tables };
  const calls: { table: string; steps: unknown[][] }[] = [];
  const rpc = vi.fn(async (name: string, _args?: unknown) => (name === "is_superadmin" ? ROLE[account] : { data: null, error: null }));
  const from = vi.fn((table: string) => {
    const steps: unknown[][] = [];
    calls.push({ table, steps });
    let patch: Record<string, unknown> | null = null;
    const list = () => rows[table] ?? [];
    const settle = () => {
      if (patch && table === "organizations" && rows["organizations"]?.[0]) rows["organizations"] = [{ ...rows["organizations"][0], ...patch }];
      if (steps.some(([m]) => m === "insert" || m === "update")) return { data: null, error: null };
      if (steps.some(([m, , options]) => m === "select" && (options as { head?: boolean } | undefined)?.head)) return { count: list().length, error: null };
      const range = steps.find(([m]) => m === "range");
      return { data: range ? list().slice(range[1] as number, (range[2] as number) + 1) : list(), error: null };
    };
    const q: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "in", "is", "not", "or", "gte", "ilike", "order", "range", "limit", "insert"]) q[method] = (...args: unknown[]) => (steps.push([method, ...args]), q);
    q["update"] = (value: Record<string, unknown>) => (steps.push(["update", value]), (patch = value), q);
    q["maybeSingle"] = async () => ({ data: list()[0] ?? null, error: null });
    q["then"] = (done: (value: unknown) => unknown, failed?: (reason: unknown) => unknown) => Promise.resolve(settle()).then(done, failed);
    return q;
  });
  const steps = (table: string, method: string) => calls.filter((c) => c.table === table).flatMap((c) => c.steps.filter(([m]) => m === method));
  return { db: { rpc, from } as never, rpc, from, calls, rows, steps, writes: () => calls.filter((c) => c.steps.some(([m]) => m === "update" || m === "insert")) };
}

const user = (extra: Record<string, unknown> = {}) => ({
  id: USER, full_name: "Dan Probă", email: "dan@example.com", phone: "0722000222", job_title: "Agent", avatar_url: null, is_active: true, public_profile_hidden: false,
  created_at: "2026-01-01T00:00:00.000Z", organization_id: ORG, organization_name: "Agenția Probă", roles: ["agent"], last_sign_in_at: "2026-12-30T08:00:00.000Z",
  ...extra,
});
const USERS = () => [
  user(),
  user({ id: COLLEAGUE, full_name: "Ana Colegă", email: "ana@example.com", roles: ["agency_admin"] }),
  user({ id: STRANGER, full_name: "Ion Străin", email: "ion@example.com", organization_id: OTHER_ORG, organization_name: "Altă Agenție" }),
  user({ id: ME, full_name: "Sorin Admin", email: "sorin@example.com", roles: ["superadmin"], organization_id: null, organization_name: null }),
];
const preview = (extra: Record<string, unknown> = {}) => ({ workload: { properties: 3, leads: 2, contacts: 4, activities: 1 }, images: 12, withdrawals: [{ portal: "storia", count: 2 }], members: 1, portalConnections: 2, organizationId: ORG, organizationName: "Agenția Probă", ...extra });
const qa = (extra: Record<string, unknown> = {}) => ({
  organization: { id: ORG, name: "Agenția QA Demo", slug: "qa-demo", status: "active", plan: "pro", is_demo: true, demo_seeded_at: "2026-12-01T10:00:00.000Z", demo_seed_version: "3", created_at: "2026-11-01T10:00:00.000Z", max_users: 10, max_properties: 500 },
  counts: { users: 4, contacts: 20, properties: 12, property_images: 48, requests: 6, leads: 15, lead_events: 40, activities: 30, upcoming_events: 5, goals: 3, notifications: 9 },
  users: [{ id: USER, email: "admin@demo.example", full_name: "Admin Demo", role: "agency_admin", job_title: "Manager" }],
  ...extra,
});

beforeEach(() => {
  for (const fn of Object.values(cores)) fn.mockReset();
  cores.listUsers.mockImplementation(async () => ({ users: USERS(), organizations: [{ id: ORG, name: "Agenția Probă", logo_path: null }, { id: OTHER_ORG, name: "Altă Agenție", logo_path: null }] }));
  cores.updateUser.mockResolvedValue({ ok: true });
  cores.hideProfile.mockResolvedValue({ ok: true });
  cores.reassign.mockResolvedValue({ properties: 3, leads: 2 });
  cores.impersonation.mockResolvedValue(undefined);
  cores.myRequests.mockResolvedValue([]);
  cores.requestAccess.mockResolvedValue({ id: JOB, emailSent: false });
  cores.credits.mockResolvedValue({ used: 12, limit: 300, bonus: 50, plan: "basic", monthStart: "", resetOn: "", byAction: {} });
  cores.setAi.mockResolvedValue({ ok: true });
  cores.setBonus.mockResolvedValue({ ok: true });
  cores.saveDetails.mockResolvedValue({ changed: ["phone"] });
  cores.superadminOrgs.mockResolvedValue([]);
  cores.preview.mockResolvedValue(preview());
  cores.readJob.mockResolvedValue({ id: JOB, target_label: "Dan Probă", status: "running", total: 4, done: 1, report: { withdrawn: 1 }, errors: [] });
  cores.startDeletion.mockResolvedValue({ jobId: JOB, total: 3 });
  cores.demoDeps.mockResolvedValue({});
  cores.demoReset.mockResolvedValue({ properties: 6, contacts: 5, requests: 2, leads: 4, viewings: 3, activities: 7, contracts: 1, restoredAccounts: 0, warnings: [] });
  cores.overview.mockResolvedValue({ agencies: [], historyByAgency: {} });
  cores.qaStatus.mockResolvedValue(qa());
  cores.qaSeed.mockResolvedValue({ organizationId: ORG, organizationName: "Agenția QA Demo", mode: "reset", credentials: [{ email: "admin@demo.example", full_name: "Admin Demo", role: "agency_admin", password: null, created: false }], summary: { counts: {} } });
  cores.qaPurge.mockResolvedValue({ deletedUsers: 4, organizationName: "Agenția QA Demo" });
});

const AGENCY_ACTIONS = ["approve", "no_term", "archive", "unarchive", "hide_public", "show_public", "ai_on", "ai_off", "demo_reset", "credits", "edit"] as const;
const USER_ACTIONS = ["hide_profile", "show_profile", "access", "reassign", "edit"] as const;

describe("SA1 refuzul pe server pentru fiecare operație nouă", () => {
  const operations = (db: never): [string, () => Promise<unknown>][] => [
    ["getMobilePlatformAgencyCard", () => mobilePlatformAgencyCard(db, ME, BASE, { id: ORG })],
    ...AGENCY_ACTIONS.map((action): [string, () => Promise<unknown>] => [`actMobilePlatformAgency (${action})`, () => mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action, confirmed: true, credits: 10, values: { name: "X" } })]),
    ["getMobilePlatformUser", () => mobilePlatformUser(db, ME, BASE, { id: USER })],
    ...USER_ACTIONS.map((action): [string, () => Promise<unknown>] => [`actMobilePlatformUser (${action})`, () => mobilePlatformUserAct(db, ME, BASE, { id: USER, action, confirmed: true, reason: "Verificăm o eroare raportată.", toUserId: COLLEAGUE, values: { full_name: "X Y" } })]),
    ["getMobilePlatformDeletion (utilizator)", () => mobilePlatformDeletion(db, ME, { kind: "user", id: USER })],
    ["getMobilePlatformDeletion (agenție)", () => mobilePlatformDeletion(db, ME, { kind: "organization", id: ORG })],
    ["startMobilePlatformDeletion (utilizator)", () => mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "delete", confirmed: true })],
    ["startMobilePlatformDeletion (agenție)", () => mobilePlatformDeletionStart(db, ME, { kind: "organization", id: ORG, mode: "delete", confirmed: true })],
    ["getMobilePlatformDeletionJob", () => mobilePlatformDeletionJob(db, { id: JOB })],
    ["listMobilePlatformAgencyStates", () => mobilePlatformAgencyStates(db, {})],
    ["listMobilePlatformAudit", () => mobilePlatformAudit(db, {})],
    ["listMobilePlatformDeleted (anunțuri)", () => mobilePlatformDeleted(db, { kind: "properties" })],
    ["listMobilePlatformDeleted (lead-uri)", () => mobilePlatformDeleted(db, { kind: "leads" })],
    ["restoreMobilePlatformDeleted (anunț)", () => mobilePlatformDeletedRestore(db, { kind: "properties", id: ROW, confirmed: true })],
    ["restoreMobilePlatformDeleted (lead)", () => mobilePlatformDeletedRestore(db, { kind: "leads", id: ROW, confirmed: true })],
    ["getMobilePlatformQa", () => mobilePlatformQa(db, BASE)],
    ["actMobilePlatformQa (resetare)", () => mobilePlatformQaAct(db, ME, BASE, { action: "reset", confirmed: true })],
    ["actMobilePlatformQa (curățare)", () => mobilePlatformQaAct(db, ME, BASE, { action: "purge", confirmed: true, typed: "ȘTERGE" })],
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

  it("rolul se întreabă la fiecare operație, nu o singură dată", async () => {
    const { db, rpc } = fakeDb("superadmin", { properties: [{ id: ROW }] });
    const all = operations(db);
    for (const [, call] of all) await call().catch(() => undefined);
    expect(rpc.mock.calls.filter(([name]) => name === "is_superadmin").length).toBe(all.length);
  });

  it("rolul nu se ia din ce trimite telefonul, iar nicio cerere nu are câmp pentru chei sau parole", () => {
    const asks = [schemas.AgencyCardAsk, schemas.AgencyActAsk, schemas.UserCardAsk, schemas.UserActAsk, schemas.DeletionAsk, schemas.DeletionStartAsk, schemas.DeletionJobAsk, schemas.AgencyStatesAsk, schemas.AuditAsk, schemas.DeletedAsk, schemas.DeletedRestoreAsk, schemas.QaActAsk];
    for (const schema of asks) for (const key of Object.keys(schema.shape)) expect(key).not.toMatch(/role|superadmin|admin|password|parol|token|secret|key/i);
    // Valorile unui formular nu pot aduce un rol de superadmin: rolul trece prin validarea site-ului.
    expect(schemas.UserActAsk.safeParse({ id: USER, action: "edit", values: { role: "superadmin" } }).success).toBe(true);
  });
});

describe("SA1 fișa agenției", () => {
  it("arată echipa, starea portalurilor fără date de acces, activitatea, comutatoarele și acțiunile cu numele agenției", async () => {
    const { db, steps } = fakeDb("superadmin", {
      profiles: [{ id: USER, full_name: "Dan Probă", is_active: true, organization_id: null }],
      user_roles: [{ user_id: USER, role: "agent" }],
      portal_connections: [{ portal: "storia", activated: true, last_sync_status: "ok", last_sync_error: null }, { portal: "olx", activated: false, last_sync_status: null, last_sync_error: null }],
      audit_logs: [{ id: "a1", action: "organization.plan_changed", created_at: "2026-12-30T09:00:00.000Z" }],
    });
    const card = schemas.AgencyCard.parse(await mobilePlatformAgencyCard(db, ME, BASE, { id: ORG }));
    expect(card.team.members).toEqual([{ id: USER, name: "Dan Probă", role: "Agent", state: { label: "Activ", tone: "good" } }]);
    expect(card.portals.rows.map((p) => p.state.label).sort()).toEqual(["Conectat", "Deconectat"]);
    expect(card.activity[0]?.label).toBe("organization.plan_changed");
    expect(card.switches.map((s) => [s.id, s.on])).toEqual([["public", false], ["ai", false]]);
    expect(card.credits).toMatchObject({ value: 50, usage: "Luna aceasta: 12/300 credite folosite." });
    expect(card.actions.map((a) => a.id)).toEqual(["no_term", "archive"]);
    const archive = card.actions.find((a) => a.id === "archive");
    expect(archive).toMatchObject({ danger: true, ask: { question: "Arhivezi „Agenția Probă”?", confirm: "Arhivează agenția" } });
    expect(card.deletion).toEqual({ label: "Șterge agenția", refusal: null });
    expect(card.site[0]?.url).toBe(`${BASE}/superadmin/agencies/${ORG}`);
    // Din conexiunile la portaluri se cer numai coloanele de stare.
    expect(steps("portal_connections", "select").map(([, columns]) => columns)).toEqual(["portal,activated,last_sync_status,last_sync_error"]);
    expect(JSON.stringify(card)).not.toMatch(/"(api_key|apiKey|password|parola|token|secret|credentials)"/i);
  });

  it("agenția cu un cont de superadmin, agenția proprie și verificarea necitită nu se pot șterge", async () => {
    cores.superadminOrgs.mockResolvedValue([ORG]);
    expect((await mobilePlatformAgencyCard(fakeDb("superadmin").db, ME, BASE, { id: ORG })).deletion?.refusal).toBe("Agenția are un cont de superadmin și nu poate fi ștearsă.");
    cores.superadminOrgs.mockResolvedValue([]);
    expect((await mobilePlatformAgencyCard(fakeDb("superadmin", { profiles: [{ id: ME, full_name: "Sorin", is_active: true, organization_id: ORG }] }).db, ME, BASE, { id: ORG })).deletion?.refusal).toBe("Nu poți șterge agenția din care faci parte.");
    cores.superadminOrgs.mockRejectedValue(new Error("db down"));
    expect((await mobilePlatformAgencyCard(fakeDb("superadmin").db, ME, BASE, { id: ORG })).deletion?.refusal).toBe("Ștergerea nu poate fi verificată acum. Încearcă din nou.");
  });

  it("nicio acțiune cu întrebare nu trece fără confirmare", async () => {
    for (const action of ["approve", "no_term", "archive", "unarchive", "hide_public", "show_public", "ai_on", "ai_off", "demo_reset"] as const) {
      const { db, writes, rpc } = fakeDb("superadmin", { organizations: [org({ status: "pending_approval", review_demo: true })] });
      for (const confirmed of [undefined, false]) await expect(mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action, confirmed }), action).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
      expect(writes()).toEqual([]);
      expect(rpc.mock.calls.every(([name]) => name === "is_superadmin")).toBe(true);
    }
    for (const fn of [cores.setAi, cores.demoReset, cores.saveDetails, cores.setBonus]) expect(fn).not.toHaveBeenCalled();
  });

  it("arhivarea scrie starea și rândul din jurnal, o singură dată; a doua cerere nu mai schimbă nimic", async () => {
    const { db, rows, steps } = fakeDb("superadmin");
    const first = schemas.AgencyAct.parse(await mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "archive", confirmed: true }));
    expect(first).toMatchObject({ done: true, message: "Agenția a fost arhivată." });
    expect(rows["organizations"]?.[0]?.["archived_by"]).toBe(ME);
    expect(steps("audit_logs", "insert")).toEqual([["insert", { organization_id: ORG, actor_id: ME, action: "organization.archived", entity: "organizations", entity_id: ORG, new_values: { archived: true } }]]);
    expect(first.card.actions.map((a) => a.id)).toContain("unarchive");
    const again = await mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "archive", confirmed: true });
    expect(again).toMatchObject({ done: false, message: "Agenția „Agenția Probă” era deja arhivată. Nu s-a schimbat nimic acum." });
    expect(steps("audit_logs", "insert").length).toBe(1);
  });

  it("aprobarea, lista publică, AI, creditele și datele demo cheamă aceleași funcții ca site-ul", async () => {
    const pending = fakeDb("superadmin", { organizations: [org({ status: "pending_approval" })] });
    expect(await mobilePlatformAgencyAct(pending.db, ME, BASE, { id: ORG, action: "approve", confirmed: true })).toMatchObject({ done: true, message: "Agenția a fost aprobată și are acces în aplicație." });
    expect(pending.rpc).toHaveBeenCalledWith("approve_organization", { _org: ORG });

    const shown = fakeDb("superadmin");
    expect(await mobilePlatformAgencyAct(shown.db, ME, BASE, { id: ORG, action: "hide_public", confirmed: true })).toMatchObject({ done: true, message: "Agenția a fost ascunsă din lista publică." });
    expect(shown.steps("organizations", "update")).toEqual([["update", { public_hidden_by_admin: true }]]);
    expect(await mobilePlatformAgencyAct(shown.db, ME, BASE, { id: ORG, action: "hide_public", confirmed: true })).toMatchObject({ done: false });

    const ai = fakeDb("superadmin");
    expect(await mobilePlatformAgencyAct(ai.db, ME, BASE, { id: ORG, action: "ai_on", confirmed: true })).toMatchObject({ done: true, message: "Funcțiile AI au fost activate pentru agenție." });
    expect(cores.setAi).toHaveBeenCalledWith(ME, { organizationId: ORG, enabled: true });
    expect(await mobilePlatformAgencyAct(ai.db, ME, BASE, { id: ORG, action: "ai_off", confirmed: true })).toMatchObject({ done: false });
    expect(cores.setAi).toHaveBeenCalledTimes(1);

    expect(await mobilePlatformAgencyAct(ai.db, ME, BASE, { id: ORG, action: "credits", credits: 120 })).toMatchObject({ done: true, message: "Creditele bonus au fost salvate." });
    expect(cores.setBonus).toHaveBeenCalledWith(expect.anything(), ME, { organizationId: ORG, bonus: 120 });
    await expect(mobilePlatformAgencyAct(ai.db, ME, BASE, { id: ORG, action: "credits" })).rejects.toMatchObject({ status: 400 });

    const demo = fakeDb("superadmin", { organizations: [org({ review_demo: true })] });
    const reset = await mobilePlatformAgencyAct(demo.db, ME, BASE, { id: ORG, action: "demo_reset", confirmed: true });
    expect(reset.message).toContain("Datele demo au fost refăcute");
    expect(cores.demoReset).toHaveBeenCalledWith(expect.anything(), { organizationId: ORG, actorId: ME });
  });

  it("editarea trece prin validarea site-ului: un CUI greșit este refuzat cu propoziția lui, unul bun ajunge la aceeași salvare", async () => {
    const { db } = fakeDb("superadmin");
    await expect(mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "edit", values: { name: "Agenția Probă", cui: "abc" } })).rejects.toMatchObject({ status: 400, message: "CUI: doar cifre, cu „RO” opțional în față." });
    await expect(mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "edit", values: { name: "  " } })).rejects.toMatchObject({ status: 400, message: "Numele este obligatoriu." });
    expect(cores.saveDetails).not.toHaveBeenCalled();
    expect(await mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "edit", values: { name: "Agenția Probă", phone: " 0733000111 ", cui: "ro12345678" } })).toMatchObject({ done: true, message: "Datele agenției au fost salvate." });
    const sent = cores.saveDetails.mock.calls[0]?.[1] as { organizationId: string; details: Record<string, unknown>; logo?: unknown };
    expect(sent.organizationId).toBe(ORG);
    expect(sent.details).toMatchObject({ name: "Agenția Probă", phone: "0733000111", cui: "ro12345678", email: null });
    expect(sent.logo).toBeUndefined();
    cores.saveDetails.mockResolvedValue({ changed: [] });
    expect(await mobilePlatformAgencyAct(db, ME, BASE, { id: ORG, action: "edit", values: { name: "Agenția Probă" } })).toMatchObject({ done: false, message: "Nicio modificare." });
  });

  it("cât timp administratorul lucrează pe site în contul cuiva, editarea este refuzată cu propoziția site-ului", async () => {
    cores.impersonation.mockRejectedValue(new Error("Acțiune blocată: ieși mai întâi din sesiunea de acces la contul utilizatorului."));
    await expect(mobilePlatformAgencyAct(fakeDb("superadmin").db, ME, BASE, { id: ORG, action: "edit", values: { name: "Agenția Probă" } })).rejects.toMatchObject({ status: 409, message: "Acțiune blocată: ieși mai întâi din sesiunea de acces la contul utilizatorului." });
    expect(cores.saveDetails).not.toHaveBeenCalled();
  });
});

describe("SA1 fișa utilizatorului", () => {
  it("arată profilul, agenția, securitatea, colegii și formularul, fără parole", async () => {
    const { db } = fakeDb("superadmin", { properties: [{ id: "p1" }, { id: "p2" }] });
    const card = schemas.UserCard.parse(await mobilePlatformUser(db, ME, BASE, { id: USER }));
    expect(card.user.name).toBe("Dan Probă");
    expect(card.sections.map((s) => s.title)).toEqual(["Profil", "Agenție și rol", "Securitate"]);
    expect(card.figures).toEqual([{ label: "Proprietăți asignate", value: "2" }]);
    expect(card.reassign?.colleagues).toEqual([{ id: COLLEAGUE, name: "Ana Colegă", ask: expect.objectContaining({ question: "Muți tot ce are asignat „Dan Probă” către „Ana Colegă”?" }) }]);
    expect(card.access?.request).toMatchObject({ question: "Ceri acces temporar la contul „Dan Probă” (Agenția Probă)?", reasonMin: 10, reasonMax: 500 });
    expect(card.access?.site).toBeNull();
    expect(card.form?.sections.flatMap((s) => s.fields.map((f) => f.key))).toEqual(["full_name", "email", "phone", "job_title", "role", "organizationId"]);
    expect(card.deletion).toEqual({ label: "Șterge utilizatorul", refusal: null });
    expect(JSON.stringify(card)).not.toMatch(/password|parol/i);
  });

  it("un cont de superadmin nu are acces temporar, rol sau agenție de schimbat și nu se poate șterge; propriul cont nici el", async () => {
    const { db } = fakeDb("superadmin");
    cores.listUsers.mockResolvedValue({ users: [...USERS(), user({ id: ROW, full_name: "Alt Super", roles: ["superadmin"] })], organizations: [] });
    const other = await mobilePlatformUser(db, ME, BASE, { id: ROW });
    expect(other.access).toBeNull();
    expect(other.form.sections.map((s) => s.title)).toEqual(["Cont"]);
    expect(other.deletion.refusal).toBe("Un cont de superadmin nu poate fi șters.");
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: ROW, action: "access", confirmed: true, reason: "Verificăm o eroare raportată." })).rejects.toMatchObject({ status: 409, message: "Accesul temporar nu se cere pentru un cont de superadmin." });
    // Rolul și agenția trimise de telefon pentru un superadmin nu ajung la salvare.
    await mobilePlatformUserAct(db, ME, BASE, { id: ROW, action: "edit", values: { full_name: "Alt Super", role: "agent", organizationId: OTHER_ORG } });
    expect(cores.updateUser).toHaveBeenCalledWith(ME, expect.objectContaining({ userId: ROW, role: null, organizationId: ORG }));
  });

  it("accesul temporar: cere confirmare și motiv, folosește cererea și acordul existente și nu se trimite de două ori", async () => {
    const { db } = fakeDb("superadmin");
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "access", reason: "Verificăm o eroare raportată." })).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "access", confirmed: true, reason: "scurt" })).rejects.toMatchObject({ status: 400, message: "Motivul trebuie să aibă cel puțin 10 caractere." });
    expect(cores.requestAccess).not.toHaveBeenCalled();
    const sent = await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "access", confirmed: true, reason: "  Verificăm o eroare raportată.  " });
    expect(sent).toMatchObject({ done: true, message: "Cererea a fost trimisă. Utilizatorul o vede în aplicație." });
    expect(cores.requestAccess).toHaveBeenCalledWith(expect.anything(), ME, { targetUserId: USER, reason: "Verificăm o eroare raportată." });
    cores.myRequests.mockResolvedValue([{ id: JOB, target_user_id: USER, status: "pending", expires_at: "2099-01-01T00:00:00.000Z" }]);
    const again = await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "access", confirmed: true, reason: "Verificăm o eroare raportată." });
    expect(again).toMatchObject({ done: false, message: "Cerere trimisă, în așteptarea acordului utilizatorului." });
    expect(again.card.access).toMatchObject({ request: null, state: "Cerere trimisă, în așteptarea acordului utilizatorului." });
    expect(cores.requestAccess).toHaveBeenCalledTimes(1);
    expect(cores.email).not.toHaveBeenCalled();
  });

  it("accesul aprobat de utilizator deschide pagina de pe site; în aplicație nu se intră în contul nimănui", async () => {
    cores.myRequests.mockResolvedValue([{ id: JOB, target_user_id: USER, status: "approved", expires_at: "2099-01-01T00:00:00.000Z" }]);
    const card = await mobilePlatformUser(fakeDb("superadmin").db, ME, BASE, { id: USER });
    expect(card.access?.request).toBeNull();
    expect(card.access?.site).toEqual({ label: "Intră în cont pe site", note: "Intrarea în contul utilizatorului se face pe site, unde banda de sus arată tot timpul în contul cui lucrezi.", url: `${BASE}/superadmin/users/${USER}` });
    expect(schemas.UserActAsk.shape.action.options).not.toContain("enter");
    // O cerere expirată nu mai este acces.
    cores.myRequests.mockResolvedValue([{ id: JOB, target_user_id: USER, status: "approved", expires_at: "2020-01-01T00:00:00.000Z" }]);
    expect((await mobilePlatformUser(fakeDb("superadmin").db, ME, BASE, { id: USER })).access?.site).toBeNull();
  });

  it("mutarea datelor cere confirmare și merge numai către un coleg din aceeași agenție", async () => {
    const { db } = fakeDb("superadmin");
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "reassign", toUserId: COLLEAGUE })).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
    for (const toUserId of [STRANGER, USER, undefined]) await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "reassign", confirmed: true, toUserId })).rejects.toMatchObject({ status: 400, message: "Alege un coleg din aceeași agenție." });
    expect(cores.reassign).not.toHaveBeenCalled();
    expect(await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "reassign", confirmed: true, toUserId: COLLEAGUE })).toMatchObject({ done: true, message: "Realocare finalizată: 3 proprietăți, 2 lead-uri." });
    expect(cores.reassign).toHaveBeenCalledWith(ME, { fromUserId: USER, toUserId: COLLEAGUE });
  });

  it("profilul public și editarea cheamă funcțiile site-ului; un email greșit este refuzat cu propoziția lui", async () => {
    const { db } = fakeDb("superadmin");
    expect(await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "hide_profile" })).toMatchObject({ done: true, message: "Profilul public a fost ascuns." });
    expect(cores.hideProfile).toHaveBeenCalledWith(ME, { userId: USER, hidden: true });
    expect(await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "show_profile" })).toMatchObject({ done: false });
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "edit", values: { email: "nu-e-email" } })).rejects.toMatchObject({ status: 400, message: "Email invalid." });
    await expect(mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "edit", values: { role: "superadmin" } })).rejects.toMatchObject({ status: 400 });
    expect(cores.updateUser).not.toHaveBeenCalled();
    expect(await mobilePlatformUserAct(db, ME, BASE, { id: USER, action: "edit", values: { full_name: " Dan Probă Nou ", phone: "", role: "agency_admin", organizationId: "none" } })).toMatchObject({ done: true, message: "Contul a fost actualizat." });
    expect(cores.updateUser).toHaveBeenCalledWith(ME, { userId: USER, full_name: "Dan Probă Nou", email: "dan@example.com", phone: null, job_title: "Agent", role: "agency_admin", organizationId: null });
  });
});

describe("SA1 ștergerea unui utilizator sau a unei agenții", () => {
  it("planul numește persoana, arată ce se șterge și cine poate prelua datele", async () => {
    const plan = schemas.DeletionPlan.parse(await mobilePlatformDeletion(fakeDb("superadmin").db, ME, { kind: "user", id: USER }));
    expect(plan.title).toBe("Șterge utilizatorul Dan Probă");
    expect(plan.chips).toEqual(["3 proprietăți", "2 lead-uri", "4 contacte", "1 activități"]);
    expect(plan.choices.map((c) => c.value)).toEqual(["reassign", "delete"]);
    expect(plan.choices[1]?.lines).toEqual(["Se șterg 3 proprietăți cu pozele lor (12), 2 lead-uri și istoricul lor.", "Storia.ro + OLX.ro: se retrag întâi 2"]);
    // Fără cel șters și fără superadmini; cel din altă agenție vine cu avertizarea retragerii.
    expect(plan.destinations.flatMap((g) => g.users.map((u) => u.id)).sort()).toEqual([COLLEAGUE, STRANGER].sort());
    expect(plan.destinations.flatMap((g) => g.users).find((u) => u.id === STRANGER)?.note).toBe("Datele se mută în agenția Altă Agenție. Anunțurile de pe portaluri ale agenției Agenția Probă se retrag (2).");
    expect(plan.confirm.delete).toMatchObject({ question: "Ștergi definitiv utilizatorul „Dan Probă”?", warning: "Acțiunea nu poate fi anulată.", confirm: "Șterge definitiv" });
    expect(plan.confirm.reassign.question).toBe("Realoci datele și ștergi definitiv utilizatorul „Dan Probă”?");
    const agency = await mobilePlatformDeletion(fakeDb("superadmin").db, ME, { kind: "organization", id: ORG });
    expect(agency.confirm.delete).toMatchObject({ question: "Ștergi definitiv agenția „Agenția Probă”?", confirm: "Șterge agenția" });
    expect(agency.chips).toEqual(["1 membri", "3 proprietăți", "2 lead-uri", "2 conexiuni portal"]);
    // Destinația nu poate fi din agenția ștearsă.
    expect(agency.destinations.flatMap((g) => g.users.map((u) => u.id))).toEqual([STRANGER]);
  });

  it("fără confirmare nu pornește nimic; cu date asignate trebuie ales cine le preia", async () => {
    const { db } = fakeDb("superadmin");
    for (const confirmed of [undefined, false]) await expect(mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "delete", confirmed })).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
    await expect(mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "reassign", confirmed: true })).rejects.toMatchObject({ status: 400, message: "Alege ce faci cu proprietățile și lead-urile." });
    expect(cores.startDeletion).not.toHaveBeenCalled();
  });

  it("pornește prin aceeași coadă ca site-ul, cu alegerea făcută; fără date asignate este ștergere simplă", async () => {
    const { db } = fakeDb("superadmin");
    expect(schemas.DeletionStart.parse(await mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "reassign", reassignToUserId: COLLEAGUE, confirmed: true }))).toEqual({ jobId: JOB, message: "Ștergerea a pornit și rulează în fundal." });
    expect(cores.startDeletion).toHaveBeenLastCalledWith({ store: true }, { actorId: ME, kind: "user", targetId: USER, mode: "reassign", reassignToUserId: COLLEAGUE });
    await mobilePlatformDeletionStart(db, ME, { kind: "organization", id: ORG, mode: "delete", confirmed: true });
    expect(cores.startDeletion).toHaveBeenLastCalledWith({ store: true }, { actorId: ME, kind: "organization", targetId: ORG, mode: "delete", reassignToUserId: null });
    cores.preview.mockResolvedValue(preview({ workload: { properties: 0, leads: 0 } }));
    await mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "reassign", reassignToUserId: COLLEAGUE, confirmed: true });
    expect(cores.startDeletion).toHaveBeenLastCalledWith({ store: true }, { actorId: ME, kind: "user", targetId: USER, mode: "delete", reassignToUserId: null });
  });

  it("ce nu se poate șterge este refuzat și pe server: superadmin, propriul cont, agenția cu superadmin, regula site-ului", async () => {
    const { db } = fakeDb("superadmin");
    await expect(mobilePlatformDeletionStart(db, ME, { kind: "user", id: ME, mode: "delete", confirmed: true })).rejects.toMatchObject({ status: 409, message: "Un cont de superadmin nu poate fi șters." });
    cores.superadminOrgs.mockResolvedValue([ORG]);
    await expect(mobilePlatformDeletionStart(db, ME, { kind: "organization", id: ORG, mode: "delete", confirmed: true })).rejects.toMatchObject({ status: 409, message: "Agenția are un cont de superadmin și nu poate fi ștearsă." });
    expect(cores.startDeletion).not.toHaveBeenCalled();
    cores.superadminOrgs.mockResolvedValue([]);
    cores.startDeletion.mockRejectedValue(new Error("Există deja o ștergere în curs pentru această țintă."));
    await expect(mobilePlatformDeletionStart(db, ME, { kind: "user", id: USER, mode: "delete", confirmed: true })).rejects.toMatchObject({ status: 409, message: "Există deja o ștergere în curs pentru această țintă." });
  });

  it("mersul ștergerii: progres, erori în propoziții și retrageri de făcut manual", async () => {
    expect(schemas.DeletionJob.parse(await mobilePlatformDeletionJob(fakeDb("superadmin").db, { id: JOB }))).toMatchObject({ title: "Ștergere: Dan Probă", state: { label: "În curs", tone: "waiting" }, line: "1 din 4 proprietăți · 1 retrase", progress: 25, running: true, done: null });
    const failed = toDeletionJob({ id: JOB, target_label: "Dan Probă", status: "failed", total: 4, done: 2, report: { withdrawn: 1, manual: [{ propertyId: "p", reference: "HB-1", portal: "storia", url: "https://example.com/a" }, { propertyId: "p2", reference: null, portal: "olx", url: "javascript:alert(1)" }] }, errors: [{ portal: "storia", reference: "HB-1", message: "timeout" }] });
    expect(failed.state).toEqual({ label: "Oprit cu eroare", tone: "bad" });
    expect(failed.errors).toEqual(["Retragerea de pe Storia.ro + OLX.ro a eșuat pentru HB-1: timeout. Ștergerea s-a oprit; nimic nu a fost șters pentru această proprietate."]);
    expect(failed.manual).toEqual([{ label: "HB-1 · Storia.ro + OLX.ro", url: "https://example.com/a" }, { label: expect.stringContaining("p2"), url: null }]);
    expect(toDeletionJob({ id: JOB, target_label: "Dan Probă", status: "done", total: 0, done: 0, report: null, errors: null })).toMatchObject({ progress: 100, running: false, done: "Dan Probă a fost șters definitiv." });
    cores.readJob.mockResolvedValue(null);
    await expect(mobilePlatformDeletionJob(fakeDb("superadmin").db, { id: JOB })).rejects.toMatchObject({ status: 404 });
  });
});

describe("SA1 Stare agenții, Jurnal audit și Elemente șterse: pagini", () => {
  it("Stare agenții: 30 pe pagină, căutare fără diacritice, istoricul citit ca pe site", async () => {
    const agencies = Array.from({ length: 65 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `Agenția ${String(i).padStart(2, "0")}`, city: i === 7 ? "Brașov" : "Cluj-Napoca", logoPath: null, status: "active", plan: "basic", subscriptionTerm: "12m", subscriptionExpiresAt: "2099-01-01T00:00:00.000Z", subscriptionGraceUntil: null, isTrial: false, archivedAt: null, createdAt: "2026-03-04T09:00:00.000Z", seatsUsed: 2 }));
    cores.overview.mockResolvedValue({ agencies, historyByAgency: { [agencies[0]?.id ?? ""]: [{ id: "h1", action: "organization.plan_changed", createdAt: "2026-12-01T09:00:00.000Z", actorName: null, oldValues: { plan: "basic" }, newValues: { plan: "pro" } }] } });
    const { db } = fakeDb("superadmin");
    const first = schemas.AgencyStates.parse(await mobilePlatformAgencyStates(db, {}));
    expect([first.rows.length, first.next]).toEqual([30, 30]);
    expect(first.totals[0]).toEqual({ label: "Active", value: "65" });
    expect(first.rows[0]).toMatchObject({ plan: "Plan Basic", seats: "2/5 locuri", changes: "1 schimbare", history: [{ label: "Plan schimbat: Basic → Pro", by: "de Sistem" }] });
    const second = await mobilePlatformAgencyStates(db, { offset: 30 });
    expect([second.rows.length, second.next]).toEqual([30, 60]);
    const last = await mobilePlatformAgencyStates(db, { offset: 60 });
    expect([last.rows.length, last.next]).toEqual([5, null]);
    expect(new Set([...first.rows, ...second.rows, ...last.rows].map((r) => r.id)).size).toBe(65);
    expect((await mobilePlatformAgencyStates(db, { search: "brasov" })).rows.map((r) => r.name)).toEqual(["Agenția 07"]);
  });

  it("Jurnal audit: pagina se cere bazei de date cu un rând în plus, cu filtrele aplicate acolo", async () => {
    const logs = Array.from({ length: 45 }, (_, i) => ({ id: `log-${i}`, action: "user.deactivated", entity: "profiles", entity_id: USER, actor_id: ME, organization_id: ORG, created_at: "2026-12-30T09:00:00.000Z" }));
    const { db, steps } = fakeDb("superadmin", { audit_logs: logs, profiles: [{ id: ME, full_name: "Sorin Admin" }] });
    const first = schemas.Audit.parse(await mobilePlatformAudit(db, {}));
    expect([first.rows.length, first.next]).toEqual([30, 30]);
    expect(first.rows[0]).toMatchObject({ action: "user.deactivated", entity: "profiles · 33333333", actor: "Sorin Admin", agency: "Agenția Probă" });
    expect(first.filters.map((f) => f.value)).toEqual(["all", "today", "week", "month"]);
    const second = await mobilePlatformAudit(db, { offset: 30 });
    expect([second.rows.length, second.next]).toEqual([15, null]);
    expect(steps("audit_logs", "range")).toEqual([["range", 0, 30], ["range", 30, 60]]);
    expect(steps("audit_logs", "order")).toEqual([["order", "created_at", { ascending: false }], ["order", "id", { ascending: false }], ["order", "created_at", { ascending: false }], ["order", "id", { ascending: false }]]);
    const filtered = fakeDb("superadmin");
    const answer = await mobilePlatformAudit(filtered.db, { search: 'user.(deact)%",x', period: "week", agencyId: ORG });
    expect(filtered.steps("audit_logs", "or")).toEqual([["or", 'action.ilike."%user. deact x%",entity.ilike."%user. deact x%"']]);
    expect(filtered.steps("audit_logs", "eq")).toEqual([["eq", "organization_id", ORG]]);
    expect(filtered.steps("audit_logs", "gte").length).toBe(1);
    expect(answer).toMatchObject({ rows: [], agency: "Agenția Probă", empty: { title: "Niciun eveniment înregistrat" } });
  });

  it("„Azi” începe la miezul nopții din România, iarna și vara", () => {
    expect(auditSince("today", Date.parse("2027-01-02T15:03:20.000Z"))).toBe("2027-01-01T22:00:00.000Z");
    expect(auditSince("today", Date.parse("2026-07-10T00:30:00.000Z"))).toBe("2026-07-09T21:00:00.000Z");
    expect(auditSince("week", Date.parse("2027-01-08T00:00:00.000Z"))).toBe("2027-01-01T00:00:00.000Z");
    expect(auditSince("all")).toBeNull();
  });

  it("Elemente șterse: pagini, căutare și întrebarea care numește anunțul sau lead-ul", async () => {
    const properties = Array.from({ length: 31 }, (_, i) => ({ id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`, reference: `HB-${i}`, title: `Apartament ${i}`, organization_id: ORG, deleted_at: "2026-12-30T09:00:00.000Z", deleted_by: ME, pre_delete_status: "active" }));
    const { db, steps } = fakeDb("superadmin", { properties, profiles: [{ id: ME, full_name: "Sorin Admin" }] });
    const first = schemas.Deleted.parse(await mobilePlatformDeleted(db, {}));
    expect([first.rows.length, first.next]).toEqual([30, 30]);
    expect(first.rows[0]).toMatchObject({ title: "HB-0 · Apartament 0", restore: { question: "Restabilești anunțul HB-0 („Apartament 0”, Agenția Probă)?", warning: "Anunțul revine la statusul de dinainte, dar NU se republică automat pe portaluri." } });
    expect(first.kinds.map((k) => k.label)).toEqual(["Anunțuri", "Lead-uri"]);
    expect((await mobilePlatformDeleted(db, { offset: 30 })).next).toBeNull();
    expect(steps("properties", "not")).toContainEqual(["not", "deleted_at", "is", null]);
    await mobilePlatformDeleted(db, { search: "HB-1" });
    expect(steps("properties", "or")).toEqual([["or", `reference.ilike.%HB-1%,organization_id.in.(${ORG})`]]);
    const leads = fakeDb("superadmin", { leads: [{ id: ROW, name: "Client Exemplu", organization_id: ORG, property_id: null, deleted_at: "2026-12-30T09:00:00.000Z", deleted_by: null, pre_delete_stage: "new" }] });
    const list = schemas.Deleted.parse(await mobilePlatformDeleted(leads.db, { kind: "leads" }));
    expect(list.rows[0]?.restore.question).toBe("Restabilești lead-ul Client Exemplu (Agenția Probă)?");
    expect(list.searchLabel).toBe("Caută după client sau agenție");
  });

  it("restabilirea cere confirmare, cheamă funcțiile site-ului și nu repetă una făcută între timp", async () => {
    const { db, rpc } = fakeDb("superadmin", { properties: [{ id: ROW }], leads: [{ id: ROW }] });
    await expect(mobilePlatformDeletedRestore(db, { kind: "properties", id: ROW })).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
    expect(await mobilePlatformDeletedRestore(db, { kind: "properties", id: ROW, confirmed: true })).toEqual({ done: true, message: "Anunțul a fost restabilit." });
    expect(rpc).toHaveBeenCalledWith("restore_property", { _id: ROW });
    expect(await mobilePlatformDeletedRestore(db, { kind: "leads", id: ROW, confirmed: true })).toEqual({ done: true, message: "Lead-ul a fost restabilit." });
    expect(rpc).toHaveBeenCalledWith("restore_lead", { _id: ROW });
    const gone = fakeDb("superadmin");
    expect(await mobilePlatformDeletedRestore(gone.db, { kind: "properties", id: ROW, confirmed: true })).toEqual({ done: false, message: "Anunțul nu mai este în lista celor șterse. Nu s-a schimbat nimic acum." });
    expect(gone.rpc.mock.calls.every(([name]) => name === "is_superadmin")).toBe(true);
    // Nu există operație de ștergere definitivă a unui anunț sau lead: nici site-ul nu are una în această pagină.
    expect(Object.keys(schemas).filter((name) => /Deleted.*(Purge|Destroy|Hard)/.test(name))).toEqual([]);
  });
});

describe("SA1 Date de test", () => {
  it("arată agenția QA, cifrele și conturile demo, fără nicio parolă", async () => {
    const view = schemas.Qa.parse(await mobilePlatformQa(fakeDb("superadmin").db, BASE));
    expect(view.agency).toMatchObject({ name: "Agenția QA Demo", marks: ["DEMO / QA", "Activă", "plan pro"] });
    expect(view.figures[0]).toEqual({ label: "Utilizatori", value: "4 din 10 permiși" });
    expect(view.accounts).toEqual([{ name: "Admin Demo", detail: "admin@demo.example · Manager", role: "Admin agenție" }]);
    expect(view.actions.map((a) => [a.id, a.danger, a.typed])).toEqual([["reset", false, null], ["purge", true, "ȘTERGE"]]);
    expect(view.site[0]?.url).toBe(`${BASE}/superadmin/qa`);
    cores.qaStatus.mockResolvedValue({ organization: null, counts: null, users: [] });
    expect(await mobilePlatformQa(fakeDb("superadmin").db, BASE)).toMatchObject({ agency: null, actions: [], empty: { title: "Nu există încă o agenție QA" } });
  });

  it("resetarea și curățarea cer confirmare; curățarea cere și cuvântul scris", async () => {
    const { db } = fakeDb("superadmin");
    await expect(mobilePlatformQaAct(db, ME, BASE, { action: "reset" })).rejects.toMatchObject({ status: 400, message: "Confirmă întâi acțiunea." });
    await expect(mobilePlatformQaAct(db, ME, BASE, { action: "purge", confirmed: true })).rejects.toMatchObject({ status: 400, message: "Scrie ȘTERGE ca să confirmi." });
    await expect(mobilePlatformQaAct(db, ME, BASE, { action: "purge", confirmed: true, typed: "sterg" })).rejects.toMatchObject({ status: 400 });
    expect(cores.qaSeed).not.toHaveBeenCalled();
    expect(cores.qaPurge).not.toHaveBeenCalled();
    expect(await mobilePlatformQaAct(db, ME, BASE, { action: "purge", confirmed: true, typed: " sterge " })).toMatchObject({ done: true, message: "Agenția „Agenția QA Demo” a fost ștearsă (4 conturi demo eliminate)." });
    expect(cores.qaPurge).toHaveBeenCalledWith(ME);
  });

  it("resetarea nu întoarce parole și nu pornește cât agenția nu are conturi demo", async () => {
    const { db } = fakeDb("superadmin");
    cores.qaSeed.mockResolvedValue({ organizationId: ORG, organizationName: "Agenția QA Demo", mode: "reset", credentials: [{ email: "nou@demo.example", full_name: "Nou", role: "agent", password: "Parola-Secreta-1", created: true }], summary: { counts: {} } });
    const answer = schemas.QaAct.parse(await mobilePlatformQaAct(db, ME, BASE, { action: "reset", confirmed: true }));
    expect(answer).toMatchObject({ done: true, message: "Datele demo au fost resetate și repopulate.", note: "A fost creat un cont demo nou. Parola lui se regenerează de pe site." });
    expect(cores.qaSeed).toHaveBeenCalledWith(ME, "reset");
    expect(JSON.stringify(answer)).not.toContain("Parola-Secreta-1");
    cores.qaStatus.mockResolvedValue(qa({ counts: { ...qa().counts, users: 0 }, users: [] }));
    await expect(mobilePlatformQaAct(db, ME, BASE, { action: "reset", confirmed: true })).rejects.toMatchObject({ status: 409, message: "Agenția QA nu are încă conturi demo. Populeaz-o de pe site, unde parolele se arată o singură dată." });
    expect(cores.qaSeed).toHaveBeenCalledTimes(1);
    // Popularea și regenerarea parolelor nu sunt operații ale telefonului.
    expect(schemas.QaActAsk.shape.action.options).toEqual(["reset", "purge"]);
  });
});

describe("SA1 contractul operațiilor pentru telefon: numai adăugiri", () => {
  const NEW = [
    "getMobilePlatformAgencyCard", "actMobilePlatformAgency", "getMobilePlatformUser", "actMobilePlatformUser", "getMobilePlatformDeletion", "startMobilePlatformDeletion",
    "getMobilePlatformDeletionJob", "listMobilePlatformAgencyStates", "listMobilePlatformAudit", "listMobilePlatformDeleted", "restoreMobilePlatformDeleted", "getMobilePlatformQa", "actMobilePlatformQa",
  ];
  const read = (ref: string) => JSON.parse(execSync(`git show ${ref}:expo/lib/api-contract.json`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })) as { apiVersion: unknown; operations: ContractOp[] };
  const now = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { apiVersion: unknown; operations: ContractOp[] };
  // Versiunea publicată (`6e1a6d19`) și cea salvată după MB3 (`613be390`).
  const published = read("6e1a6d19"), before = read("613be390");

  it("nimic din ce folosesc versiunile instalate nu lipsește și nu s-a schimbat", () => {
    expect(contractBreaks(published, now)).toEqual([]);
    expect(contractBreaks(before, now)).toEqual([]);
    expect(now.apiVersion).toEqual(published.apiVersion);
  });
  it("operațiile noi sunt exact cele ale SA1, toate cu autentificare, iar cele vechi au rămas neatinse", () => {
    const old = new Map(before.operations.map((op) => [op.name, JSON.stringify([op.method, op.path, op.input, op.output, op.public])]));
    // Pașii de după SA1 își numără operațiile în testele lor; aici se compară versiunea salvată la SA1 (`8d93252e`).
    expect(read("8d93252e").operations.filter((op) => !old.has(op.name)).map((op) => op.name).sort()).toEqual([...NEW].sort());
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect([op.name, op.public, op.path.startsWith("/api/public/mobile/platform/")]).toEqual([op.name, false, true]);
    expect(now.operations.filter((op) => old.has(op.name) && old.get(op.name) !== JSON.stringify([op.method, op.path, op.input, op.output, op.public])).map((op) => op.name)).toEqual([]);
  });
  it("niciun răspuns nou nu are câmp pentru parole, chei sau tokenuri", () => {
    for (const op of now.operations.filter((o) => NEW.includes(o.name))) expect(JSON.stringify(op.output), op.name).not.toMatch(/"(password|parola|apiKey|api_key|token|secret)"/i);
  });
});
