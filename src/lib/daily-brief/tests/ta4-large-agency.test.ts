/**
 * TA4 — „Top acțiuni” complet la agenția foarte mare. Proba „ca în producție” pregătită la TA3: PostgreSQL 17, utilizatorul
 * citit din tokenul JSON, tabelul de anunțuri cu toate coloanele, serverul ținut pe două procesoare; 2.115 anunțuri active,
 * 24.500 de poze și 15.800 de publicări, toate inventate. Verifică:
 *  - că cele trei funcții noi întorc exact ce vede același utilizator prin regulile de acces ale tabelelor;
 *  - că `anon` și PUBLIC nu le pot chema și că altă agenție nu primește nimic;
 *  - duratele, pe fiecare parte, înainte (funcțiile vechi) și după (funcțiile noi);
 *  - că o parte căzută nu le oprește pe celelalte și că numele ei ajunge în jurnal și în `daily_briefs.data.failed`.
 * Fără o instalare PostgreSQL găsită, testele se sar.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type postgres from "postgres";
import { startSv1Pg, type Sv1Pg } from "./sv1-pg";
import { ADMIN_A, ADMIN_B, ORG_A, ORG_B, TA1_NOW, TA1_SCHEMA, TA1_SEED, agentA, propertyA, ta1Claims, ta1Client, ta1MigrationSql, ta1PgBin } from "./ta1-db";
import { TA3_PRODUCTION, ta3LimitCpus } from "./ta3-db";
import type { HomeAction } from "../actions";

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async (_org: string, key: string) => key !== "ai_daily_brief" }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return state.admin; } }));
vi.mock("../sentence.server", () => ({ generateDailyRanking: async () => null }));
import { loadDailyBrief, loadPriceActions } from "../data.server";
import { dailyActions } from "../service.server";

const bin = ta1PgBin();
const NOW = new Date(TA1_NOW);
const id = (kind: number, n: number) => `00000000-0000-4000-${kind.toString(16).padStart(4, "0")}-${String(n).padStart(12, "0")}`;
const ORG_S = id(1, 3);
const SUPER_A = id(2, 50), ADMIN_S = id(2, 201), NOBODY = id(2, 999);
const AGENT = agentA(3), IMPORTER = agentA(4), INACTIVE = agentA(6);
const kinds = (actions: HomeAction[]) => { const out: Record<string, number> = {}; for (const a of actions) out[a.kind] = (out[a.kind] ?? 0) + 1; return out; };

/** Ce adaugă TA4 la datele TA1: mărimile agenției reale, un superadmin cu agenție, un cont dezactivat, o agenție suspendată, anunțuri importate. */
const TA4_SEED = `
INSERT INTO public.properties(id, organization_id, title, description, property_type, transaction_kind, status, price, currency, surface, usable_surface, rooms, floor, building_floors, city, district, lat, lng,
  location_precise, assigned_to, created_at, updated_at, publish_status, for_sale, sale_price)
SELECT ta1_id(3, n), '${ORG_A}', 'Apartament inventat suplimentar, numărul ' || n, repeat('Descriere inventată. ', 30), 'apartment', 'sale', 'active', 90000, 'EUR', 50, 50, 2, 1, 4, 'București', 'Zona 1', 44.4, 26.1,
  true, ta1_id(2, 2 + n % 12), '${TA1_NOW}'::timestamptz - interval '20 days', '${TA1_NOW}'::timestamptz - interval '10 days', 'published', true, 90000
FROM generate_series(2251, 2265) n;
DELETE FROM public.property_images WHERE id IN (SELECT ta1_id(5, k) FROM generate_series(24501, 25000) k);
DELETE FROM public.portal_listings WHERE id IN (SELECT ta1_id(7, n * 10 + j) FROM generate_series(1976, 2000) n, generate_series(0, 7) j);
-- Superadmin care lucrează în agenția mare; un agent cu contul dezactivat.
INSERT INTO public.profiles(id, organization_id, full_name) VALUES ('${SUPER_A}', '${ORG_A}', 'Superadmin inventat');
INSERT INTO public.user_roles(user_id, organization_id, role) VALUES ('${SUPER_A}', NULL, 'superadmin');
UPDATE public.profiles SET is_active = false WHERE id = '${INACTIVE}';
-- Agenție suspendată, cu anunțuri, poze și publicări.
INSERT INTO public.organizations(id, status) VALUES ('${ORG_S}', 'suspended');
INSERT INTO public.profiles(id, organization_id, full_name) VALUES ('${ADMIN_S}', '${ORG_S}', 'Administrator suspendat');
INSERT INTO public.user_roles(user_id, organization_id, role) VALUES ('${ADMIN_S}', '${ORG_S}', 'agency_admin');
INSERT INTO public.properties(id, organization_id, title, description, property_type, transaction_kind, status, price, currency, surface, rooms, city, assigned_to, created_at, updated_at, publish_status, for_sale, sale_price)
SELECT ta1_id(23, n), '${ORG_S}', 'Apartament al agenției suspendate, numărul ' || n, 'Descriere inventată.', 'apartment', 'sale', 'active', 80000, 'EUR', 50, 2, 'București', '${ADMIN_S}', '${TA1_NOW}'::timestamptz - interval '40 days', '${TA1_NOW}'::timestamptz - interval '40 days', 'published', true, 80000
FROM generate_series(1, 6) n;
INSERT INTO public.property_images(id, organization_id, property_id, url) SELECT ta1_id(24, n), '${ORG_S}', ta1_id(23, n), 'https://exemplu.invalid/poze-s/' || n || '.jpg' FROM generate_series(1, 3) n;
INSERT INTO public.portal_listings(id, organization_id, portal, property_id, status, published_at) SELECT ta1_id(25, n), '${ORG_S}', 'portal-inventat-0', ta1_id(23, n), 'published', '${TA1_NOW}'::timestamptz - interval '35 days' FROM generate_series(1, 6) n;
-- Anunțuri importate de la particulari: 40 importate de un agent, atribuite altor colegi; unul al agenției A apare, greșit, și la agenția B.
INSERT INTO public.private_listing_imports(property_id, organization_id, imported_by)
SELECT ta1_id(3, n), '${ORG_A}', '${IMPORTER}' FROM generate_series(100, 139) n;
INSERT INTO public.private_listing_imports(property_id, organization_id, imported_by) VALUES (ta1_id(3, 200), '${ORG_B}', '${AGENT}'), (ta1_id(3, 2253), '${ORG_A}', '${AGENT}');
`;

