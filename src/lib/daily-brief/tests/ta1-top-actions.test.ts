/**
 * TA1 — „Top acțiuni” la o agenție mare, pe un PostgreSQL local, temporar, cu date inventate: 2.100 de anunțuri active,
 * 25.000 de poze, 16.000 de publicări și 300 de lead-uri, sub aceleași politici de acces ca tabelele reale.
 * Încărcarea de dinainte (copia din `ta1-legacy.ts`) și cea nouă rulează pe aceleași date și trebuie să dea aceleași
 * acțiuni, texte și ordine. Fără o instalare PostgreSQL găsită, testele cu bază de date se sar.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type postgres from "postgres";
import { startSv1Pg, type Sv1Pg } from "./sv1-pg";
import { ADMIN_A, ADMIN_B, AGENT_B, ORG_A, ORG_B, SIZES, TA1_NOW, TA1_SCHEMA, TA1_SEED, agentA, propertyA, ta1Client, ta1MigrationSql, ta1PgBin, type Ta1Stats } from "./ta1-db";
import { checkListing, type CheckImage } from "@/lib/listing-check/rules";
import type { HomeAction } from "../actions";

const state = vi.hoisted(() => ({ admin: null as unknown, acp: true }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async (_org: string, key: string) => (key === "ai_daily_brief" ? false : key === "acp_ai" ? state.acp : true) }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return state.admin; } }));
vi.mock("../sentence.server", () => ({ generateDailyRanking: async () => null }));
import { loadDailyBrief, type LoadedBrief } from "../data.server";
import { cachedDailyActions, dailyActions } from "../service.server";
import { ignoreActionGroup, saveActionPreference } from "../preferences.server";
import { legacyLoadDailyBrief } from "./ta1-legacy";

const bin = ta1PgBin();
/** `TA1_FULL=1`: etalonul administratorului rulează și estimările vechi de preț (câteva minute, mii de cereri). */
const FULL = process.env["TA1_FULL"] === "1";
const NOW = new Date(TA1_NOW);
const AGENT = agentA(3);
type Run = { label: string; requests: number; rows: number; ms: number; actions: number };
const runs: Run[] = [];
const kinds = (actions: HomeAction[]) => { const out: Record<string, number> = {}; for (const a of actions) out[a.kind] = (out[a.kind] ?? 0) + 1; return out; };

