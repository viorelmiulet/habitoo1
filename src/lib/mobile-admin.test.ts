// MB11 — Agenți, Setări agenție și Tichete pe telefon. Date fictive într-o bază simulată în memorie, cu drepturile
// tabelelor simulate pentru clientul celui care cere. Fără rețea, AI, portaluri sau emailuri reale: trimiterea
// invitației și emailurile de suport sunt funcții simulate, numărate.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AgencyLogoStart, AgencySettings, AgencySettingsSaved, Team, TeamActiveDone, TeamInvited, TeamMemberDetail, Ticket, TicketCreated, TicketImageStart, TicketReplied, Tickets } from "@/lib/api-schemas/mobile";
import { agencyIdentityPatch, agencyIdentityRefusal } from "@/lib/agency-settings";
import { changedColumns, MOBILE_SETTINGS_ADMIN_ONLY, MOBILE_TEAM_ADMIN_ONLY, notificationTicket } from "@/lib/mobile-admin";
import { SUPPORT_IMAGE_MAX_BYTES, SUPPORT_IMAGE_TOO_BIG, supportImageOf, supportImagePath } from "@/lib/support";

type Row = Record<string, unknown>;
const mocks = vi.hoisted(() => ({
  active: vi.fn(),
  resetMail: vi.fn(async (_email: string) => ({ error: null })),
  ticketMail: vi.fn(async (_id: string) => undefined),
  replyMail: vi.fn(async (_id: string) => undefined),
  world: { tables: {} as Record<string, Record<string, unknown>[]>, files: new Map<string, number>(), adminReads: [] as string[], writes: [] as string[], users: [] as { id: string; email: string; last_sign_in_at: string | null }[] },
}));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: mocks.active }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { resetPasswordForEmail: mocks.resetMail } }) }));
vi.mock("@/lib/support-ticket-email.server", () => ({ notifySupportTicketCreated: mocks.ticketMail, notifySupportTicketReply: mocks.replyMail }));
vi.mock("@/lib/host", () => ({ getCrmUrl: (path: string) => `https://crm.exemplu.test${path}` }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ORG = { mine: id(900), other: id(901) };
const U = { admin: id(1), ana: id(2), bogdan: id(3), stranger: id(4), admin2: id(5), root: id(9) };
const orgOf: Record<string, string> = { [U.admin]: ORG.mine, [U.ana]: ORG.mine, [U.bogdan]: ORG.mine, [U.admin2]: ORG.mine, [U.stranger]: ORG.other };
const world = mocks.world;
const rolesOf = (userId: string) => (world.tables["user_roles"] ?? []).filter((r) => r["user_id"] === userId).map((r) => String(r["role"]));
const isAdmin = (userId: string) => rolesOf(userId).includes("agency_admin");

/** Un mic PostgREST în memorie. `sees` și `mayUpdate` sunt drepturile tabelului pentru clientul celui care cere. */
function engine(who: string | null) {
  const org = who ? orgOf[who] : undefined;
  const sees = (table: string, r: Row) => {
    if (!who) return true;
    if (table === "organizations") return r["id"] === org;
    if (table === "profiles") return r["id"] === who || r["organization_id"] === org;
    return r["organization_id"] === undefined || r["organization_id"] === org;
  };
  const mayUpdate = (table: string) => !who || (table === "organizations" && isAdmin(who));
  return (table: string) => {
    if (!who) world.adminReads.push(table);
    const filters: ((r: Row) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: Row[] = [];
    let head = false;
    let lim = Infinity;
    const orders: [string, boolean][] = [];
    const rows = () => (world.tables[table] ??= []);
    const get = (r: Row, k: string) => {
      if (!k.includes("->>")) return r[k];
      const [col, field] = k.split("->>");
      return (r[col!] as Row | undefined)?.[field!];
    };
    const run = () => {
      if (op === "insert" || op === "upsert") {
        const made: Row[] = [];
        for (const values of payload) {
          const row: Row = { id: id(7000 + rows().length), created_at: `2026-12-28T10:00:${String(rows().length % 60).padStart(2, "0")}.000Z`, ...values };
          const twin = rows().find((r) => r["id"] === row["id"]);
          if (twin && op === "insert") return { data: null, error: { code: "23505", message: 'duplicate key value violates unique constraint "pkey"' } };
          world.writes.push(`${op}:${table}`);
          if (twin) Object.assign(twin, values);
          else rows().push(row);
          made.push(twin ?? row);
        }
        return { data: made, error: null, count: made.length };
      }
      const hit = rows().filter((r) => sees(table, r) && filters.every((f) => f(r)));
      if (op === "update") {
        if (!mayUpdate(table)) return { data: [], error: null, count: 0 };
        world.writes.push(`update:${table}`);
        hit.forEach((r) => Object.assign(r, payload[0]));
        return { data: hit, error: null, count: hit.length };
      }
      if (op === "delete") {
        world.tables[table] = rows().filter((r) => !hit.includes(r));
        return { data: hit, error: null, count: hit.length };
      }
      const sorted = [...hit].sort((x, y) => {
        for (const [k, asc] of orders) {
          const d = String(x[k]).localeCompare(String(y[k]));
          if (d) return asc ? d : -d;
        }
        return 0;
      });
      return { data: head ? null : sorted.slice(0, lim).map((r) => ({ ...r })), error: null, count: hit.length };
    };
    const api: Record<string, unknown> = {
      select: (_cols?: string, options?: { head?: boolean }) => ((head = options?.head === true), api),
      insert: (values: Row | Row[]) => ((op = "insert"), (payload = Array.isArray(values) ? values : [values]), api),
      upsert: (values: Row | Row[]) => ((op = "upsert"), (payload = Array.isArray(values) ? values : [values]), api),
      update: (values: Row) => ((op = "update"), (payload = [values]), api),
      delete: () => ((op = "delete"), api),
      eq: (k: string, v: unknown) => (filters.push((r) => get(r, k) === v), api),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), api),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), api),
      order: (k: string, o?: { ascending?: boolean }) => (orders.push([k, o?.ascending !== false]), api),
      limit: (n: number) => ((lim = n), api),
      maybeSingle: async () => {
        const answer = run();
        return { data: answer.data?.[0] ?? null, error: answer.error };
      },
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return api;
  };
}

