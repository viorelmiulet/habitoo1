// RZ1 — regulile din baza de date, rulate din migrarea reală pe o bază de test (PGlite): cine citește,
// cine scrie, IBAN-ul greșit refuzat și jurnalul fără IBAN-ul întreg. Date inventate.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ORG_A = "11111111-1111-4111-8111-111111111111", ORG_B = "22222222-2222-4222-8222-222222222222";
const ADMIN_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", AGENT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const ADMIN_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1", SUPER = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const IBAN_A = "RO49AAAA1B31007593840000";
let IBAN_B = "", IBAN_A2 = "";
let pg: PGlite;

function withCheckDigits(country: string, rest: string): string {
  const digits = (s: string) => [...s].map((ch) => (/\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55))).join("");
  return `${country}${String(98n - (BigInt(digits(`${rest}${country}00`)) % 97n)).padStart(2, "0")}${rest}`;
}
const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;
/** Rulează ca un utilizator conectat (sau ca vizitator, fără utilizator). */
async function as<T>(user: string | null, org: string | null, work: () => Promise<T>, role: "authenticated" | "anon" = "authenticated"): Promise<T> {
  await pg.exec(`SET test.uid = '${user ?? ""}'; SET test.org = '${org ?? ""}'; SET ROLE ${role};`);
  try { return await work(); } finally { await pg.exec(`RESET ROLE; SET test.uid = ''; SET test.org = '';`); }
}
const save = (user: string, org: string | null, iban: string | null, bank: string | null) =>
  as(user, org, async () => (await all<{ r: { iban: string | null; bank_name: string | null } }>(`SELECT public.set_organization_bank_account($1, $2) AS r`, [iban, bank]))[0]!.r);
const read = (user: string | null, org: string | null, role: "authenticated" | "anon" = "authenticated") =>
  as(user, org, () => all<{ organization_id: string; iban: string | null; bank_name: string | null }>(`SELECT organization_id, iban, bank_name FROM public.organization_bank_accounts ORDER BY organization_id`), role);