type Row = Record<string, unknown>;
const lit = (value: unknown) => (value === null || value === undefined ? "NULL" : `'${String(value).replaceAll("'", "''")}'`);

describe.skipIf(!bin)("TA4 — „Top acțiuni” la agenția foarte mare, ca în producție", () => {
  let pg: Sv1Pg;
  let root: postgres.Sql, pool: postgres.Sql;
  let version = "", limited = false;
  const as = (userId: string, failing: string[] = []) => ta1Client(pool, { userId, claims: true }, new Set(failing));
  /** Rulează o interogare ca utilizatorul dat, sub rolul `authenticated` (sau `anon`), cu tokenul JSON și limita rolului. */
  const query = async (userId: string | null, text: string, role: "authenticated" | "anon" = "authenticated"): Promise<Row[]> => pool.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL ROLE ${role}; SET LOCAL statement_timeout = '${role === "anon" ? "3s" : "8s"}'; SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', ${lit(userId ? JSON.stringify(ta1Claims(userId, role)) : "")}, true)`);
    return (await tx.unsafe(text)) as unknown as Row[];
  }) as Promise<Row[]>;
  const one = async <T,>(userId: string | null, text: string) => ((await query(userId, text))[0] as { r: T }).r;
  const VISIBLE = "p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL";
  /** Ce vede utilizatorul prin regulile de acces ale tabelelor, în agenția lui curentă. */
  const throughPolicies = async (userId: string, org: string, agent: string | null) => {
    const scope = `p.organization_id = ${lit(org)} AND p.organization_id = public.current_org() AND ${VISIBLE}${agent ? ` AND p.assigned_to = ${lit(agent)}` : ""}`;
    return {
      properties: await one<string[]>(userId, `SELECT coalesce(json_agg(p.id ORDER BY p.id), '[]'::json) AS r FROM public.properties p WHERE ${scope}`),
      noPhotos: await one<string[]>(userId, `SELECT coalesce(json_agg(p.id ORDER BY p.id), '[]'::json) AS r FROM public.properties p WHERE ${scope} AND NOT EXISTS (SELECT 1 FROM public.property_images i WHERE i.property_id = p.id)`),
      publications: await one<unknown[]>(userId, `SELECT coalesce(json_agg(json_build_array(s.property_id, s.a, s.l) ORDER BY s.property_id), '[]'::json) AS r FROM (
        SELECT l.property_id, min(l.published_at) AS a, min(l.published_at) FILTER (WHERE l.status IN ('published','in_feed')) AS l FROM public.portal_listings l
        WHERE l.organization_id = ${lit(org)} AND l.organization_id = public.current_org() AND l.published_at IS NOT NULL GROUP BY l.property_id) s`),
    };
  };
  /** Ce întorc funcțiile noi aceluiași utilizator. */
  const throughFunctions = async (userId: string, org: string, agent: string | null) => {
    const a = `${lit(org)}::uuid, ${lit(agent)}::uuid`;
    const publications = await one<[string, string, string | null][]>(userId, `SELECT public.home_brief_publications(${lit(org)}::uuid) AS r`);
    return {
      properties: (await one<{ id: string }[]>(userId, `SELECT public.home_brief_properties(${a}) AS r`)).map((p) => p.id),
      noPhotos: await one<string[]>(userId, `SELECT public.home_brief_properties_without_photos(${a}) AS r`),
      publications: [...publications].sort((x, y) => x[0].localeCompare(y[0])),
    };
  };
  const stamp = (rows: unknown[]) => (rows as [string, string, string | null][]).map(([p, a, l]) => [p, Date.parse(a), l ? Date.parse(l) : null]);

  beforeAll(async () => {
    pg = startSv1Pg(bin ?? "");
    root = pg.session();
    await root.unsafe(TA1_SCHEMA);
    await root.unsafe(TA1_SEED);
    await root.unsafe(TA4_SEED);
    await root.unsafe(ta1MigrationSql());
    await root.unsafe(TA3_PRODUCTION);
    version = String(((await root.unsafe("SHOW server_version"))[0] as unknown as { server_version: string }).server_version);
    limited = await ta3LimitCpus(root, 2);
    pool = pg.session(12);
    state.admin = ta1Client(pool, { userId: null, role: "service_role" }).client;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  }, 900000);
  afterAll(async () => { vi.useRealTimers(); await pg?.stop(); });

  it("datele de probă au mărimea agenției reale", async () => {
    const [row] = await root.unsafe(`SELECT (SELECT count(*)::int FROM properties p WHERE p.organization_id='${ORG_A}' AND ${VISIBLE}) AS active,
      (SELECT count(*)::int FROM property_images WHERE organization_id='${ORG_A}') AS images, (SELECT count(*)::int FROM portal_listings WHERE organization_id='${ORG_A}') AS publications,
      (SELECT count(*)::int FROM information_schema.columns WHERE table_schema='public' AND table_name='properties') AS columns`);
    expect(row).toMatchObject({ active: 2115, images: 24500, publications: 15800 });
    expect(Number((row as Row)["columns"])).toBeGreaterThanOrEqual(140);
  });

  const CASES: [string, string, string, string | null, "all" | "some" | "none"][] = [
    ["administratorul agenției", ADMIN_A, ORG_A, null, "all"],
    ["administratorul, filtrat pe un agent", ADMIN_A, ORG_A, AGENT, "some"],
    ["superadminul cu agenție", SUPER_A, ORG_A, null, "all"],
    ["agentul", AGENT, ORG_A, null, "some"],
    ["agentul care a importat anunțuri atribuite altora", IMPORTER, ORG_A, null, "some"],
    ["agentul, cerând anunțurile unui coleg", AGENT, ORG_A, IMPORTER, "none"],
    ["agentul importator, cerând anunțurile colegului căruia îi sunt atribuite", IMPORTER, ORG_A, agentA(5), "some"],
    ["contul dezactivat", INACTIVE, ORG_A, null, "some"],
    ["administratorul altei agenții, în agenția lui", ADMIN_B, ORG_B, null, "all"],
    ["administratorul altei agenții, cerând agenția mare", ADMIN_B, ORG_A, null, "none"],
    ["administratorul agenției suspendate", ADMIN_S, ORG_S, null, "none"],
    ["superadminul, cerând altă agenție decât a lui", SUPER_A, ORG_B, null, "none"],
    ["un utilizator fără profil", NOBODY, ORG_A, null, "none"],
  ];
  it.each(CASES)("%s: funcțiile noi întorc exact ce vede prin regulile de acces ale tabelelor", async (_label, user, org, agent, expected) => {
    const [policies, functions] = [await throughPolicies(user, org, agent), await throughFunctions(user, org, agent)];
    expect(functions.properties).toEqual(policies.properties);
    expect(functions.noPhotos).toEqual(policies.noPhotos);
    // Publicările sunt ale întregii agenții, oricare ar fi agentul ales.
    expect(stamp(functions.publications)).toEqual(stamp(policies.publications));
    if (expected === "none") { expect(functions.properties).toEqual([]); expect(functions.noPhotos).toEqual([]); if (!agent) expect(functions.publications).toEqual([]); }
    else expect(functions.properties.length).toBeGreaterThan(0);
    if (expected === "all" && org === ORG_A) { expect(functions.properties).toHaveLength(2115); expect(functions.noPhotos.length).toBeGreaterThan(20); expect(functions.publications.length).toBeGreaterThan(1900); }
  }, 120000);

  it("agentul vede anunțurile importate de el, dar nu pe cele importate sub altă agenție", async () => {
    const importer = await throughFunctions(IMPORTER, ORG_A, null);
    const assigned = await one<number>(IMPORTER, `SELECT count(*)::int AS r FROM public.properties p WHERE p.organization_id='${ORG_A}' AND ${VISIBLE} AND p.assigned_to='${IMPORTER}'`);
    expect(importer.properties.length).toBeGreaterThan(assigned);
    expect(importer.properties).toContain(propertyA(101));
    const agent = await throughFunctions(AGENT, ORG_A, null);
    expect(agent.properties).toContain(propertyA(2253));
    expect(agent.properties).not.toContain(propertyA(200));
  });

  it("câmpurile întoarse sunt cele din tabel, iar regulile obligatorii dau același rezultat", async () => {
    const { checkListing } = await import("@/lib/listing-check/rules");
    const got = await one<Row[]>(ADMIN_A, `SELECT public.home_brief_properties('${ORG_A}'::uuid, NULL) AS r`);
    const whole = await one<Row[]>(ADMIN_A, `SELECT json_agg(to_json(p) ORDER BY p.id) AS r FROM public.properties p WHERE p.organization_id='${ORG_A}' AND ${VISIBLE}`);
    expect(got).toHaveLength(whole.length);
    const required = (property: Row) => checkListing({ property, images: [], publications: [], portalReports: [], zoneMedianPerSqm: null, duplicateDescription: false }).issues.filter((i) => i.severity === "required").map((i) => `${i.code}|${i.message}|${i.tab}`);
    for (const [i, row] of got.entries()) {
      const full = whole[i] as Row;
      for (const [key, value] of Object.entries(row)) {
        if (key === "description") expect(value).toBe(String(full[key] ?? "").replace(/^\s+/, "").slice(0, 300) || (full[key] === null ? null : ""));
        else if (key.endsWith("_at")) expect(Date.parse(String(value))).toBe(Date.parse(String(full[key])));
        else expect(value, key).toEqual(full[key]);
      }
      expect(required(row)).toEqual(required(full));
    }
    expect(Object.keys(got[0] as Row).length).toBeLessThan(40);
  }, 120000);

  it("`anon` și PUBLIC nu pot chema funcțiile noi", async () => {
    for (const call of ["home_brief_properties('" + ORG_A + "'::uuid, NULL)", "home_brief_properties_without_photos('" + ORG_A + "'::uuid, NULL)", "home_brief_publications('" + ORG_A + "'::uuid)"]) {
      await expect(query(null, `SELECT public.${call} AS r`, "anon")).rejects.toThrow(/permission denied/);
      // Fără utilizator în token, nici rolul `authenticated` nu primește nimic.
      expect((await query(null, `SELECT public.${call} AS r`))[0]).toEqual({ r: [] });
    }
    const rights = await root.unsafe(`SELECT p.proname, p.prosecdef, p.proconfig::text AS config, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated,
      EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0) AS public FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'home_brief_%' ORDER BY 1`);
    expect(rights).toHaveLength(3);
    for (const r of rights as unknown as Row[]) expect(r).toMatchObject({ prosecdef: true, config: "{search_path=public}", anon: false, authenticated: true, public: false });
  });

  it("înainte și după, pe fiecare parte: fiecare citire nouă și lista întreagă stau sub 3 secunde", async () => {
    const rows: Row[] = [];
    const call = async (userId: string, name: string, args: Record<string, unknown>) => {
      const { client, stats } = as(userId);
      const r = await client.rpc(name, args);
      const ms = Math.round(stats.log[0]?.ms ?? 0);
      return { ms, ok: !r.error, error: r.error?.message ?? "" };
    };
    const cell = (r: { ms: number; ok: boolean; error: string }) => (r.ok ? `${r.ms} ms` : `căzută după ${r.ms} ms (${/timeout/.test(r.error) ? "limita de 8 s" : r.error.slice(0, 40)})`);
    for (const [who, user, agent] of [["administrator", ADMIN_A, null], ["agent", AGENT, AGENT]] as const) {
      const oldArgs = [["home_active_properties", { _org: ORG_A, _agent: agent }], ["home_publication_summary", { _org: ORG_A }]] as const;
      const newArgs = [["home_brief_properties", { _org: ORG_A, _agent: agent }], ["home_brief_properties_without_photos", { _org: ORG_A, _agent: agent }], ["home_brief_publications", { _org: ORG_A }]] as const;
      const oldAlone = []; for (const [n, a] of oldArgs) oldAlone.push(await call(user, n, a));
      const oldTogether = await Promise.all(oldArgs.map(([n, a]) => call(user, n, a)));
      const newAlone = []; for (const [n, a] of newArgs) newAlone.push(await call(user, n, a));
      const newTogether = await Promise.all(newArgs.map(([n, a]) => call(user, n, a)));
      rows.push(
        { cine: who, parte: "anunțuri (înainte: împreună cu semnul „fără poze”)", "înainte, singură": cell(oldAlone[0]!), "înainte, deodată": cell(oldTogether[0]!), "după, singură": cell(newAlone[0]!), "după, deodată": cell(newTogether[0]!) },
        { cine: who, parte: "anunțuri fără poze", "înainte, singură": "în citirea anunțurilor", "înainte, deodată": "în citirea anunțurilor", "după, singură": cell(newAlone[1]!), "după, deodată": cell(newTogether[1]!) },
        { cine: who, parte: "publicări", "înainte, singură": cell(oldAlone[1]!), "înainte, deodată": cell(oldTogether[1]!), "după, singură": cell(newAlone[2]!), "după, deodată": cell(newTogether[2]!) },
      );
      for (const r of [...newAlone, ...newTogether]) { expect(r.ok).toBe(true); expect(r.ms).toBeLessThan(3000); }
      // Lista întreagă, ca pe Acasă (prețurile cerute separat) și ca la Habi (într-o singură cerere).
      for (const [label, prices] of [["lista de pe Acasă", "stored"], ["lista lui Habi", "budget"]] as const) {
        const { client, stats } = as(user);
        const started = performance.now();
        const list = await loadDailyBrief(client, ORG_A, user, NOW, undefined, { prices });
        const ms = Math.round(performance.now() - started);
        expect(list.partial).toBeUndefined();
        expect(list.failed).toBeUndefined();
        expect(list.actions.length).toBeGreaterThan(20);
        expect(ms).toBeLessThan(3000);
        const slowest = [...stats.log].sort((a, b) => b.ms - a.ms)[0];
        rows.push({ cine: who, parte: `${label}, toate părțile`, "înainte, singură": "", "înainte, deodată": "", "după, singură": `${ms} ms · ${list.actions.length} acțiuni`, "după, deodată": `cea mai lentă citire: ${slowest?.what} · ${Math.round(slowest?.ms ?? 0)} ms` });
      }
      const started = performance.now();
      const step = await loadPriceActions(as(user).client, ORG_A, user, NOW, undefined, { priceBudgetMs: 5000 });
      rows.push({ cine: who, parte: "pasul de prețuri", "înainte, singură": "", "înainte, deodată": "", "după, singură": `${Math.round(performance.now() - started)} ms · ${step.actions.length} acțiuni`, "după, deodată": "" });
    }
    console.log(`TA4: PostgreSQL ${version}, ${limited ? "două procesoare" : "fără limită de procesoare"}, token JSON, ${2115} anunțuri, 24.500 de poze, 15.800 de publicări.`);
    console.table(rows);
  }, 600000);

  it("o parte căzută nu le oprește pe celelalte; numele ei ajunge în jurnal, cu durata, și în `daily_briefs.data.failed`", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const full = await loadDailyBrief(as(ADMIN_A).client, ORG_A, ADMIN_A, NOW, undefined, { prices: "stored" });
      // Doar semnul „fără poze” lipsește: celelalte reguli ale anunțurilor se aplică, restul listei este neschimbat.
      const noPhotos = await loadDailyBrief(as(ADMIN_A, ["home_brief_properties_without_photos"]).client, ORG_A, ADMIN_A, NOW, undefined, { prices: "stored" });
      expect(noPhotos.partial).toBe(true);
      expect(noPhotos.failed).toEqual(["photos"]);
      expect(kinds(noPhotos.actions)["required"]).toBeGreaterThan(0);
      expect(kinds(noPhotos.actions)["required"]).toBeLessThan(kinds(full.actions)["required"] ?? 0);
      for (const kind of ["new_lead", "overdue", "viewing", "match", "contract", "map"]) expect(kinds(noPhotos.actions)[kind], kind).toBe(kinds(full.actions)[kind]);
      // Un anunț rămas fără acțiunea „date lipsă” își arată acțiunea următoare ca prioritate, ca la orice listă.
      for (const kind of ["old_listing", "owner", "collaboration"]) expect(kinds(noPhotos.actions)[kind] ?? 0, kind).toBeGreaterThanOrEqual(kinds(full.actions)[kind] ?? 0);
      expect(noPhotos.actions.some((a) => a.reason.includes("Anunțul nu are nicio poză"))).toBe(false);
      expect(logged.mock.calls.flat().join("\n")).toMatch(/partea „photos” nu s-a încărcat după \d+ ms: simulat/);
      // Publicările căzute: anunțurile cu date lipsă și semnul „fără poze” rămân.
      const noPublications = await loadDailyBrief(as(ADMIN_A, ["home_brief_publications"]).client, ORG_A, ADMIN_A, NOW, undefined, { prices: "stored" });
      expect(noPublications.failed).toEqual(["publications"]);
      expect(kinds(noPublications.actions)["required"]).toBe(kinds(full.actions)["required"]);
      expect(kinds(noPublications.actions)["old_listing"]).toBeUndefined();
      // Anunțurile căzute: lead-urile, activitățile și contractele rămân.
      const noProperties = await loadDailyBrief(as(ADMIN_A, ["home_brief_properties"]).client, ORG_A, ADMIN_A, NOW, undefined, { prices: "stored" });
      expect(noProperties.failed).toEqual(["properties"]);
      expect(kinds(noProperties.actions)["required"]).toBeUndefined();
      expect(kinds(noProperties.actions)["contract"]).toBe(kinds(full.actions)["contract"]);
      expect(kinds(noProperties.actions)["new_lead"]).toBe(kinds(full.actions)["new_lead"]);
      // În jurnal: numele părții, durata și eroarea; niciun nume de client, telefon sau titlu de anunț.
      const lines = logged.mock.calls.flat().join("\n");
      expect(lines).not.toMatch(/Client inventat|Apartament inventat|exemplu\.invalid/);
      // Lista salvată spune ce părți au căzut; la următoarea încărcare reușită, semnul dispare.
      await root.unsafe("DELETE FROM public.daily_briefs");
      const saved = await dailyActions(as(ADMIN_A, ["home_brief_properties", "home_brief_publications"]).client, ADMIN_A, { prices: "stored" });
      expect(saved.data.partial).toBe(true);
      expect(saved.data.failed).toEqual(["properties", "publications"]);
      const stored = async () => ((await root.unsafe(`SELECT data->'failed' AS failed, data->'partial' AS partial FROM public.daily_briefs WHERE user_id='${ADMIN_A}'`))[0] as unknown as Row);
      expect(await stored()).toEqual({ failed: ["properties", "publications"], partial: true });
      const again = await dailyActions(as(ADMIN_A).client, ADMIN_A, { prices: "stored" });
      expect(again.data.failed).toBeUndefined();
      expect(await stored()).toEqual({ failed: null, partial: null });
    } finally { logged.mockRestore(); await root.unsafe("DELETE FROM public.daily_briefs"); }
  }, 120000);
});