/** Dosarele private: clientul celui care cere ajunge doar în dosarul agenției lui (ca politicile reale), serverul oriunde. */
function storage(who: string | null) {
  return {
    from: (bucket: string) => {
      const allowed = (path: string) => !who || (bucket === "agency-logos" && path.startsWith(`${orgOf[who]}/`) && (isAdmin(who) || true));
      return {
        createSignedUploadUrl: async (path: string) =>
          allowed(path) && (!who || isAdmin(who)) ? { data: { signedUrl: `https://dosar.exemplu.test/urca/${bucket}/${path}`, path }, error: null } : { data: null, error: { message: "new row violates row-level security policy" } },
        createSignedUrl: async (path: string) => (allowed(path) ? { data: { signedUrl: `https://dosar.exemplu.test/vezi/${bucket}/${path}` }, error: null } : { data: null, error: { message: "not found" } }),
        createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://dosar.exemplu.test/vezi/${bucket}/${path}` })), error: null }),
        list: async (folder: string, options?: { search?: string }) => ({
          data: [...world.files.entries()]
            .filter(([key]) => key.startsWith(`${bucket}/${folder}/`) && allowed(key.slice(bucket.length + 1)))
            .map(([key, size]) => ({ name: key.slice(bucket.length + folder.length + 2), metadata: { size } }))
            .filter((file) => !options?.search || file.name.includes(options.search)),
          error: null,
        }),
        remove: async (paths: string[]) => {
          paths.forEach((path) => world.files.delete(`${bucket}/${path}`));
          return { data: [], error: null };
        },
      };
    },
  };
}

const usedNumbers: Record<string, number> = { commission: 7 };
function caller(userId: string) {
  const org = orgOf[userId] ?? null;
  return {
    from: engine(userId),
    storage: storage(userId),
    rpc: async (fn: string, args?: Row) => {
      if (fn === "is_org_admin") return { data: isAdmin(userId) || rolesOf(userId).includes("superadmin"), error: null };
      if (fn === "is_superadmin") return { data: rolesOf(userId).includes("superadmin"), error: null };
      if (fn === "current_org") return { data: org, error: null };
      if (fn === "save_contract_number_series") {
        if (!isAdmin(userId)) return { data: null, error: { code: "42501", message: "Doar administratorul agenției poate modifica numerotarea." } };
        const kind = String(args?.["_kind"]);
        const used = usedNumbers[kind] ?? 0;
        if (Number(args?.["_next_number"]) <= used) return { data: null, error: { code: "P0001", message: `Numărul de început trebuie să fie mai mare decât ${used} (ultimul număr folosit în această serie).` } };
        const rows = (world.tables["contract_number_series"] ??= []);
        const row = rows.find((r) => r["organization_id"] === org && r["kind"] === kind);
        world.writes.push("rpc:series");
        if (row) Object.assign(row, { series: args?.["_series"], next_number: args?.["_next_number"] });
        else rows.push({ organization_id: org, kind, series: args?.["_series"], next_number: args?.["_next_number"] });
        return { data: null, error: null };
      }
      return { data: null, error: { code: "42883", message: `function ${fn} does not exist` } };
    },
  } as never;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => engine(null)(table),
    storage: storage(null),
    // AB1: atașarea și reactivarea unui agent trec prin operațiile bazei de date care verifică limita planului.
    rpc: async (fn: string, args: Row) => {
      const profiles = (world.tables["profiles"] ??= []);
      if (fn === "team_attach_agent") {
        world.writes.push("upsert:profiles", "upsert:user_roles");
        const row = { id: args["_user"], organization_id: args["_org"], full_name: args["_full_name"], email: args["_email"], phone: args["_phone"], is_active: true, job_title: null, avatar_url: null, created_at: "2026-12-28T10:00:00.000Z" };
        const twin = profiles.find((p) => p["id"] === row.id);
        if (twin) Object.assign(twin, row);
        else profiles.push(row);
        (world.tables["user_roles"] ??= []).push({ user_id: args["_user"], organization_id: args["_org"], role: "agent" });
        return { data: null, error: null };
      }
      if (fn === "team_activate_agent") {
        world.writes.push("update:profiles");
        profiles.filter((p) => p["id"] === args["_user"] && p["organization_id"] === args["_org"]).forEach((p) => (p["is_active"] = true));
        return { data: null, error: null };
      }
      return { data: null, error: { code: "42883", message: `function ${fn} does not exist` } };
    },
    auth: {
      admin: {
        getUserById: async (userId: string) => ({ data: { user: world.users.find((u) => u.id === userId) ?? null } }),
        listUsers: async () => ({ data: { users: world.users }, error: null }),
        updateUserById: async () => ({ data: null, error: null }),
        deleteUser: async () => ({ data: null, error: null }),
        createUser: async (input: { email: string }) => {
          if (world.users.some((u) => u.email === input.email)) return { data: { user: null }, error: { message: "A user with this email address has already been registered" } };
          const user = { id: id(8000 + world.users.length), email: input.email, last_sign_in_at: null };
          world.users.push(user);
          world.writes.push("auth:createUser");
          return { data: { user }, error: null };
        },
      },
    },
  },
}));

