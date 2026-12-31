import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// IP3 — regula blocării între agenții, pe migrarea reală, într-o bază de probă cu date inventate: nimic real nu este atins.
const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "aaaaaaaa-0000-4000-8000-000000000002";
const C = "aaaaaaaa-0000-4000-8000-000000000003";
const A_ADMIN = "bbbbbbbb-0000-4000-8000-000000000001";
const A_AGENT = "bbbbbbbb-0000-4000-8000-000000000002";
const B_ADMIN = "bbbbbbbb-0000-4000-8000-000000000003";
const C_ADMIN = "bbbbbbbb-0000-4000-8000-000000000004";
const PLATFORM = "bbbbbbbb-0000-4000-8000-000000000009";
const PROPOSAL = "cccccccc-0000-4000-8000-000000000001"; // B a propus un client pe un anunț al agenției A
const OTHER = "cccccccc-0000-4000-8000-000000000002"; // între B și C
const PROPERTY = "dddddddd-0000-4000-8000-000000000001";

let db: PGlite;
const as = (uid: string | null) => db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false)`);
const count = async (table: string) => Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n);
const setBlock = async (uid: string, proposal: string, blocked: boolean) => {
  await as(uid);
  try {
    return (await db.query<{ r: { changed: boolean; blocked: boolean; blockedByMyAgency: boolean } }>("SELECT collaboration_block_set($1, $2) AS r", [proposal, blocked])).rows[0]!.r;
  } finally {
    await as(null);
  }
};
const refusal = (run: Promise<unknown>) => run.then(() => "a trecut", (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`);
const proposal = (owner: string, requester: string) => db.query("INSERT INTO collaboration_proposals(property_id, owner_organization_id, requester_organization_id, requester_user_id, client_label) VALUES ($1, $2, $3, $4, 'Client Fictiv')", [PROPERTY, owner, requester, A_AGENT]);
const message = (proposalId: string, org: string) => db.query("INSERT INTO collaboration_messages(proposal_id, sender_id, sender_organization_id, body) VALUES ($1, $2, $3, 'Mesaj fictiv')", [proposalId, A_AGENT, org]);
const imported = (org: string, source: string) => db.query("INSERT INTO collaboration_imports(organization_id, source_organization_id) VALUES ($1, $2)", [org, source]);
const STOPPED = "42501: Colaborarea cu această agenție este oprită. Propunerile și mesajele noi nu mai pot fi trimise.";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE organizations(id uuid PRIMARY KEY, name text);
    CREATE TABLE profiles(id uuid PRIMARY KEY, organization_id uuid);
    CREATE TABLE user_roles(user_id uuid, role text, organization_id uuid);
    CREATE TABLE audit_logs(organization_id uuid, actor_id uuid, action text, entity text, entity_id uuid, new_values jsonb, created_by uuid);
    CREATE TABLE collaboration_proposals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid, owner_organization_id uuid NOT NULL, requester_organization_id uuid NOT NULL, requester_user_id uuid, client_label text, status text NOT NULL DEFAULT 'pending');
    CREATE TABLE collaboration_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL REFERENCES collaboration_proposals(id), sender_id uuid, sender_organization_id uuid, body text);
    CREATE TABLE collaboration_imports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL, source_organization_id uuid);
    CREATE FUNCTION is_superadmin() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'superadmin') $$;
    CREATE FUNCTION current_org() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT organization_id FROM profiles WHERE id = auth.uid() $$;
  `);
  await db.exec(readFileSync("drizzle/migrations/0474_ip3_collaboration_blocks.sql", "utf8"));
}, 30000);
afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await as(null);
  await db.exec(`
    TRUNCATE collaboration_blocks, collaboration_messages, collaboration_imports, collaboration_proposals, audit_logs, user_roles, profiles, organizations CASCADE;
    INSERT INTO organizations VALUES ('${A}', 'Agenția Exemplu'), ('${B}', 'Agenția Model'), ('${C}', 'Agenția Mostră');
    INSERT INTO profiles VALUES ('${A_ADMIN}', '${A}'), ('${A_AGENT}', '${A}'), ('${B_ADMIN}', '${B}'), ('${C_ADMIN}', '${C}'), ('${PLATFORM}', NULL);
    INSERT INTO user_roles VALUES ('${A_ADMIN}', 'agency_admin', '${A}'), ('${A_AGENT}', 'agent', '${A}'), ('${B_ADMIN}', 'agency_admin', '${B}'), ('${C_ADMIN}', 'agency_admin', '${C}'), ('${PLATFORM}', 'superadmin', NULL);
    INSERT INTO collaboration_proposals(id, property_id, owner_organization_id, requester_organization_id, requester_user_id, client_label) VALUES
      ('${PROPOSAL}', '${PROPERTY}', '${A}', '${B}', '${B_ADMIN}', 'Client Fictiv'), ('${OTHER}', '${PROPERTY}', '${C}', '${B}', '${B_ADMIN}', 'Alt Client');
    INSERT INTO collaboration_messages(proposal_id, sender_id, sender_organization_id, body) VALUES ('${PROPOSAL}', '${B_ADMIN}', '${B}', 'Mesaj vechi');
  `);
});

describe("IP3 — cine poate bloca", () => {
  it("agentul, omul fără agenție și cel neautentificat sunt refuzați", async () => {
    expect(await refusal(setBlock(A_AGENT, PROPOSAL, true))).toBe("42501: Doar administratorul agenției poate bloca sau debloca o agenție.");
    expect(await refusal(setBlock(PLATFORM, PROPOSAL, true))).toBe("42501: Nu ai acces la o agenție activă.");
    await as(null);
    expect(await refusal(db.query("SELECT collaboration_block_set($1, true)", [PROPOSAL]))).toBe("42501: Neautentificat.");
    expect(await count("collaboration_blocks")).toBe(0);
  });

  it("administratorul unei a treia agenții nu poate bloca printr-o propunere care nu este a agenției lui", async () => {
    expect(await refusal(setBlock(C_ADMIN, PROPOSAL, true))).toBe("P0002: Propunerea nu există sau nu îți este accesibilă.");
    expect(await count("collaboration_blocks")).toBe(0);
  });

  it("administratorul blochează cealaltă agenție a propunerii, o singură dată, și rămâne în jurnal cine și când", async () => {
    expect(await setBlock(A_ADMIN, PROPOSAL, true)).toEqual({ changed: true, blocked: true, blockedByMyAgency: true });
    expect(await setBlock(A_ADMIN, PROPOSAL, true)).toEqual({ changed: false, blocked: true, blockedByMyAgency: true });
    const rows = (await db.query<{ blocker_organization_id: string; blocked_organization_id: string; created_by: string; proposal_id: string }>("SELECT * FROM collaboration_blocks")).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ blocker_organization_id: A, blocked_organization_id: B, created_by: A_ADMIN, proposal_id: PROPOSAL });
    const audit = (await db.query<{ action: string; actor_id: string; new_values: { organization_id: string } }>("SELECT * FROM audit_logs")).rows;
    expect(audit).toEqual([expect.objectContaining({ action: "collaboration.agency_blocked", actor_id: A_ADMIN, organization_id: A, new_values: { organization_id: B } })]);
  });
});

describe("IP3 — ce oprește blocarea", () => {
  it("în ambele sensuri: nicio propunere, niciun mesaj și niciun import nou între cele două agenții", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    expect(await refusal(proposal(A, B))).toBe(STOPPED);
    expect(await refusal(proposal(B, A))).toBe(STOPPED);
    expect(await refusal(message(PROPOSAL, A))).toBe(STOPPED);
    expect(await refusal(message(PROPOSAL, B))).toBe(STOPPED);
    expect(await refusal(imported(A, B))).toBe("42501: Colaborarea cu această agenție este oprită. Oferta nu mai poate fi importată.");
    expect(await refusal(imported(B, A))).toBe("42501: Colaborarea cu această agenție este oprită. Oferta nu mai poate fi importată.");
  });

  it("istoricul rămâne: propunerile și mesajele existente nu se șterg și nu se schimbă", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    expect(await count("collaboration_proposals")).toBe(2);
    expect((await db.query<{ body: string; status: string }>("SELECT m.body, p.status FROM collaboration_messages m JOIN collaboration_proposals p ON p.id = m.proposal_id")).rows).toEqual([{ body: "Mesaj vechi", status: "pending" }]);
    // Starea propunerii vechi se poate schimba mai departe.
    await db.query("UPDATE collaboration_proposals SET status = 'closed' WHERE id = $1", [PROPOSAL]);
  });

  it("celelalte agenții lucrează ca înainte", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    await proposal(C, B);
    await proposal(A, C);
    await message(OTHER, C);
    await imported(C, A);
    expect(await count("collaboration_messages")).toBe(2);
  });
});

describe("IP3 — deblocarea", () => {
  it("numai agenția care a blocat poate debloca; apoi propunerile și mesajele merg din nou", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    // Agenția blocată nu poate ridica blocarea celeilalte.
    expect(await setBlock(B_ADMIN, PROPOSAL, false)).toEqual({ changed: false, blocked: true, blockedByMyAgency: false });
    expect(await refusal(message(PROPOSAL, B))).toBe(STOPPED);
    expect(await refusal(setBlock(A_AGENT, PROPOSAL, false))).toBe("42501: Doar administratorul agenției poate bloca sau debloca o agenție.");

    expect(await setBlock(A_ADMIN, PROPOSAL, false)).toEqual({ changed: true, blocked: false, blockedByMyAgency: false });
    await message(PROPOSAL, B);
    await proposal(A, B);
    // Blocarea veche rămâne în tabel, cu data ridicării; nu se șterge nimic.
    const rows = (await db.query<{ removed_at: string | null; removed_by: string | null }>("SELECT removed_at, removed_by FROM collaboration_blocks")).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.removed_at).not.toBeNull();
    expect(rows[0]!.removed_by).toBe(A_ADMIN);
    expect((await db.query<{ action: string }>("SELECT action FROM audit_logs ORDER BY action")).rows.map((r) => r.action)).toEqual(["collaboration.agency_blocked", "collaboration.agency_unblocked"]);
  });

  it("dacă s-au blocat amândouă, rămâne oprită până deblochează fiecare", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    await setBlock(B_ADMIN, PROPOSAL, true);
    expect(await setBlock(A_ADMIN, PROPOSAL, false)).toEqual({ changed: true, blocked: true, blockedByMyAgency: false });
    expect(await refusal(message(PROPOSAL, A))).toBe(STOPPED);
    await setBlock(B_ADMIN, PROPOSAL, false);
    await message(PROPOSAL, A);
  });

  it("o blocare ridicată se poate pune din nou", async () => {
    await setBlock(A_ADMIN, PROPOSAL, true);
    await setBlock(A_ADMIN, PROPOSAL, false);
    expect(await setBlock(A_ADMIN, PROPOSAL, true)).toMatchObject({ changed: true, blocked: true });
    expect(await count("collaboration_blocks")).toBe(2);
  });
});
