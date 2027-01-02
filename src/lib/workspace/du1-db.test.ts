/**
 * DU1 — cont dual pe două spații, verificat pe regulile reale de acces (PGlite, două agenții inventate).
 * Fără apeluri reale și fără date reale.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { ADMIN_A, ADMIN_B, AGENT_A, AGENT_B, applyDu1, as, baseDb, DUAL, migrationSql, ORG_A, ORG_B, PLATFORM, session, sight, TABLES } from "./du1-db";

const WEB = session(1);
const PHONE = session(2);
const B1 = "dddddddd-0000-4000-8000-0000000000b1";
const A1 = "dddddddd-0000-4000-8000-0000000000a1";

let before: PGlite;
let pg: PGlite;

beforeAll(async () => {
  before = await baseDb();
  pg = await baseDb();
  await applyDu1(pg);
}, 60_000);

const dual = (s: string | null = WEB) => ({ user: DUAL, session: s });
const setSpace = (s: string, value: string, user = DUAL) => as(pg, { user, session: s }, (q) => q<{ state: { dual: boolean; workspace: string } }>("SELECT workspace_set($1) state", [value]));
const rows = async () => Number((await pg.query<{ n: string }>("SELECT count(*) n FROM workspace_sessions")).rows[0]!.n);

describe("conturile cu un singur rol merg exact ca înainte", () => {
  it.each([["superadminul fără agenție", PLATFORM], ["administratorul agenției A", ADMIN_A], ["agentul agenției A", AGENT_A], ["administratorul agenției B", ADMIN_B], ["agentul agenției B", AGENT_B]])(
    "%s vede aceleași rânduri și primește aceleași răspunsuri de rol",
    async (_name, user) => {
      expect(await sight(pg, { user })).toEqual(await sight(before, { user }));
      // Nici fără sesiune în token (o aplicație veche) nu se schimbă nimic.
      expect(await sight(pg, { user, session: null })).toEqual(await sight(before, { user, session: null }));
    },
  );

  it("superadminul fără agenție vede tot și rămâne în spațiul platformei orice ar trimite", async () => {
    const all = await sight(pg, { user: PLATFORM });
    expect(all).toMatchObject({ properties: 4, leads: 2, contacts: 2, contracts: 2, organizations: 2, superadmin: true, org_admin: true, has_super: true });
    const [{ state }] = await setSpace(WEB, "agency", PLATFORM) as [{ state: { dual: boolean; workspace: string } }];
    expect(state).toEqual({ dual: false, workspace: "platform" });
    expect(await rows()).toBe(0);
    expect(await sight(pg, { user: PLATFORM })).toEqual(all);
  });
});

describe("contul dual în spațiul agenției", () => {
  it("fără spațiu ales are exact ce are un administrator al agenției lui", async () => {
    const mine = await sight(pg, dual());
    const admin = await sight(pg, { user: ADMIN_A });
    for (const table of TABLES.filter((t) => t !== "notifications" && t !== "user_roles")) expect(mine[table], table).toBe(admin[table]);
    expect(mine).toMatchObject({ properties: 2, leads: 1, contacts: 1, contracts: 1, portal_publications: 1, portal_publish_jobs: 1, portal_bulk_jobs: 1, portal_bulk_items: 1, organizations: 1, audit_logs: 1 });
    expect(mine).toMatchObject({ superadmin: false, has_super: false, org_admin: true, has_admin: true, org: ORG_A });
  });

  it.each([["fără sesiune în token (aplicație veche)", null], ["cu o sesiune care nu a ales nimic", session(9)]])("%s rămâne în spațiul agenției", async (_name, s) => {
    expect(await sight(pg, dual(s))).toMatchObject({ properties: 2, organizations: 1, superadmin: false, has_super: false });
  });

  it("o valoare necunoscută înseamnă spațiul agenției", async () => {
    for (const value of ["", "admin", "PLATFORM", "platform ", "superadmin"]) {
      const [{ state }] = await setSpace(session(3), value) as [{ state: { dual: boolean; workspace: string } }];
      expect(state, value).toEqual({ dual: true, workspace: "agency" });
    }
    expect(await sight(pg, dual(session(3)))).toMatchObject({ properties: 2, superadmin: false });
  });

  it("nu vede nimic din cealaltă agenție, nici prin căutare", async () => {
    await as(pg, dual(), async (q) => {
      for (const [table, column] of [["properties", "title"], ["leads", "name"], ["contacts", "full_name"], ["contracts", "title"]] as const) {
        expect(await q(`SELECT 1 FROM ${table} WHERE organization_id = $1`, [ORG_B]), table).toEqual([]);
        expect(await q(`SELECT 1 FROM ${table} WHERE ${column} ILIKE '%exemplu B%'`), `${table} căutare`).toEqual([]);
        expect((await q(`SELECT 1 FROM ${table} WHERE ${column} ILIKE '%exemplu%'`)).length, `${table} căutare largă`).toBe(table === "properties" ? 2 : 1);
      }
      for (const table of ["portal_publications", "portal_publish_jobs", "portal_bulk_jobs", "audit_logs"]) expect(await q(`SELECT 1 FROM ${table} WHERE organization_id = $1`, [ORG_B]), table).toEqual([]);
      expect(await q("SELECT 1 FROM portal_bulk_items WHERE property_id = $1", [B1])).toEqual([]);
      expect(await q("SELECT 1 FROM organizations WHERE id = $1", [ORG_B])).toEqual([]);
      expect(await q("SELECT 1 FROM profiles WHERE organization_id = $1", [ORG_B])).toEqual([]);
      expect(await q("SELECT 1 FROM user_roles WHERE organization_id = $1", [ORG_B])).toEqual([]);
      expect(await q("SELECT can_access_contract(id) ok FROM (SELECT id FROM contracts) c")).toEqual([{ ok: true }]);
    });
  });

  it("nu poate modifica sau șterge nimic din cealaltă agenție, nici într-o acțiune în grup", async () => {
    await as(pg, dual(), async (q) => {
      for (const [table, set] of [["properties", "title = 'schimbat'"], ["leads", "name = 'schimbat'"], ["contacts", "full_name = 'schimbat'"], ["contracts", "title = 'schimbat'"], ["portal_publications", "enabled = false"], ["organizations", "name = 'schimbat'"]] as const) {
        const key = table === "organizations" ? "id" : "organization_id";
        expect(await q(`UPDATE ${table} SET ${set} WHERE ${key} = $1 RETURNING 1`, [ORG_B]), `${table} update`).toEqual([]);
      }
      for (const table of ["properties", "leads", "contacts", "portal_publications", "organizations"]) {
        const key = table === "organizations" ? "id" : "organization_id";
        expect(await q(`DELETE FROM ${table} WHERE ${key} = $1 RETURNING 1`, [ORG_B]), `${table} delete`).toEqual([]);
      }
      // Acțiune în grup pe anunțuri din ambele agenții: se schimbă numai cel al agenției lui.
      expect(await q("UPDATE properties SET assigned_to = $1 WHERE id = ANY($2::uuid[]) RETURNING id", [ADMIN_A, [A1, B1]])).toEqual([{ id: A1 }]);
      expect(await q("UPDATE portal_publications SET enabled = false WHERE property_id = ANY($1::uuid[]) RETURNING property_id", [[A1, B1]])).toEqual([{ property_id: A1 }]);
      // Scrierile în numele celeilalte agenții sunt refuzate.
      for (const sql of [
        `INSERT INTO properties(organization_id, title) VALUES ('${ORG_B}', 'Anunț străin')`,
        `INSERT INTO leads(organization_id, name) VALUES ('${ORG_B}', 'Lead străin')`,
        `INSERT INTO contacts(organization_id, full_name) VALUES ('${ORG_B}', 'Client străin')`,
        `INSERT INTO contracts(organization_id, title, created_by, assigned_to) VALUES ('${ORG_B}', 'Contract străin', '${DUAL}', '${DUAL}')`,
        `INSERT INTO portal_publications(organization_id, property_id, portal_key) VALUES ('${ORG_B}', '${B1}', 'alt-portal')`,
        `INSERT INTO organizations(id, name) VALUES (gen_random_uuid(), 'Agenție nouă')`,
      ]) await expect(q(sql), sql).rejects.toThrow(/row-level security/);
    });
    const untouched = await pg.query<{ n: string }>("SELECT count(*) n FROM properties WHERE organization_id = $1 AND title LIKE '%exemplu B%'", [ORG_B]);
    expect(Number(untouched.rows[0]!.n)).toBe(2);
  });

  it("își vede numai rolul de agenție și numai înștiințările agenției", async () => {
    await as(pg, dual(), async (q) => {
      expect(await q("SELECT role::text FROM user_roles WHERE user_id = auth.uid()")).toEqual([{ role: "agency_admin" }]);
      expect(await q("SELECT title FROM notifications")).toEqual([{ title: "Lead nou" }]);
      expect(await q("UPDATE notifications SET read_at = now() WHERE link LIKE '/superadmin%' RETURNING 1")).toEqual([]);
      expect(await q("SELECT workspace_state() state")).toEqual([{ state: { dual: true, workspace: "agency" } }]);
    });
  });
});

describe("contul dual în spațiul platformei", () => {
  it("după comutare vede ce vede un superadmin, iar cealaltă sesiune rămâne în agenție", async () => {
    const [{ state }] = await setSpace(WEB, "platform") as [{ state: { dual: boolean; workspace: string } }];
    expect(state).toEqual({ dual: true, workspace: "platform" });
    const mine = await sight(pg, dual(WEB));
    const platform = await sight(pg, { user: PLATFORM });
    for (const table of TABLES.filter((t) => t !== "notifications")) expect(mine[table], table).toBe(platform[table]);
    expect(mine).toMatchObject({ properties: 4, organizations: 2, superadmin: true, has_super: true, org_admin: true });
    await as(pg, dual(WEB), async (q) => {
      expect((await q<{ role: string }>("SELECT role::text FROM user_roles WHERE user_id = auth.uid() ORDER BY 1")).map((r) => r.role)).toEqual(["agency_admin", "superadmin"]);
      expect(await q("SELECT title FROM notifications")).toEqual([{ title: "Cerere abonament: Agenția Exemplu B" }]);
      expect(await q("UPDATE properties SET title = title WHERE id = $1 RETURNING id", [B1])).toEqual([{ id: B1 }]);
    });
    // Spațiul ține de sesiune: telefonul aceluiași cont nu s-a mutat.
    expect(await sight(pg, dual(PHONE))).toMatchObject({ properties: 2, organizations: 1, superadmin: false });
    expect(await sight(pg, dual(null))).toMatchObject({ properties: 2, superadmin: false });
  });

  it("întoarcerea la agenție închide accesul pe loc", async () => {
    await setSpace(WEB, "agency");
    expect(await sight(pg, dual(WEB))).toMatchObject({ properties: 2, organizations: 1, superadmin: false, has_super: false });
  });
});

describe("un cont fără rolul de platformă nu câștigă nimic trimițând spațiul platformei", () => {
  it.each([["administratorul de agenție", ADMIN_A], ["agentul", AGENT_A]])("%s", async (_name, user) => {
    const was = await sight(pg, { user });
    const count = await rows();
    const [{ state }] = await setSpace(session(5), "platform", user) as [{ state: { dual: boolean; workspace: string } }];
    expect(state).toEqual({ dual: false, workspace: "agency" });
    expect(await rows()).toBe(count);
    expect(await sight(pg, { user, session: session(5) })).toEqual(was);
    expect(was).toMatchObject({ superadmin: false, has_super: false, organizations: 1 });
    // Nici sesiunea de platformă a altcuiva, pusă în token, nu îi dă nimic.
    await setSpace(WEB, "platform");
    expect(await sight(pg, { user, session: WEB })).toEqual(was);
    await setSpace(WEB, "agency");
  });

  it("fără cont conectat comutarea este refuzată, iar tabela spațiilor nu se poate citi sau scrie direct", async () => {
    await expect(as(pg, { user: "", session: null }, (q) => q("SELECT workspace_set('platform')"))).rejects.toThrow();
    await expect(as(pg, dual(), (q) => q("SELECT * FROM workspace_sessions"))).rejects.toThrow(/permission denied/);
    await expect(as(pg, dual(), (q) => q("INSERT INTO workspace_sessions(session_id, user_id, workspace) VALUES ($1, $2, 'platform')", [session(7), DUAL]))).rejects.toThrow(/permission denied/);
  });
});

describe("serverul cu cheia de serviciu", () => {
  const service = (headers?: Record<string, string>) => ({ user: "", role: "service_role" as const, ...(headers ? { headers } : {}) });

  it("rolul de platformă al contului dual contează numai când serverul spune spațiul platformei", async () => {
    const ask = (user: string, headers?: Record<string, string>) => as(pg, service(headers), async (q) => (await q<{ ok: boolean }>("SELECT platform_actor($1) ok", [user]))[0]!.ok);
    expect(await ask(DUAL)).toBe(false);
    expect(await ask(DUAL, { "x-habitoo-space": "agency" })).toBe(false);
    expect(await ask(DUAL, { "x-habitoo-space": "platform" })).toBe(true);
    expect(await ask(PLATFORM)).toBe(true);
    expect(await ask(ADMIN_A, { "x-habitoo-space": "platform" })).toBe(false);
    // Antetul trimis de un cont conectat nu contează.
    expect(await as(pg, { ...dual(), headers: { "x-habitoo-space": "platform" } }, async (q) => (await q<{ s: boolean }>("SELECT is_superadmin() s"))[0]!.s)).toBe(false);
  });

  it("citește rolul activ al unei sesiuni", async () => {
    await setSpace(WEB, "platform");
    const ask = (user: string, s: string | null) => as(pg, service(), async (q) => (await q<{ ok: boolean }>("SELECT platform_role_active($1, $2) ok", [user, s]))[0]!.ok);
    expect(await ask(DUAL, WEB)).toBe(true);
    expect(await ask(DUAL, PHONE)).toBe(false);
    expect(await ask(DUAL, null)).toBe(false);
    expect(await ask(PLATFORM, null)).toBe(true);
    expect(await ask(ADMIN_A, WEB)).toBe(false);
    await setSpace(WEB, "agency");
  });

  it("copiile din ansambluri: rolul de platformă al contului dual nu mai deschide originalul altei agenții", async () => {
    const can = (caller: Parameters<typeof as>[1], actor: string) => as(pg, caller, async (q) => (await q<{ ok: boolean }>("SELECT property_copy_actor_can_write($1, $2, false) ok", [actor, B1]))[0]!.ok);
    expect(await can(service(), DUAL)).toBe(false);
    expect(await can(service({ "x-habitoo-space": "platform" }), DUAL)).toBe(true);
    expect(await can(service(), PLATFORM)).toBe(true);
    expect(await can(service(), ADMIN_B)).toBe(true);
    expect(await can(service(), ADMIN_A)).toBe(false);
  });
});

describe("jurnalul de audit reține spațiul", () => {
  const write = (caller: Parameters<typeof as>[1], actor: string, org: string | null, given?: string) =>
    as(pg, caller, async (q) => (await q<{ workspace: string | null }>("INSERT INTO audit_logs(organization_id, actor_id, action, workspace) VALUES ($1, $2, 'exemplu', $3) RETURNING workspace", [org, actor, given ?? null]))[0]!.workspace);

  it("pentru fiecare fel de cont și pentru fiecare spațiu", async () => {
    expect(await write({ user: ADMIN_A }, ADMIN_A, ORG_A)).toBe("agency");
    expect(await write({ user: PLATFORM }, PLATFORM, null)).toBe("platform");
    expect(await write(dual(PHONE), DUAL, ORG_A)).toBe("agency");
    // Un cont conectat nu își poate scrie singur spațiul.
    expect(await write(dual(PHONE), DUAL, ORG_A, "platform")).toBe("agency");
    await setSpace(WEB, "platform");
    expect(await write(dual(WEB), DUAL, ORG_B)).toBe("platform");
    // Scris de server: spațiul spus de el, altfel ultima alegere a contului.
    const service = { user: "", role: "service_role" as const };
    expect(await write({ ...service, headers: { "x-habitoo-space": "platform" } }, DUAL, ORG_B)).toBe("platform");
    expect(await write(service, DUAL, ORG_A, "agency")).toBe("agency");
    expect(await write(service, DUAL, ORG_B)).toBe("platform");
    await setSpace(WEB, "agency");
    expect(await write(service, DUAL, ORG_A)).toBe("agency");
    expect(await write(service, ADMIN_B, ORG_B)).toBe("agency");
    expect(await as(pg, service, async (q) => (await q<{ workspace: string | null }>("INSERT INTO audit_logs(action) VALUES ('sistem') RETURNING workspace"))[0]!.workspace)).toBeNull();
  });
});

describe("migrarea", () => {
  it("nu dă rolul nimănui, nu atinge rolurile și nu șterge nimic", () => {
    const sql = migrationSql();
    expect(sql).not.toMatch(/INSERT INTO (public\.)?user_roles|UPDATE (public\.)?user_roles|DELETE FROM (public\.)?user_roles/i);
    expect(sql).not.toMatch(/\bDROP (TABLE|POLICY|FUNCTION|COLUMN)\b|\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/TO (PUBLIC|anon)\b/);
  });
});