const profile = (userId: string, name: string, extra: Row = {}): Row => ({ id: userId, organization_id: orgOf[userId], full_name: name, email: `${name.split(" ")[0]!.toLowerCase()}@exemplu.test`, phone: "0722000111", job_title: null, avatar_url: null, is_active: true, created_at: "2026-01-10T08:00:00.000Z", ...extra });
const role = (userId: string, value: string): Row => ({ id: id(600 + Object.keys(world.tables["user_roles"] ?? []).length), user_id: userId, organization_id: orgOf[userId], role: value });
const T = { ana: id(50), bogdan: id(51), foreign: id(52), closed: id(53) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.active.mockResolvedValue(undefined);
  world.files = new Map();
  world.adminReads = [];
  world.writes = [];
  world.users = [U.admin, U.ana, U.bogdan, U.stranger, U.admin2].map((userId) => ({ id: userId, email: `${userId}@exemplu.test`, last_sign_in_at: userId === U.bogdan ? null : "2026-12-01T08:00:00.000Z" }));
  world.tables = {
    organizations: [
      { id: ORG.mine, name: "Agenția Fictivă", plan: "pro", city: "Timișoara", postal_code: "300001", phone: "0256123456", email: "birou@exemplu.test", legal_representative: "Maria Fictiv", legal_representative_title: "Administrator", public_description: null, cui: "RO00000000", logo_path: null },
      { id: ORG.other, name: "Altă Agenție", plan: "pro", city: "Cluj-Napoca", postal_code: "400001", phone: "0264123456", email: "alta@exemplu.test", legal_representative: null, legal_representative_title: null, public_description: null, cui: null, logo_path: null },
    ],
    profiles: [profile(U.admin, "Maria Fictiv"), profile(U.admin2, "Dan Inventat"), profile(U.ana, "Ana Exemplu"), profile(U.bogdan, "Bogdan Probă", { phone: null }), profile(U.stranger, "Străin Oarecare")],
    user_roles: [],
    audit_logs: [],
    notifications: [],
    contract_number_series: [{ organization_id: ORG.mine, kind: "commission", series: "CM", next_number: 8 }, { organization_id: ORG.other, kind: "commission", series: "ALT", next_number: 99 }],
    properties: [
      { id: id(20), organization_id: ORG.mine, assigned_to: U.ana, status: "active", deleted_at: null },
      { id: id(21), organization_id: ORG.mine, assigned_to: U.ana, status: "sold", deleted_at: null },
      { id: id(22), organization_id: ORG.mine, assigned_to: U.ana, status: "draft", deleted_at: null },
      { id: id(23), organization_id: ORG.mine, assigned_to: U.ana, status: "active", deleted_at: "2026-11-01T00:00:00.000Z" },
      { id: id(24), organization_id: ORG.other, assigned_to: U.stranger, status: "active", deleted_at: null },
    ],
    support_tickets: [
      { id: T.ana, organization_id: ORG.mine, created_by: U.ana, subject: "Nu pot încărca poze", category: "technical", status: "open", created_at: "2026-12-20T09:00:00.000Z", last_message_at: "2026-12-21T09:00:00.000Z", last_reply_by_staff: true, context_path: null },
      { id: T.bogdan, organization_id: ORG.mine, created_by: U.bogdan, subject: "Întrebare despre factură", category: "billing", status: "in_progress", created_at: "2026-12-22T09:00:00.000Z", last_message_at: "2026-12-22T09:00:00.000Z", last_reply_by_staff: false, context_path: null },
      { id: T.foreign, organization_id: ORG.other, created_by: U.stranger, subject: "Tichetul altei agenții", category: "other", status: "open", created_at: "2026-12-23T09:00:00.000Z", last_message_at: "2026-12-23T09:00:00.000Z", last_reply_by_staff: false, context_path: null },
      { id: T.closed, organization_id: ORG.mine, created_by: U.ana, subject: "Tichet închis", category: "other", status: "closed", created_at: "2026-12-01T09:00:00.000Z", last_message_at: "2026-12-02T09:00:00.000Z", last_reply_by_staff: true, context_path: null },
    ],
    support_ticket_messages: [
      { id: id(60), ticket_id: T.ana, sender_id: U.ana, is_staff: false, is_internal_note: false, body: "Poza nu se încarcă deloc.", created_at: "2026-12-20T09:00:00.000Z" },
      { id: id(61), ticket_id: T.ana, sender_id: U.root, is_staff: true, is_internal_note: true, body: "Notiță internă, de nevăzut.", created_at: "2026-12-20T10:00:00.000Z" },
      { id: id(62), ticket_id: T.ana, sender_id: U.root, is_staff: true, is_internal_note: false, body: "Am verificat, încearcă din nou.", created_at: "2026-12-21T09:00:00.000Z" },
    ],
  };
  world.tables["user_roles"] = [role(U.admin, "agency_admin"), role(U.admin, "agent"), role(U.admin2, "agency_admin"), role(U.ana, "agent"), role(U.bogdan, "agent"), role(U.stranger, "agency_admin"), role(U.stranger, "agent"), { id: id(699), user_id: U.root, organization_id: null, role: "superadmin" }];
});