describe.skipIf(!bin)("„Top acțiuni” la o agenție mare", () => {
  let pg: Sv1Pg;
  let root: postgres.Sql, pool: postgres.Sql;
  const as = (userId: string, failing: string[] = []) => ta1Client(pool, { userId }, new Set(failing));
  const timed = async <T extends { actions: HomeAction[] }>(label: string, stats: Ta1Stats, run: () => Promise<T>) => {
    const started = performance.now();
    const result = await run();
    runs.push({ label, requests: stats.requests, rows: stats.rows, ms: Math.round(performance.now() - started), actions: result.actions.length });
    return result;
  };
  const before: Record<string, HomeAction[]> = {};
  /** Lista nouă a administratorului, cu estimări de preț: reperul testelor de mai jos. */
  let reference: HomeAction[] = [];
  let indexMs = 0;

  beforeAll(async () => {
    pg = startSv1Pg(bin ?? "");
    root = pg.session();
    pool = pg.session(12);
    await root.unsafe(TA1_SCHEMA);
    await root.unsafe(TA1_SEED);
    state.admin = ta1Client(pool, { userId: null, role: "service_role" }).client;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    // Înainte de TA1: fără funcțiile și indexurile noi, cu încărcarea veche.
    for (const [label, user, agent] of [["administrator", ADMIN_A, undefined], ["agent", AGENT, undefined], ["administrator, filtrat pe un agent", ADMIN_A, AGENT]] as const) {
      const { client, stats } = as(user);
      // Fără TA1_FULL, etalonul administratorului pe toată agenția rulează fără estimările vechi de preț (câte ~30 de
      // cereri pe anunț); estimările sunt comparate pe lista agentului și pe lista filtrată a administratorului.
      state.acp = FULL || label !== "administrator";
      before[label] = (await timed(`înainte · ${label}${state.acp ? "" : " (fără estimări de preț)"}`, stats, () => legacyLoadDailyBrief(client, ORG_A, user, NOW, agent))).actions;
    }
    state.acp = true;
    const started = performance.now();
    await root.unsafe(ta1MigrationSql());
    indexMs = Math.round(performance.now() - started);
    await root.unsafe("ANALYZE");
  }, 900000);
  afterAll(async () => {
    vi.useRealTimers();
    console.table(runs);
    console.log(`TA1: funcțiile și indexurile noi au fost create în ${indexMs} ms pe datele de probă.`);
    await pg?.stop();
  });

  it("datele de probă au mărimea cerută", async () => {
    const [row] = await root.unsafe(`SELECT (SELECT count(*)::int FROM properties WHERE organization_id='${ORG_A}' AND status='active' AND deleted_at IS NULL AND archived_at IS NULL) AS active,
      (SELECT count(*)::int FROM property_images WHERE organization_id='${ORG_A}') AS images, (SELECT count(*)::int FROM portal_listings WHERE organization_id='${ORG_A}') AS publications,
      (SELECT count(*)::int FROM leads WHERE organization_id='${ORG_A}') AS leads`);
    expect(row).toEqual({ active: SIZES.active, images: SIZES.images, publications: SIZES.publications, leads: SIZES.leads });
  });

  it.each([["administrator", ADMIN_A, undefined], ["agent", AGENT, undefined], ["administrator, filtrat pe un agent", ADMIN_A, AGENT]] as const)(
    "%s: aceleași acțiuni, texte și ordine ca înainte, sub 3 secunde", async (label, user, agent) => {
      const old = before[label] ?? [];
      expect(old.length).toBeGreaterThan(20);
      if (label === "administrator" && !FULL) {
        state.acp = false;
        try { expect((await loadDailyBrief(as(user).client, ORG_A, user, NOW, agent)).actions).toEqual(old); } finally { state.acp = true; }
      }
      const { client, stats } = as(user);
      const result = await timed(`după · ${label}`, stats, () => loadDailyBrief(client, ORG_A, user, NOW, agent));
      expect(result.partial).toBeUndefined();
      expect(result.pricePending).toBeUndefined();
      if (label === "administrator") reference = result.actions;
      if (label !== "administrator" || FULL) expect(result.actions).toEqual(old);
      if (process.env["TA1_LOG"]) console.table([...stats.log].sort((a, b) => b.ms - a.ms).slice(0, 14).map((l) => ({ ...l, ms: Math.round(l.ms) })));
      const run = runs.at(-1);
      expect(run?.ms).toBeLessThan(3000);
      // Pozele, publicările și evenimentele lead-urilor vin fiecare într-o singură cerere, nu rând cu rând.
      for (const name of ["home_brief_properties", "home_brief_properties_without_photos", "home_brief_publications", "home_lead_event_summary"]) expect(stats.log.filter((l) => l.what === `${name} rpc`)).toHaveLength(1);
      for (const table of ["properties", "property_images", "portal_listings", "lead_events"]) expect(stats.log.some((l) => l.what.startsWith(`${table} `))).toBe(false);
    }, 120000);

  it("lista administratorului atinge fiecare tip de acțiune pe care datele îl pot produce", () => {
    const found = kinds(reference);
    for (const kind of ["qualified_lead", "new_lead", "overdue", "viewing", "match", "price_review", "required", "old_listing", "owner", "contract", "collaboration", "map"]) expect(found[kind] ?? 0, kind).toBeGreaterThan(0);
  });

  it("agentul vede doar acțiunile lui, iar altă agenție nu vede nimic din agenția mare", async () => {
    const agent = await loadDailyBrief(as(AGENT).client, ORG_A, AGENT, NOW);
    expect(agent.isAdmin).toBe(false);
    expect(agent.agents).toEqual([]);
    expect(agent.actions.filter((a) => a.kind !== "map").every((a) => a.agentId === AGENT)).toBe(true);
    await expect(loadDailyBrief(as(AGENT).client, ORG_A, AGENT, NOW, agentA(4))).rejects.toThrow("Nu ai acces la acțiunile altui agent.");
    await expect(loadDailyBrief(as(ADMIN_A).client, ORG_A, ADMIN_A, NOW, AGENT_B)).rejects.toThrow("Agentul nu aparține agenției.");
    // Administratorul agenției B, cerând datele agenției A: politicile nu îi dau niciun rând.
    const foreign = as(ADMIN_B).client;
    for (const [name, args] of [["home_brief_properties", { _org: ORG_A, _agent: null }], ["home_brief_publications", { _org: ORG_A }], ["home_lead_event_summary", { _org: ORG_A }]] as const) {
      expect((await foreign.rpc(name, args)).data, name).toEqual([]);
    }
    const ids = (reference).filter((a) => a.kind !== "map").slice(0, 200).map((a) => a.id);
    expect((await foreign.rpc("home_actions_visible", { _org: ORG_A, _scope: null, _ids: ids })).data).toEqual([]);
    expect((await foreign.rpc("home_actions_visible", { _org: ORG_B, _scope: null, _ids: ids })).data).toEqual([]);
    const own = await loadDailyBrief(foreign, ORG_B, ADMIN_B, NOW);
    expect(own.actions.length).toBeGreaterThan(0);
    expect(own.actions.some((a) => a.id.includes("-0003-") || a.id.includes("-000a-"))).toBe(false);
    // Numărătoarea de lead-uri pe anunț este doar a serverului.
    const denied = await as(AGENT).client.rpc("home_properties_with_recent_leads", { _org: ORG_A, _since: TA1_NOW });
    expect(denied.error?.message).toMatch(/permission denied/);
  }, 60000);

  it("o parte căzută nu ascunde lista: restul acțiunilor apar, cu marcajul de listă incompletă și eroarea reală în jurnal", async () => {
    const full = reference;
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      // Anunțurile și pozele lor vin împreună: fără ele lipsesc acțiunile pe anunț, dar lead-urile și contractele apar.
      const noProperties = await loadDailyBrief(as(ADMIN_A, ["home_brief_properties"]).client, ORG_A, ADMIN_A, NOW);
      expect(noProperties.partial).toBe(true);
      for (const kind of ["required", "price_review", "old_listing", "owner"]) expect(kinds(noProperties.actions)[kind], kind).toBeUndefined();
      expect(kinds(noProperties.actions)["contract"]).toBe(kinds(full)["contract"]);
      expect(kinds(noProperties.actions)["overdue"]).toBeGreaterThan(0);
      expect(noProperties.actions.length).toBeGreaterThan(50);
      expect(logged.mock.calls.flat().join("\n")).toMatch(/partea „properties” nu s-a încărcat după \d+ ms: simulat: home_brief_properties rpc a eșuat/);
      logged.mockClear();
      // Fără lead-uri nu se poate spune „fără lead-uri” sau „cerere necontactată”: acele tipuri nu se afișează deloc.
      const noLeads = await loadDailyBrief(as(ADMIN_A, ["leads"]).client, ORG_A, ADMIN_A, NOW);
      expect(noLeads.partial).toBe(true);
      expect(kinds(noLeads.actions)["old_listing"]).toBeUndefined();
      expect(kinds(noLeads.actions)["new_lead"]).toBeUndefined();
      expect(kinds(noLeads.actions)["contract"]).toBe(kinds(full)["contract"]);
      expect(logged.mock.calls.flat().join("\n")).toMatch(/partea „leads”/);
      const noEvents = await loadDailyBrief(as(ADMIN_A, ["home_lead_event_summary"]).client, ORG_A, ADMIN_A, NOW);
      expect(noEvents.partial).toBe(true);
      expect(kinds(noEvents.actions)["new_lead"]).toBeUndefined();
      // Preferințele și rolul rămân obligatorii: fără ele lista nu poate respecta alegerile și accesul utilizatorului.
      await expect(loadDailyBrief(as(ADMIN_A, ["home_action_preferences"]).client, ORG_A, ADMIN_A, NOW)).rejects.toThrow("Acțiunile nu au putut fi încărcate.");
    } finally { logged.mockRestore(); }
  }, 60000);

  it("estimările de preț au limită de timp: ce nu încape rămâne pentru încărcarea următoare, care continuă din ce s-a păstrat", async () => {
    const full = (reference).filter((a) => a.kind === "price_review");
    expect(full.length).toBeGreaterThan(5);
    const first = as(ADMIN_A);
    const none = await loadDailyBrief(first.client, ORG_A, ADMIN_A, NOW, undefined, { priceBudgetMs: 0 });
    expect(none.partial).toBeUndefined();
    expect(none.pricePending).toBeGreaterThan(full.length);
    expect(none.actions.some((a) => a.kind === "price_review")).toBe(false);
    expect(none.actions.length).toBeGreaterThan(100);
    // Lead-urile pe anunț: o singură cerere pentru toate anunțurile.
    expect(first.stats.log.filter((l) => l.what.startsWith("leads ")).length).toBe(1);
    const admin = state.admin as { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: string[] }> };
    const withLeads = (await admin.rpc("home_properties_with_recent_leads", { _org: ORG_A, _since: new Date(NOW.getTime() - 30 * 86400000).toISOString() })).data;
    expect(withLeads.length).toBeGreaterThan(50);
    // O încărcare completă păstrează estimările; următoarea le folosește fără să mai citească piața.
    const done = await loadDailyBrief(as(ADMIN_A).client, ORG_A, ADMIN_A, NOW);
    expect(done.pricePending).toBeUndefined();
    expect(Object.keys(done.priceCache?.items ?? {}).length).toBeGreaterThan(full.length);
    expect(Object.keys(done.priceCache?.items ?? {}).some((id) => withLeads.includes(id))).toBe(false);
    await root.unsafe(`DELETE FROM daily_briefs WHERE user_id='${ADMIN_A}'`);
    await root`INSERT INTO daily_briefs(user_id, organization_id, brief_date, data) VALUES(${ADMIN_A}, ${ORG_A}, '2026-12-30', ${root.json({ version: 2, actions: [], priceCache: done.priceCache } as never)})`;
    const next = as(ADMIN_A, ["home_price_pool"]);
    const reused = await loadDailyBrief(next.client, ORG_A, ADMIN_A, NOW);
    expect(reused.partial).toBeUndefined();
    expect(reused.actions).toEqual(reference);
    expect(next.stats.log.some((l) => l.what === "home_price_pool rpc")).toBe(false);
    // Un anunț modificat între timp nu mai folosește estimarea păstrată.
    const changed = Object.keys(done.priceCache?.items ?? {})[0] ?? "";
    await root.unsafe(`UPDATE properties SET updated_at = updated_at + interval '1 second' WHERE id='${changed}'`);
    const again = as(ADMIN_A);
    await loadDailyBrief(again.client, ORG_A, ADMIN_A, NOW);
    expect(again.stats.log.filter((l) => l.what === "home_price_pool rpc")).toHaveLength(1);
    await root.unsafe(`UPDATE properties SET updated_at = updated_at - interval '1 second' WHERE id='${changed}'; DELETE FROM daily_briefs WHERE user_id='${ADMIN_A}'`);
  }, 120000);

  it("„Ignoră” și „Amână” verifică doar accesul la acțiune, fără să recalculeze lista", async () => {
    const mine = (before["agent"] ?? []).filter((a) => a.kind !== "map");
    const foreign = (reference).find((a) => a.agentId && a.agentId !== AGENT && a.kind === "required");
    expect(mine.length).toBeGreaterThan(3);
    expect(foreign).toBeDefined();
    const agent = as(AGENT);
    expect(await saveActionPreference(agent.client, AGENT, { actionId: mine[0]?.id ?? "", mode: "ignore" }, NOW)).toEqual({ ok: true });
    expect(await saveActionPreference(agent.client, AGENT, { actionId: mine[1]?.id ?? "", mode: "snooze" }, NOW)).toEqual({ ok: true });
    expect(agent.stats.requests).toBeLessThanOrEqual(8);
    expect(agent.stats.log.some((l) => /^(properties|leads|activities|listings) select/.test(l.what))).toBe(false);
    const saved = await root.unsafe(`SELECT action_key, ignored, snoozed_until FROM home_action_preferences WHERE user_id='${AGENT}' ORDER BY ignored DESC`);
    expect(saved.map((r) => [r["action_key"], r["ignored"]])).toEqual([[mine[0]?.id, true], [mine[1]?.id, false]]);
    expect(new Date(saved[1]?.["snoozed_until"] as string).toISOString()).toBe(new Date(NOW.getTime() + 86400000).toISOString());
    // Acțiunea altui agent, o acțiune inventată și lista altui agent sunt refuzate.
    await expect(saveActionPreference(agent.client, AGENT, { actionId: foreign?.id ?? "", mode: "ignore" })).rejects.toThrow("Acțiunea nu este disponibilă.");
    await expect(saveActionPreference(agent.client, AGENT, { actionId: "required:nu-exista", mode: "ignore" })).rejects.toThrow("Acțiunea nu este disponibilă.");
    await expect(saveActionPreference(agent.client, AGENT, { actionId: mine[2]?.id ?? "", mode: "ignore", agentId: agentA(4) })).rejects.toThrow("Nu ai acces la acțiunile altui agent.");
    await expect(saveActionPreference(as(ADMIN_B).client, ADMIN_B, { actionId: mine[2]?.id ?? "", mode: "ignore" })).rejects.toThrow("Acțiunea nu este disponibilă.");
    // Acțiunile ignorate și amânate nu mai apar la încărcarea următoare.
    const after = await loadDailyBrief(as(AGENT).client, ORG_A, AGENT, NOW);
    expect(after.actions.some((a) => a.id === mine[0]?.id || a.id === mine[1]?.id)).toBe(false);
    // „Ignoră toate”: doar tipul ales și doar acțiunile la care agentul are acces.
    const required = mine.filter((a) => a.kind === "required").map((a) => a.id);
    const group = as(AGENT);
    const result = await ignoreActionGroup(group.client, AGENT, { kind: "required", actionIds: [...required, foreign?.id ?? "", mine.find((a) => a.kind !== "required")?.id ?? ""] });
    expect(result).toEqual({ ok: true, ignored: required.length });
    expect(group.stats.requests).toBeLessThanOrEqual(5);
    const [count] = await root.unsafe(`SELECT count(*)::int AS n FROM home_action_preferences WHERE user_id='${AGENT}' AND ignored AND action_key LIKE 'required:%'`);
    expect(count?.["n"]).toBe(new Set([...required, mine[0]?.id].filter((id) => id?.startsWith("required:"))).size);
    // Administratorul, pe lista unui agent: doar acțiunile acelui agent.
    await expect(saveActionPreference(as(ADMIN_A).client, ADMIN_A, { actionId: foreign?.id ?? "", mode: "ignore", agentId: AGENT })).rejects.toThrow("Acțiunea nu este disponibilă.");
    expect(await saveActionPreference(as(ADMIN_A).client, ADMIN_A, { actionId: mine[3]?.id ?? "", mode: "ignore", agentId: AGENT })).toEqual({ ok: true });
    await root.unsafe(`DELETE FROM home_action_preferences WHERE user_id='${AGENT}' OR (user_id='${ADMIN_A}' AND action_key='${mine[3]?.id}')`);
  }, 60000);

  it("la deschidere apare lista de azi păstrată, fără acțiunile la care utilizatorul nu mai are acces sau pe care le-a ignorat", async () => {
    await root.unsafe(`DELETE FROM daily_briefs`);
    expect(await cachedDailyActions(as(AGENT).client, AGENT)).toBeNull();
    const fresh = await dailyActions(as(AGENT).client, AGENT);
    expect(fresh.data.actions).toEqual(before["agent"]);
    expect("priceCache" in fresh.data).toBe(false);
    const cached = as(AGENT);
    const shown = await timed("lista păstrată · agent", cached.stats, async () => (await cachedDailyActions(cached.client, AGENT))?.data ?? { actions: [] });
    expect(shown.actions).toEqual(fresh.data.actions);
    expect(cached.stats.requests).toBeLessThanOrEqual(5);
    // Un anunț mutat la alt agent și o acțiune ignorată dispar din lista păstrată, fără recalculare.
    const moved = fresh.data.actions.find((a) => a.kind === "required");
    const ignored = fresh.data.actions.find((a) => a.kind === "new_lead");
    expect(moved && ignored).toBeTruthy();
    const property = moved?.id.split(":")[1] ?? "";
    await root.unsafe(`UPDATE properties SET assigned_to='${agentA(4)}' WHERE id='${property}'`);
    await saveActionPreference(as(AGENT).client, AGENT, { actionId: ignored?.id ?? "", mode: "ignore" });
    const later = await cachedDailyActions(as(AGENT).client, AGENT);
    expect(later?.data.actions.some((a) => a.id.endsWith(property))).toBe(false);
    expect(later?.data.actions.some((a) => a.id === ignored?.id)).toBe(false);
    expect(later?.data.actions.length).toBe(fresh.data.actions.filter((a) => !a.id.endsWith(property) && a.id !== ignored?.id).length);
    // Lista păstrată a altui utilizator nu este niciodată citită.
    expect(await cachedDailyActions(as(agentA(5)).client, agentA(5))).toBeNull();
    await root.unsafe(`UPDATE properties SET assigned_to='${AGENT}' WHERE id='${property}'; DELETE FROM home_action_preferences WHERE user_id='${AGENT}'; DELETE FROM daily_briefs`);
  }, 60000);

  it("administratorul: lista se păstrează cu estimările de preț, iar a doua încărcare este la fel", async () => {
    const first = as(ADMIN_A);
    const one = await timed("după · administrator, cu salvare (prima încărcare a zilei)", first.stats, async () => (await dailyActions(first.client, ADMIN_A)).data);
    expect(one.actions).toEqual(reference);
    const second = as(ADMIN_A);
    const two = await timed("după · administrator, a doua încărcare a zilei", second.stats, async () => (await dailyActions(second.client, ADMIN_A)).data);
    expect(two.actions).toEqual(one.actions);
    expect(second.stats.log.some((l) => l.what === "home_price_pool rpc")).toBe(false);
    expect(runs.at(-1)?.ms).toBeLessThan(3000);
    const cached = as(ADMIN_A);
    const shown = await timed("lista păstrată · administrator", cached.stats, async () => (await cachedDailyActions(cached.client, ADMIN_A))?.data ?? { actions: [] });
    expect(shown.actions).toEqual(one.actions);
    expect(runs.at(-1)?.ms).toBeLessThan(1000);
    await root.unsafe(`DELETE FROM daily_briefs`);
  }, 120000);

  it("indexurile noi sunt folosite de citirile pentru care au fost adăugate", async () => {
    const plan = async (query: string) => (await root.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${ADMIN_A}', true)`);
      return tx.unsafe(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) ${query}`);
    })).map((r) => r["QUERY PLAN"]).join("\n");
    expect(await plan(`SELECT p.id FROM properties p WHERE p.organization_id='${ORG_A}' AND p.status='active' AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.organization_id='${ORG_A}' AND i.property_id=p.id)`)).toContain("property_images_org_property_idx");
    expect(await plan(`SELECT e.lead_id, max(e.created_at) FROM lead_events e WHERE e.organization_id='${ORG_A}' AND e.actor_id IS NOT NULL GROUP BY e.lead_id`)).toContain("lead_events_org_actor_lead_idx");
    const pool = await plan(`SELECT l.id FROM listings l WHERE l.city='București' AND l.source <> 'facebook' AND l.price > 0 AND l.surface >= 30 AND l.surface <= 125`);
    expect(pool).toContain("listings_city_first_seen_idx");
    expect(pool).not.toContain("Seq Scan on listings");
    expect(await plan(`SELECT id FROM listings WHERE city IN ('București','Cluj-Napoca','Iași','Brașov') AND is_owner = true AND source <> 'facebook' AND first_seen_at >= '2026-12-29T10:00:00Z' ORDER BY id LIMIT 500`)).toContain("listings_city_first_seen_idx");
  }, 60000);
});

describe("TA1 — reguli care nu depind de baza de date", () => {
  const sql = ta1MigrationSql();
  it("migrarea adaugă numai indexuri și funcții de citire, toate cu drepturile celui care le cheamă", () => {
    const statements = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n").split(/;\s*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
    const body = /\$\$[\s\S]*?\$\$/g;
    for (const statement of sql.replace(/--.*$/gm, "").replace(body, "$$$$").split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter(Boolean)) {
      expect(statement, statement).toMatch(/^(SET LOCAL lock_timeout = '5s'|CREATE INDEX IF NOT EXISTS |CREATE OR REPLACE FUNCTION public\.home_|REVOKE ALL ON FUNCTION public\.home_|GRANT EXECUTE ON FUNCTION public\.home_|DROP FUNCTION IF EXISTS public\.home_properties_without_images\(uuid, uuid\)$)/);
    }
    expect(statements.length).toBeGreaterThan(10);
    const functions = sql.match(/CREATE OR REPLACE FUNCTION[\s\S]*?\$\$[\s\S]*?\$\$/g) ?? [];
    // Șapte din TA1, una din TA2 (`home_price_acp`) și trei din TA4 (`home_brief_*`).
    expect(functions).toHaveLength(11);
    const definer = functions.filter((fn) => fn.includes("public.home_brief_"));
    expect(definer).toHaveLength(3);
    for (const fn of functions) {
      expect(fn).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|ALTER|DROP|POLICY)\b/i);
      if (!definer.includes(fn)) { expect(fn).toContain("STABLE SECURITY INVOKER SET search_path = public"); expect(fn).not.toMatch(/SECURITY DEFINER/); continue; }
      // TA4: drepturile apelantului sunt aplicate în funcție, o singură dată; agenția este mereu cea curentă a lui.
      expect(fn).toContain("STABLE SECURITY DEFINER SET search_path = public");
      expect(fn).toMatch(/auth\.uid\(\) IS NULL|v_uid IS NULL/);
      expect(fn).toContain("v_org := public.current_org();");
      expect(fn).toContain("IF v_org IS NULL OR _org IS DISTINCT FROM v_org THEN RETURN");
    }
    for (const name of ["home_brief_properties(uuid, uuid)", "home_brief_properties_without_photos(uuid, uuid)", "home_brief_publications(uuid)"]) expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name} FROM PUBLIC, anon;`);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS \w+ ON public\.property_images \(organization_id, property_id\)/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.home_properties_with_recent_leads\(uuid, timestamptz\) FROM PUBLIC, anon, authenticated/);
  });

  it("singura regulă obligatorie care depinde de poze este „Anunțul nu are nicio poză”", () => {
    const one: CheckImage = { isPrimary: true, isConfidential: false, includeInPublish: true, storagePath: null, sourceUrl: null, url: null };
    const image = (over: Partial<CheckImage>): CheckImage => ({ isPrimary: false, isConfidential: false, includeInPublish: true, storagePath: "a.jpg", sourceUrl: null, url: "https://exemplu.invalid/a.jpg", ...over });
    const galleries: CheckImage[][] = [
      [image({})], [image({ isConfidential: true })], [image({ includeInPublish: false }), image({ includeInPublish: false })],
      [image({}), image({}), image({ sourceUrl: "https://exemplu.invalid/s.jpg" }), image({ sourceUrl: "https://exemplu.invalid/s.jpg" })],
      Array.from({ length: 40 }, (_, i) => image({ storagePath: `p/${i}.jpg`, isPrimary: i === 0 })),
    ];
    const properties = [
      { title: "Apartament cu 3 camere în zona centrală", description: "Descriere. ".repeat(40), property_type: "apartment", status: "active", publish_status: "published", price: 100000, usable_surface: 60, rooms: 3, floor: 2, building_floors: 8, lat: 44.4, lng: 26.1, for_sale: true, sale_price: 100000 },
      { title: "Scurt", property_type: "house", status: "active", publish_status: "draft" },
      { title: "Teren intravilan de vânzare, 500 mp", property_type: "land", status: "active", for_rent: true },
    ];
    const required = (property: Record<string, unknown>, images: CheckImage[]) => checkListing({ property, images, publications: [], portalReports: [], zoneMedianPerSqm: null, duplicateDescription: false }).issues.filter((i) => i.severity === "required");
    for (const property of properties) {
      for (const gallery of galleries) expect(required(property, gallery)).toEqual(required(property, [one]));
      const without = required(property, []);
      expect(without.filter((i) => i.code === "photos_none")).toHaveLength(1);
      expect(without.filter((i) => i.code !== "photos_none")).toEqual(required(property, [one]));
    }
    // Încărcarea nu mai citește pozele una câte una.
    const source = readFileSync("src/lib/daily-brief/data.server.ts", "utf8");
    expect(source).not.toMatch(/from\('(property_images|portal_listings|lead_events)'\)/);
  });
});