beforeAll(async () => {
  IBAN_B = withCheckDigits("RO", "ZZZZ0000111122223333");
  IBAN_A2 = withCheckDigits("RO", "YYYY0000999988887654");
  pg = new PGlite();
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION public.current_org() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.org', true), '')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('superadmin', 'agency_admin', 'agent');
    CREATE TABLE public.organizations(id uuid PRIMARY KEY, name text);
    CREATE TABLE public.user_roles(user_id uuid NOT NULL, role public.app_role NOT NULL, organization_id uuid);
    CREATE TABLE public.audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid, actor_id uuid, action text NOT NULL, entity text, entity_id uuid, old_values jsonb, new_values jsonb, created_at timestamptz NOT NULL DEFAULT now());
    INSERT INTO public.organizations VALUES ('${ORG_A}', 'Agenția Exemplu'), ('${ORG_B}', 'Agenția Model');
    INSERT INTO public.user_roles VALUES ('${ADMIN_A}', 'agency_admin', '${ORG_A}'), ('${AGENT_A}', 'agent', '${ORG_A}'), ('${ADMIN_B}', 'agency_admin', '${ORG_B}'), ('${SUPER}', 'superadmin', NULL);
  `);
  await pg.exec(readFileSync("drizzle/migrations/0494_rz1_organization_bank_account.sql", "utf8"));
});
afterAll(async () => { await pg.close(); });

describe("RZ1 — contul bancar în baza de date", () => {
  it("administratorul salvează; IBAN-ul cu spații și litere mici ajunge normalizat", async () => {
    expect(await save(ADMIN_A, ORG_A, " ro49 aaaa 1b31 0075 9384 0000 ", "  Banca   Exemplu ")).toEqual({ iban: IBAN_A, bank_name: "Banca Exemplu" });
    expect(await save(ADMIN_B, ORG_B, IBAN_B, "Banca Model")).toEqual({ iban: IBAN_B, bank_name: "Banca Model" });
  });

  it("izolare: fiecare agenție își citește numai contul ei; agentul îl vede, vizitatorul nu", async () => {
    expect(await read(ADMIN_A, ORG_A)).toEqual([{ organization_id: ORG_A, iban: IBAN_A, bank_name: "Banca Exemplu" }]);
    expect(await read(AGENT_A, ORG_A)).toEqual([{ organization_id: ORG_A, iban: IBAN_A, bank_name: "Banca Exemplu" }]);
    expect(await read(ADMIN_B, ORG_B)).toEqual([{ organization_id: ORG_B, iban: IBAN_B, bank_name: "Banca Model" }]);
    // Un utilizator conectat fără agenție activă (inclusiv SuperAdmin) nu vede nimic.
    expect(await read(SUPER, null)).toEqual([]);
    await expect(read(null, null, "anon")).rejects.toThrow(/permission denied/);
    await expect(as(null, null, () => all(`SELECT public.set_organization_bank_account($1, $2)`, [IBAN_A, "x"]), "anon")).rejects.toThrow(/permission denied/);
  });

  it("agentul este refuzat pe server, iar contul rămâne neschimbat", async () => {
    await expect(save(AGENT_A, ORG_A, IBAN_A2, "Altă bancă")).rejects.toThrow("Doar administratorul agenției poate modifica contul bancar.");
    await expect(save(AGENT_A, ORG_A, "", "")).rejects.toThrow(/Doar administratorul/);
    // Nici SuperAdmin, nici administratorul altei agenții nu pot scrie în contul agenției A.
    await expect(save(SUPER, ORG_A, IBAN_A2, null)).rejects.toThrow(/Doar administratorul/);
    await expect(save(ADMIN_B, ORG_A, IBAN_A2, null)).rejects.toThrow(/Doar administratorul/);
    await expect(save(ADMIN_A, null, IBAN_A2, null)).rejects.toThrow(/Doar administratorul/);
    expect(await read(ADMIN_A, ORG_A)).toEqual([{ organization_id: ORG_A, iban: IBAN_A, bank_name: "Banca Exemplu" }]);
  });

  it("nimeni nu scrie direct în tabel, nici administratorul", async () => {
    await expect(as(ADMIN_A, ORG_A, () => all(`UPDATE public.organization_bank_accounts SET iban = NULL`))).rejects.toThrow(/permission denied/);
    await expect(as(ADMIN_A, ORG_A, () => all(`INSERT INTO public.organization_bank_accounts(organization_id) VALUES ('${ORG_A}')`))).rejects.toThrow(/permission denied/);
    await expect(as(ADMIN_A, ORG_A, () => all(`DELETE FROM public.organization_bank_accounts`))).rejects.toThrow(/permission denied/);
  });

  it("IBAN greșit sau străin: refuzat cu mesajul fix, nimic salvat", async () => {
    for (const bad of ["RO49AAAA1B31007593840001", "RO49AAAA1B3100759384000", withCheckDigits("GB", "ZZZZ00000011112222"), withCheckDigits("MD", "ZZ000011112222333344"), "abc"]) {
      await expect(save(ADMIN_A, ORG_A, bad, "Banca Exemplu"), bad).rejects.toThrow("IBAN-ul nu este valid. Verifică cifrele.");
    }
    expect((await read(ADMIN_A, ORG_A))[0]!.iban).toBe(IBAN_A);
    // Nici ocolind operația (cu drepturi de server) nu intră un IBAN greșit.
    await expect(pg.query(`UPDATE public.organization_bank_accounts SET iban = 'RO49AAAA1B31007593840001' WHERE organization_id = $1`, [ORG_A])).rejects.toThrow(/organization_bank_accounts_iban_valid/);
  });

  it("IBAN gol se salvează ca lipsă, cu banca păstrată", async () => {
    expect(await save(ADMIN_B, ORG_B, "   ", "Banca Model")).toEqual({ iban: null, bank_name: "Banca Model" });
    expect(await read(ADMIN_B, ORG_B)).toEqual([{ organization_id: ORG_B, iban: null, bank_name: "Banca Model" }]);
    expect(await save(ADMIN_B, ORG_B, null, null)).toEqual({ iban: null, bank_name: null });
  });

  it("jurnalul are doar acțiunea și ultimele 4 caractere, niciodată IBAN-ul întreg", async () => {
    await save(ADMIN_A, ORG_A, IBAN_A2, "Banca Exemplu"); // schimbare
    await save(ADMIN_A, ORG_A, IBAN_A2, "Banca Exemplu SA"); // doar banca: fără rând nou
    const rows = await all<{ organization_id: string; actor_id: string; action: string; entity: string; old_values: unknown; new_values: { iban_last4?: string } | null }>(
      `SELECT organization_id, actor_id, action, entity, old_values, new_values FROM public.audit_logs ORDER BY created_at, action`);
    const mine = rows.filter((r) => r.organization_id === ORG_A);
    expect(mine.map((r) => [r.action, r.new_values])).toEqual([
      ["organization.bank_iban_added", { iban_last4: "0000" }],
      ["organization.bank_iban_changed", { iban_last4: IBAN_A2.slice(-4) }],
    ]);
    expect(rows.filter((r) => r.organization_id === ORG_B).map((r) => [r.action, r.new_values])).toEqual([
      ["organization.bank_iban_added", { iban_last4: IBAN_B.slice(-4) }],
      ["organization.bank_iban_removed", null],
    ]);
    expect(mine.every((r) => r.actor_id === ADMIN_A && r.entity === "organization" && r.old_values === null)).toBe(true);
    const dump = JSON.stringify(rows);
    for (const iban of [IBAN_A, IBAN_A2, IBAN_B]) {
      expect(dump).not.toContain(iban);
      expect(dump).not.toContain(iban.slice(0, 12));
    }
    expect(dump).not.toContain("Banca");
  });

  it("drepturi: operația și tabelul nu sunt deschise pentru PUBLIC sau vizitatori", async () => {
    const fn = await all<{ grantee: string }>(`SELECT grantee FROM information_schema.routine_privileges WHERE routine_schema = 'public' AND routine_name = 'set_organization_bank_account' AND privilege_type = 'EXECUTE'`);
    expect(fn.map((r) => r.grantee).filter((g) => g === "PUBLIC" || g === "anon")).toEqual([]);
    expect(fn.map((r) => r.grantee)).toEqual(expect.arrayContaining(["authenticated", "service_role"]));
    const table = await all<{ grantee: string; privilege_type: string }>(`SELECT grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public' AND table_name = 'organization_bank_accounts' AND grantee IN ('PUBLIC', 'anon', 'authenticated')`);
    expect(table).toEqual([{ grantee: "authenticated", privilege_type: "SELECT" }]);
  });
});