const server = () => import("./mobile-admin.server");
const refused = async (work: Promise<unknown>) => {
  const error = await work.then(() => null, (problem: unknown) => problem as { status?: number; message?: string });
  return { status: error?.status, message: error?.message };
};
const count = (what: string) => world.writes.filter((write) => write === what).length;

describe("Agenți", () => {
  it("administratorul vede echipa cu numerele și filtrele paginii de pe site", async () => {
    const team = Team.parse(await (await server()).mobileTeam(caller(U.admin), U.admin));
    expect(team.planLine).toBe("Plan Pro");
    expect(team.members.map((m) => m.name).sort()).toEqual(["Ana Exemplu", "Bogdan Probă", "Dan Inventat", "Maria Fictiv"]);
    expect(team.stats).toEqual([{ label: "Invitații în așteptare", value: "1", tone: "neutral" }, { label: "Fără telefon valid", value: "1", tone: "warning" }]);
    expect(Object.fromEntries(team.filters.map((f) => [f.key, f.count]))).toEqual({ all: 4, active: 4, inactive: 0, invited: 1, nophone: 1 });
    const bogdan = team.members.find((m) => m.name === "Bogdan Probă")!;
    expect(bogdan.badges.map((b) => b.label)).toEqual(["Agent", "Activ", "Invitație trimisă", "Fără telefon — nu poate publica"]);
    expect(bogdan.filters).toEqual(["all", "active", "invited", "nophone"]);
    expect(JSON.stringify(team)).not.toContain("Străin");
  });

  it("agentul nu primește nimic despre colegi: refuzul paginii, fără nicio citire a echipei", async () => {
    const m = await server();
    expect(await refused(m.mobileTeam(caller(U.ana), U.ana))).toEqual({ status: 403, message: MOBILE_TEAM_ADMIN_ONLY });
    expect(await refused(m.mobileTeamMember(caller(U.ana), U.ana, { id: U.bogdan }))).toEqual({ status: 403, message: MOBILE_TEAM_ADMIN_ONLY });
    expect(await refused(m.mobileTeamSetActive(caller(U.ana), U.ana, { id: U.bogdan, active: false }))).toMatchObject({ status: 403 });
    expect(await refused(m.mobileTeamInvite(caller(U.ana), U.ana, { requestId: id(300), name: "Om Nou Fictiv", email: "nou@exemplu.test", phone: "0733000222" }))).toMatchObject({ status: 403 });
    expect(world.adminReads).toEqual([]);
    expect(world.writes).toEqual([]);
  });

  it("agenția inactivă este refuzată la fiecare operație, cu propoziția CRM-ului", async () => {
    mocks.active.mockRejectedValue(new Error("ORG_BLOCKED:suspended: Contul agenției este suspendat."));
    const m = await server();
    for (const work of [() => m.mobileTeam(caller(U.admin), U.admin), () => m.mobileAgencySettings(caller(U.admin), U.admin), () => m.mobileTickets(caller(U.admin), U.admin), () => m.mobileTicketCreate(caller(U.ana), U.ana, { requestId: id(301), subject: "Un subiect", body: "Un mesaj destul de lung", category: "other" })]) {
      expect(await refused(work())).toEqual({ status: 403, message: "Contul agenției este suspendat." });
    }
    expect(world.writes).toEqual([]);
  });

  it("fișa agentului arată numerele portofoliului și întrebarea de dezactivare; altă agenție nu există", async () => {
    const m = await server();
    const ana = TeamMemberDetail.parse(await m.mobileTeamMember(caller(U.admin), U.admin, { id: U.ana }));
    expect(ana.numbers).toEqual([{ label: "Anunțuri în lucru", value: "1" }, { label: "Vândute / închiriate", value: "1" }, { label: "Total portofoliu", value: "3" }]);
    expect(ana.action).toMatchObject({ activate: false, label: "Dezactivează", question: "Dezactivezi contul lui Ana Exemplu?" });
    expect(await refused(m.mobileTeamMember(caller(U.admin), U.admin, { id: U.stranger }))).toEqual({ status: 404, message: "Agentul nu a fost găsit în agenția ta." });
    expect(await refused(m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.stranger, active: false }))).toMatchObject({ status: 404 });
    expect(world.tables["profiles"]!.find((p) => p["id"] === U.stranger)!["is_active"]).toBe(true);
  });

  it("dezactivare și reactivare, cu jurnal; o apăsare repetată nu mai scrie nimic", async () => {
    const m = await server();
    const off = TeamActiveDone.parse(await m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.ana, active: false }));
    expect(off.member.active).toBe(false);
    expect(off.member.action).toMatchObject({ activate: true, label: "Reactivează" });
    expect(off.message).toBe("Statusul agentului a fost actualizat.");
    await m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.ana, active: false });
    expect(count("update:profiles")).toBe(1);
    expect(world.tables["audit_logs"]!.map((a) => a["action"])).toEqual(["team.agent_deactivated"]);
    const on = await m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.ana, active: true });
    expect(on.member.active).toBe(true);
    expect(world.tables["audit_logs"]!.map((a) => a["action"])).toEqual(["team.agent_deactivated", "team.agent_reactivated"]);
  });

  it("reactivarea peste limita planului este refuzată cu propoziția site-ului", async () => {
    const m = await server();
    world.tables["profiles"]!.find((p) => p["id"] === U.ana)!["is_active"] = false;
    world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!["plan"] = "basic";
    // Planul fictiv are locurile pline: toate conturile active se numără, cu administratorul (AB3).
    const { planAgentLimit } = await import("@/lib/plans");
    const limit = planAgentLimit("basic") ?? 0;
    for (let i = 0; world.tables["profiles"]!.filter((p) => p["organization_id"] === ORG.mine && p["is_active"]).length < limit; i += 1) {
      const extra = id(400 + i);
      orgOf[extra] = ORG.mine;
      world.tables["profiles"]!.push(profile(extra, `Agent Umplutură ${i}`));
      world.tables["user_roles"]!.push(role(extra, "agent"));
    }
    const answer = await refused(m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.ana, active: true }));
    expect(answer.status).toBe(409);
    expect(answer.message).toBe("Planul Basic are 5 conturi, inclusiv administratorul, iar agenția folosește deja 5. Pentru mai multe conturi, alege planul Pro.");
    expect(world.tables["profiles"]!.find((p) => p["id"] === U.ana)!["is_active"]).toBe(false);
  });

  it("administratorul nu se poate dezactiva pe sine și nici un cont fără rol de agent: agenția nu rămâne fără administrator", async () => {
    const m = await server();
    expect(await refused(m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.admin, active: false }))).toEqual({ status: 409, message: "Nu îți poți dezactiva propriul cont." });
    expect(await refused(m.mobileTeamSetActive(caller(U.admin), U.admin, { id: U.admin2, active: false }))).toEqual({ status: 409, message: "Acest cont nu poate fi dezactivat din această pagină." });
    const self = await m.mobileTeamMember(caller(U.admin), U.admin, { id: U.admin });
    expect(self.action).toBeNull();
    expect(self.actionNote).toBe("Nu îți poți dezactiva propriul cont.");
    expect(world.tables["profiles"]!.filter((p) => p["organization_id"] === ORG.mine && isAdmin(String(p["id"])) && p["is_active"]).length).toBe(2);
    expect(world.writes).toEqual([]);
  });

  it("invitația pleacă o singură dată: aceeași cheie repetată nu creează alt cont și nu trimite alt email", async () => {
    const m = await server();
    const ask = { requestId: id(310), name: "Ioana Născocită", email: "Ioana@Exemplu.test", phone: "0744 000 333" };
    expect(TeamInvited.parse(await m.mobileTeamInvite(caller(U.admin), U.admin, ask))).toEqual({ message: "Invitația a fost trimisă prin email.", repeated: false });
    expect(await m.mobileTeamInvite(caller(U.admin), U.admin, ask)).toEqual({ message: "Invitația a fost trimisă prin email.", repeated: true });
    expect(mocks.resetMail).toHaveBeenCalledTimes(1);
    expect(mocks.resetMail.mock.calls[0]![0]).toBe("ioana@exemplu.test");
    expect(count("auth:createUser")).toBe(1);
    expect(world.tables["profiles"]!.filter((p) => p["email"] === "ioana@exemplu.test")).toHaveLength(1);
    expect(world.tables["profiles"]!.find((p) => p["email"] === "ioana@exemplu.test")).toMatchObject({ organization_id: ORG.mine, phone: "0744000333", full_name: "Ioana Născocită" });
    // Altă cerere pentru aceeași persoană: refuzul site-ului, tot fără al doilea email.
    expect(await refused(m.mobileTeamInvite(caller(U.admin), U.admin, { ...ask, requestId: id(311) }))).toEqual({ status: 409, message: "Această persoană face deja parte din agenția ta." });
    expect(mocks.resetMail).toHaveBeenCalledTimes(1);
  });

  it("invitația cu date greșite sau cu emailul unei alte agenții este refuzată înainte de orice scriere", async () => {
    const m = await server();
    expect(await refused(m.mobileTeamInvite(caller(U.admin), U.admin, { requestId: id(320), name: "Om Fictiv", email: "om@exemplu.test", phone: "123" }))).toMatchObject({ status: 422, message: "Telefon mobil invalid (ex. 0722 123 456 sau +40 722 123 456)." });
    expect(await refused(m.mobileTeamInvite(caller(U.admin), U.admin, { requestId: id(321), name: "Om Fictiv", email: "nu-e-email", phone: "0722000111" }))).toMatchObject({ status: 422, message: "Adresa de email nu este validă." });
    world.tables["profiles"]!.find((p) => p["id"] === U.stranger)!["email"] = "strain@exemplu.test";
    expect(await refused(m.mobileTeamInvite(caller(U.admin), U.admin, { requestId: id(323), name: "Străin Oarecare", email: "strain@exemplu.test", phone: "0722000111" }))).toEqual({ status: 409, message: "Această adresă de email este deja folosită de un cont din altă agenție." });
    expect(mocks.resetMail).not.toHaveBeenCalled();
    expect(world.writes).toEqual([]);
  });
});

describe("Setări agenție", () => {
  it("administratorul primește datele agenției lui, fără chei, tokenuri sau date de plată", async () => {
    world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!["api_key_secret"] = "nu-trebuie-sa-plece";
    const settings = AgencySettings.parse(await (await server()).mobileAgencySettings(caller(U.admin), U.admin));
    const values = Object.fromEntries(settings.groups.flatMap((g) => g.fields).map((f) => [f.key, f.value]));
    expect(values).toEqual({ name: "Agenția Fictivă", legalRepresentative: "Maria Fictiv", legalRepresentativeTitle: "Administrator", phone: "0256123456", email: "birou@exemplu.test", city: "Timișoara", postalCode: "300001", publicDescription: "" });
    expect(settings.series.map((s) => [s.kind, s.series, s.nextNumber, s.next])).toEqual([["commission", "CM", 8, "Următorul contract: seria CM nr. 8"], ["viewing", "", 1, "Următorul contract: nr. 1"], ["exclusive_representation", "", 1, "Următorul contract: nr. 1"]]);
    expect(JSON.stringify(settings)).not.toMatch(/nu-trebuie-sa-plece|ALT|Altă Agenție/);
    expect(settings.webNote).toContain("abonamentul, plățile și ștergerea contului se fac pe site");
  });

  it("agentul nu primește setările și nu le poate schimba", async () => {
    const m = await server();
    expect(await refused(m.mobileAgencySettings(caller(U.ana), U.ana))).toEqual({ status: 403, message: MOBILE_SETTINGS_ADMIN_ONLY });
    expect(await refused(m.mobileAgencySettingsSave(caller(U.ana), U.ana, { values: { name: "Preluată" } }))).toEqual({ status: 403, message: MOBILE_SETTINGS_ADMIN_ONLY });
    expect(await refused(m.mobileAgencyLogoStart(caller(U.ana), U.ana))).toEqual({ status: 403, message: MOBILE_SETTINGS_ADMIN_ONLY });
    expect(world.writes).toEqual([]);
  });

  it("salvarea validă scrie doar ce s-a schimbat, cu aceleași valori ca site-ul", async () => {
    const m = await server();
    const saved = AgencySettingsSaved.parse(await m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { phone: "0722 111 222", publicDescription: "  Agenție de probă.  ", city: "Timișoara" } }));
    expect(saved.message).toBe("Datele agenției au fost salvate.");
    const org = world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!;
    expect(org).toMatchObject({ phone: "0722 111 222", public_description: "Agenție de probă.", city: "Timișoara", name: "Agenția Fictivă" });
    expect(count("update:organizations")).toBe(1);
    expect(await m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { phone: "0722 111 222" } })).toMatchObject({ message: "Nicio modificare." });
    expect(count("update:organizations")).toBe(1);
    expect(world.tables["organizations"]!.find((o) => o["id"] === ORG.other)).toMatchObject({ phone: "0264123456", name: "Altă Agenție" });
  });

  it("datele greșite sunt refuzate cu propozițiile site-ului și nu se scrie nimic", async () => {
    const m = await server();
    expect(await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { postalCode: "30001" } }))).toEqual({ status: 422, message: "Cod poștal: Codul poștal trebuie să aibă 6 cifre." });
    expect(await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { email: "fara-arond", name: "Alt Nume" } }))).toEqual({ status: 422, message: "Email: Email invalid." });
    expect(await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { phone: "12" }, series: [{ kind: "viewing", series: "VZ", nextNumber: 3 }] }))).toMatchObject({ status: 422, message: "Telefon: Telefon românesc invalid (ex. 0722 123 456)." });
    expect(world.writes).toEqual([]);
    expect(agencyIdentityRefusal({ email: "birou@exemplu.test", phone: "0256123456", city: "Timișoara", postal_code: "300001" })).toBeNull();
  });

  it("două persoane salvează pe rând: a doua nu rescrie ce a schimbat prima", async () => {
    const m = await server();
    // Amândouă au deschis formularul cu aceleași date; prima schimbă telefonul, a doua doar emailul.
    await m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { phone: "0722333444" } });
    const second = await m.mobileAgencySettingsSave(caller(U.admin2), U.admin2, { values: { email: "nou@exemplu.test" } });
    expect(world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)).toMatchObject({ phone: "0722333444", email: "nou@exemplu.test" });
    expect(Object.fromEntries(second.settings.groups.flatMap((g) => g.fields).map((f) => [f.key, f.value]))).toMatchObject({ phone: "0722333444", email: "nou@exemplu.test" });
    const before = agencyIdentityPatch({ name: "A", city: "", postal_code: "", phone: "1", email: "", legal_representative: "", legal_representative_title: "", public_description: "" });
    expect(changedColumns(before, { ...before, phone: "2" })).toEqual({ phone: "2" });
  });

  it("seriile schimbate se salvează prin funcția bazei de date; refuzul ei oprește toată salvarea", async () => {
    const m = await server();
    const saved = await m.mobileAgencySettingsSave(caller(U.admin), U.admin, { series: [{ kind: "commission", series: "CM", nextNumber: 8 }, { kind: "viewing", series: " VZ ", nextNumber: 5 }] });
    expect(count("rpc:series")).toBe(1);
    expect(saved.settings.series.find((s) => s.kind === "viewing")).toMatchObject({ series: "VZ", nextNumber: 5, next: "Următorul contract: seria VZ nr. 5" });
    const refusedSave = await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { values: { name: "Nume Nou" }, series: [{ kind: "commission", series: "CM", nextNumber: 7 }] }));
    expect(refusedSave).toEqual({ status: 422, message: "Numărul de început trebuie să fie mai mare decât 7 (ultimul număr folosit în această serie)." });
    expect(world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!["name"]).toBe("Agenția Fictivă");
    expect(count("update:organizations")).toBe(0);
  });

  it("sigla se salvează doar din dosarul agenției și doar dacă fișierul a ajuns", async () => {
    const m = await server();
    const start = AgencyLogoStart.parse(await m.mobileAgencyLogoStart(caller(U.admin), U.admin));
    expect(start.path.startsWith(`${ORG.mine}/logo-`)).toBe(true);
    expect(await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { logoPath: start.path }))).toMatchObject({ status: 422, message: "Sigla nu a ajuns la server. Alege-o din nou." });
    expect(await refused(m.mobileAgencySettingsSave(caller(U.admin), U.admin, { logoPath: `${ORG.other}/logo-1.jpg` }))).toMatchObject({ status: 422 });
    world.files.set(`agency-logos/${start.path}`, 90_000);
    world.files.set(`agency-logos/${ORG.mine}/logo-1.png`, 50_000);
    world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!["logo_path"] = `${ORG.mine}/logo-1.png`;
    const saved = await m.mobileAgencySettingsSave(caller(U.admin), U.admin, { logoPath: start.path });
    expect(world.tables["organizations"]!.find((o) => o["id"] === ORG.mine)!["logo_path"]).toBe(start.path);
    expect(saved.settings.logo.url).toContain(start.path);
    expect(world.files.has(`agency-logos/${ORG.mine}/logo-1.png`)).toBe(false);
  });
});

describe("Tichete", () => {
  it("agentul își vede tichetele, administratorul pe ale agenției, nimeni pe ale altei agenții", async () => {
    const m = await server();
    const mine = Tickets.parse(await m.mobileTickets(caller(U.ana), U.ana));
    expect(mine.tickets.map((t) => t.subject)).toEqual(["Nu pot încărca poze", "Tichet închis"]);
    expect(mine.tickets[0]).toMatchObject({ category: "Problemă tehnică", status: { label: "Deschis", tone: "primary" }, staffReplied: true, openedBy: "Deschis de Ana Exemplu" });
    expect((await m.mobileTickets(caller(U.admin), U.admin)).tickets.map((t) => t.subject)).toEqual(["Întrebare despre factură", "Nu pot încărca poze", "Tichet închis"]);
    expect(await refused(m.mobileTicket(caller(U.ana), U.ana, { id: T.bogdan }))).toEqual({ status: 404, message: "Tichetul nu există sau nu îți este accesibil." });
    expect(await refused(m.mobileTicket(caller(U.admin), U.admin, { id: T.foreign }))).toMatchObject({ status: 404 });
    expect(await refused(m.mobileTicketReply(caller(U.admin), U.admin, { id: T.foreign, requestId: id(330), body: "Un răspuns" }))).toMatchObject({ status: 404 });
  });

  it("discuția arată mesajele în ordine, fără notițele interne ale suportului", async () => {
    const ticket = Ticket.parse(await (await server()).mobileTicket(caller(U.ana), U.ana, { id: T.ana }));
    expect(ticket.messages.map((message) => [message.sender, message.staff, message.body])).toEqual([["Ana Exemplu", false, "Poza nu se încarcă deloc."], ["Suport Habitoo", true, "Am verificat, încearcă din nou."]]);
    expect(JSON.stringify(ticket)).not.toContain("Notiță internă");
    expect(ticket.canReply).toBe(true);
  });

  it("tichet nou: un tichet, un mesaj, un email; aceeași cheie repetată nu deschide al doilea", async () => {
    const m = await server();
    const ask = { requestId: id(340), subject: "  Nu merge exportul  ", body: "Apăs pe export și nu se întâmplă nimic.", category: "technical" as const };
    const first = TicketCreated.parse(await m.mobileTicketCreate(caller(U.ana), U.ana, ask));
    expect(first).toEqual({ id: id(340), message: "Tichetul a fost trimis. Îți răspundem în „Tichetele mele”.", repeated: false });
    expect(await m.mobileTicketCreate(caller(U.ana), U.ana, ask)).toMatchObject({ id: id(340), repeated: true });
    expect(world.tables["support_tickets"]!.filter((t) => t["id"] === id(340))).toHaveLength(1);
    expect(world.tables["support_tickets"]!.find((t) => t["id"] === id(340))).toMatchObject({ subject: "Nu merge exportul", organization_id: ORG.mine, created_by: U.ana, status: "open" });
    expect(world.tables["support_ticket_messages"]!.filter((message) => message["ticket_id"] === id(340))).toHaveLength(1);
    expect(mocks.ticketMail).toHaveBeenCalledTimes(1);
    expect(world.tables["notifications"]!.filter((n) => n["type"] === "support_ticket")).toHaveLength(1);
    // Aceeași cheie de la alt om nu îi arată tichetul.
    expect(await refused(m.mobileTicketCreate(caller(U.stranger), U.stranger, ask))).toMatchObject({ status: 404 });
  });

  it("tichetul cu date prea scurte este refuzat cu propozițiile formularului de pe site", async () => {
    const m = await server();
    expect(await refused(m.mobileTicketCreate(caller(U.ana), U.ana, { requestId: id(341), subject: "abc", body: "Un mesaj destul de lung.", category: "other" }))).toEqual({ status: 422, message: "Adaugă un subiect (minim 4 caractere)." });
    expect(await refused(m.mobileTicketCreate(caller(U.ana), U.ana, { requestId: id(341), subject: "Subiect bun", body: "scurt", category: "other" }))).toEqual({ status: 422, message: "Descrie problema în câteva cuvinte (minim 10 caractere)." });
    expect(world.writes).toEqual([]);
  });

  it("răspunsul se adaugă o singură dată și redeschide tichetul rezolvat; tichetul închis refuză", async () => {
    const m = await server();
    world.tables["support_tickets"]!.find((t) => t["id"] === T.ana)!["status"] = "resolved";
    const ask = { id: T.ana, requestId: id(350), body: "Tot nu merge, am încercat iar." };
    const first = TicketReplied.parse(await m.mobileTicketReply(caller(U.ana), U.ana, ask));
    expect(first).toMatchObject({ message: "Mesaj trimis.", repeated: false });
    expect(first.ticket.status).toEqual({ label: "Deschis", tone: "primary" });
    expect(first.ticket.messages.at(-1)).toMatchObject({ body: "Tot nu merge, am încercat iar.", staff: false });
    expect(await m.mobileTicketReply(caller(U.ana), U.ana, ask)).toMatchObject({ repeated: true });
    expect(world.tables["support_ticket_messages"]!.filter((message) => message["id"] === id(350))).toHaveLength(1);
    expect(mocks.replyMail).toHaveBeenCalledTimes(1);
    expect(await refused(m.mobileTicketReply(caller(U.ana), U.ana, { id: T.closed, requestId: id(351), body: "Mai am o întrebare" }))).toEqual({ status: 409, message: "Tichetul este închis. Deschide un tichet nou." });
    expect(await refused(m.mobileTicketReply(caller(U.ana), U.ana, { id: T.ana, requestId: id(352), body: " " }))).toEqual({ status: 422, message: "Scrie un mesaj înainte de a trimite." });
  });

  it("imaginile atașate apar la mesajul lor; o imagine prea mare oprește trimiterea și este ștearsă", async () => {
    const m = await server();
    const ticketId = id(360);
    const start = TicketImageStart.parse(await m.mobileTicketImageStart(caller(U.ana), U.ana, { ticketId, messageId: ticketId, index: 0 }));
    expect(start.uploadUrl).toContain(supportImagePath(ticketId, ticketId, 0));
    const ask = { requestId: ticketId, subject: "Eroare la salvare", body: "Vezi capturile de ecran atașate.", category: "technical" as const, images: 2 };
    // Doar una dintre cele două imagini a ajuns.
    world.files.set(`crm-documents/${supportImagePath(ticketId, ticketId, 0)}`, 400_000);
    expect(await refused(m.mobileTicketCreate(caller(U.ana), U.ana, ask))).toEqual({ status: 422, message: "O imagine nu a ajuns la server. Atașeaz-o din nou." });
    // A doua este prea mare.
    world.files.set(`crm-documents/${supportImagePath(ticketId, ticketId, 1)}`, SUPPORT_IMAGE_MAX_BYTES + 1);
    expect(await refused(m.mobileTicketCreate(caller(U.ana), U.ana, ask))).toEqual({ status: 422, message: SUPPORT_IMAGE_TOO_BIG });
    expect(world.files.has(`crm-documents/${supportImagePath(ticketId, ticketId, 1)}`)).toBe(false);
    expect(world.tables["support_tickets"]!.some((t) => t["id"] === ticketId)).toBe(false);
    expect(mocks.ticketMail).not.toHaveBeenCalled();
    // Înlocuită cu una potrivită, tichetul pleacă și discuția arată imaginile.
    world.files.set(`crm-documents/${supportImagePath(ticketId, ticketId, 1)}`, 900_000);
    await m.mobileTicketCreate(caller(U.ana), U.ana, ask);
    const ticket = await m.mobileTicket(caller(U.ana), U.ana, { id: ticketId });
    expect(ticket.messages[0]!.images).toHaveLength(2);
    expect(ticket.messages[0]!.images[0]).toContain(supportImagePath(ticketId, ticketId, 0));
    // După trimitere mesajul nu mai primește imagini, iar un străin nu poate încărca în tichetul altcuiva.
    expect(await refused(m.mobileTicketImageStart(caller(U.ana), U.ana, { ticketId, messageId: ticketId, index: 2 }))).toMatchObject({ status: 409 });
    expect(await refused(m.mobileTicketImageStart(caller(U.stranger), U.stranger, { ticketId, messageId: id(361), index: 0 }))).toMatchObject({ status: 404 });
    expect(await refused(m.mobileTicketImageStart(caller(U.ana), U.ana, { ticketId: T.closed, messageId: id(362), index: 0 }))).toMatchObject({ status: 409 });
  });

  it("numele fișierelor și legătura notificării se citesc strict", () => {
    expect(supportImageOf(`${id(1)}-3.jpg`)).toEqual({ messageId: id(1), index: 3 });
    expect(supportImageOf(`${id(1)}-4.jpg`)).toBeNull();
    expect(supportImageOf("altceva.jpg")).toBeNull();
    expect(notificationTicket(`/app/support?ticket=${T.ana}`)).toEqual({ id: T.ana });
    expect(notificationTicket("/app/support")).toEqual({ id: null });
    expect(notificationTicket("/app/support?ticket=nu-e-id")).toEqual({ id: null });
    expect(notificationTicket("/app/leads")).toBeNull();
    expect(notificationTicket("/app/supported")).toBeNull();
    expect(notificationTicket(null)).toBeNull();
  });
});
