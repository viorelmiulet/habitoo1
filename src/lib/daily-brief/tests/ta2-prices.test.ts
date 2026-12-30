/**
 * TA2 — „Top acțiuni”: lista principală nu mai așteaptă estimările de preț. Pe un PostgreSQL local, temporar, cu date
 * inventate: o agenție cu 106 anunțuri (62 publicate de peste 30 de zile, fără lead-uri recente) și una cu 2.100 (213).
 * Lista plus acțiunile de preț sosite după ea trebuie să dea exact lista încărcării de dinainte de TA1
 * (`ta1-legacy.ts`). Fără o instalare PostgreSQL găsită, testele cu bază de date se sar.
 */
import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type postgres from "postgres";
import { startSv1Pg, type Sv1Pg } from "./sv1-pg";
import { ADMIN_A, ADMIN_B, ORG_A, TA1_NOW, TA1_SCHEMA, TA1_SEED, agentA, ta1Client, ta1MigrationSql, ta1PgBin, type Ta1Stats } from "./ta1-db";
import { mergePriceActions, type HomeAction } from "../actions";

const state = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/ai/features/features.server", () => ({ isAiFeatureEnabled: async (_org: string, key: string) => key !== "ai_daily_brief" }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return state.admin; } }));
vi.mock("../sentence.server", () => ({ generateDailyRanking: async () => null }));
import { BriefStopped, loadDailyBrief, loadPriceActions } from "../data.server";
import { cachedDailyActions, dailyActions, dailyPriceActions, SHARE_MS } from "../service.server";
import { legacyLoadDailyBrief } from "./ta1-legacy";

const bin = ta1PgBin();
/** `TA2_FULL=1`: și etalonul vechi al administratorului agenției mari, cu estimările rând cu rând (câteva minute). */
const FULL = process.env["TA2_FULL"] === "1";
const NOW = new Date(TA1_NOW);
const id = (kind: number, n: number) => `00000000-0000-4000-${kind.toString(16).padStart(4, "0")}-${String(n).padStart(12, "0")}`;
const ORG_C = id(1, 3);
const ADMIN_C = id(2, 201);
const AGENT_C = id(2, 202);
/** Un agent ale cărui anunțuri vechi au prețul peste piață, ca lista lui să aibă acțiuni de preț. */
const AGENT_A = agentA(1);
const OLD = { small: 62, large: 213 } as const;

/** Agenția mică (106 anunțuri, 62 vechi fără lead-uri) și agenția mare adusă la exact 213 anunțuri vechi fără lead-uri. */
const TA2_SEED = `
INSERT INTO public.organizations(id) VALUES ('${ORG_C}');
INSERT INTO public.profiles(id, organization_id, full_name) VALUES ('${ADMIN_C}', '${ORG_C}', 'Administrator C'), ('${AGENT_C}', '${ORG_C}', 'Agent C1'), ('${id(2, 203)}', '${ORG_C}', 'Agent C2');
INSERT INTO public.user_roles(user_id, organization_id, role) VALUES ('${ADMIN_C}', '${ORG_C}', 'agency_admin'), ('${AGENT_C}', '${ORG_C}', 'agent'), ('${id(2, 203)}', '${ORG_C}', 'agent');
INSERT INTO public.properties(id, organization_id, title, description, property_type, transaction_kind, status, price, currency, surface, usable_surface, rooms, floor, building_floors, city, district, lat, lng, assigned_to, created_at, updated_at, publish_status, for_sale, sale_price)
SELECT ta1_id(23, n), '${ORG_C}', 'Apartament inventat al agenției C, numărul ' || n, repeat('Descriere inventată a apartamentului. ', 12), 'apartment', 'sale', 'active',
  (40 + n % 60) * 2000 * CASE WHEN n % 3 = 0 THEN 1.25 ELSE 1 END, 'EUR', 40 + n % 60, 40 + n % 60, 1 + n % 4, 1 + n % 5, 8,
  CASE WHEN n % 4 = 0 THEN 'Cluj-Napoca' ELSE 'București' END, 'Zona ' || (n % 8), 44.4, 26.1, ta1_id(2, 201 + n % 3),
  '${TA1_NOW}'::timestamptz - make_interval(days => (20 + n)::int), '${TA1_NOW}'::timestamptz - make_interval(days => (n % 50)::int), 'published', true, (40 + n % 60) * 2000
FROM generate_series(1, 106) n;
INSERT INTO public.property_images(id, organization_id, property_id, url, storage_path)
SELECT ta1_id(24, n * 10 + k), '${ORG_C}', ta1_id(23, n), 'https://exemplu.invalid/poze-c/' || n || '-' || k || '.jpg', 'agentie-c/' || n || '-' || k || '.jpg' FROM generate_series(1, 106) n, generate_series(0, 4) k WHERE n % 20 <> 0;
INSERT INTO public.portal_listings(id, organization_id, portal, property_id, status, published_at)
SELECT ta1_id(25, n * 10 + j), '${ORG_C}', 'portal-inventat-' || j, ta1_id(23, n), CASE WHEN j = 2 THEN 'withdrawn' ELSE 'published' END,
  '${TA1_NOW}'::timestamptz - make_interval(days => (CASE WHEN n <= ${OLD.small} THEN 31 + n % 60 ELSE n % 25 END)::int, hours => j)
FROM generate_series(1, 106) n, generate_series(0, 2) j;
INSERT INTO public.leads(id, organization_id, property_id, name, stage, assigned_to, created_at, created_by)
SELECT ta1_id(26, i), '${ORG_C}', ta1_id(23, ${OLD.small} + i), 'Client C ' || i, 'new', ta1_id(2, 201 + i % 3), '${TA1_NOW}'::timestamptz - make_interval(days => 3, hours => i::int), ta1_id(2, 201 + i % 3) FROM generate_series(1, 20) i;
INSERT INTO public.acp_analyses(id, organization_id, property_id, status, created_by, created_at)
SELECT ta1_id(27, n * 10 + v), '${ORG_C}', ta1_id(23, n), CASE WHEN v = 2 THEN 'draft' ELSE 'completed' END, '${ADMIN_C}', '${TA1_NOW}'::timestamptz - make_interval(days => (10 - v * 3)::int)
FROM generate_series(1, 106) n, generate_series(0, 2) v WHERE n % 7 = 0;
INSERT INTO public.acp_comparables(id, analysis_id, source_property_id, source_name, source_type, snapshot, is_selected, is_outlier)
SELECT ta1_id(28, a.k * 10 + c), a.id, CASE WHEN c = 0 THEN ta1_id(23, 1 + (a.k / 10 + 5) % 106) END, 'Sursă inventată', 'market',
  jsonb_build_object('title', 'Comparabil inventat ' || c, 'subject', jsonb_build_object('propertyType', 'apartament', 'transactionType', 'vanzare', 'city', p.city, 'usableArea', p.surface, 'rooms', p.rooms, 'price', p.surface * (1500 + (a.k % 10) * 400), 'currency', 'EUR')),
  c < 5, c = 4
FROM (SELECT id, property_id, (right(id::text, 12))::int AS k FROM public.acp_analyses WHERE organization_id = '${ORG_C}') a JOIN public.properties p ON p.id = a.property_id, generate_series(0, 5) c;
WITH firsts AS (SELECT property_id, min(published_at) AS first FROM public.portal_listings WHERE organization_id = '${ORG_A}' AND published_at IS NOT NULL GROUP BY 1),
extra AS (
  SELECT p.id FROM public.properties p JOIN firsts f ON f.property_id = p.id
  WHERE p.organization_id = '${ORG_A}' AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL AND f.first <= '${TA1_NOW}'::timestamptz - interval '30 days'
    AND NOT EXISTS (SELECT 1 FROM public.leads l WHERE l.property_id = p.id AND l.deleted_at IS NULL AND l.created_at >= '${TA1_NOW}'::timestamptz - interval '30 days')
  ORDER BY p.id OFFSET ${OLD.large})
UPDATE public.portal_listings SET published_at = '${TA1_NOW}'::timestamptz - interval '5 days' WHERE published_at IS NOT NULL AND property_id IN (SELECT id FROM extra);
ANALYZE;
`;
const CANDIDATES = (org: string) => `
WITH firsts AS (SELECT property_id, min(published_at) AS first FROM public.portal_listings WHERE organization_id = '${org}' AND published_at IS NOT NULL GROUP BY 1)
SELECT count(*)::int AS n FROM public.properties p JOIN firsts f ON f.property_id = p.id
WHERE p.organization_id = '${org}' AND p.status = 'active' AND p.deleted_at IS NULL AND p.archived_at IS NULL AND f.first <= '${TA1_NOW}'::timestamptz - interval '30 days'
  AND NOT EXISTS (SELECT 1 FROM public.leads l WHERE l.property_id = p.id AND l.deleted_at IS NULL AND l.created_at >= '${TA1_NOW}'::timestamptz - interval '30 days')`;

type Run = { etapa: string; cine: string; cereri: number; ms: number; actiuni: number };
type Stage = { etapa: string; cine: string; poze: string; publicari: string; preturi: string; restul: string };
const runs: Run[] = [];
const stages: Stage[] = [];
const PRICE_READS = ["home_properties_with_recent_leads rpc", "home_price_pool rpc", "home_price_acp rpc"];
/** Cereri și timp petrecut în baza de date, pe etape (cererile paralele se adună, deci suma poate depăși durata totală). */
function byStage(etapa: string, cine: string, log: Ta1Stats["log"], server: Ta1Stats["log"], legacy: boolean) {
  // Încărcarea veche: estimările încep cu recitirea unui singur anunț; tot ce urmează ține de prețuri.
  const firstPrice = legacy ? log.findIndex((l) => l.what === "properties select" && l.rows === 1) : -1;
  const sum = { poze: [0, 0], publicari: [0, 0], preturi: [0, 0], restul: [0, 0] } as Record<string, [number, number]>;
  log.forEach((l, i) => {
    const key = legacy
      ? firstPrice >= 0 && i >= firstPrice ? "preturi" : l.what.startsWith("property_images ") ? "poze" : l.what.startsWith("portal_listings ") ? "publicari" : "restul"
      : PRICE_READS.includes(l.what) ? "preturi" : l.what === "home_active_properties rpc" ? "poze" : l.what === "home_publication_summary rpc" ? "publicari" : "restul";
    const cell = sum[key] as [number, number]; cell[0] += 1; cell[1] += l.ms;
  });
  // Numărătoarea de lead-uri pe anunț, făcută doar de server, ține de prețuri.
  for (const l of server) { const cell = sum["preturi"] as [number, number]; cell[0] += 1; cell[1] += l.ms; }
  const cell = (k: string) => `${(sum[k] as [number, number])[0]} cereri · ${Math.round((sum[k] as [number, number])[1])} ms`;
  stages.push({ etapa, cine, poze: cell("poze"), publicari: cell("publicari"), preturi: cell("preturi"), restul: cell("restul") });
}

describe.skipIf(!bin)("TA2 — lista nu așteaptă estimările de preț", () => {
  let pg: Sv1Pg;
  let root: postgres.Sql, pool: postgres.Sql;
  const as = (userId: string, failing: string[] = []) => ta1Client(pool, { userId }, new Set(failing));
  let server: Ta1Stats;
  const serverClient = (failing: string[] = []) => { const made = ta1Client(pool, { userId: null, role: "service_role" }, new Set(failing)); state.admin = made.client; server = made.stats; };
  /** Rulează o încărcare și o trece în tabele, cu tot cu cererile făcute de server în numele ei. */
  const timed = async <T,>(etapa: string, cine: string, stats: Ta1Stats, legacy: boolean, count: (r: T) => number, run: () => Promise<T>) => {
    const from = server.log.length;
    const started = performance.now();
    const result = await run();
    const extra = server.log.slice(from);
    runs.push({ etapa, cine, cereri: stats.requests + extra.length, ms: Math.round(performance.now() - started), actiuni: count(result) });
    byStage(etapa, cine, stats.log, extra, legacy);
    return result;
  };
  const CASES = [["agenția cu 106 anunțuri · administrator", ORG_C, ADMIN_C], ["agenția cu 106 anunțuri · agent", ORG_C, AGENT_C], ["agenția cu 2.100 de anunțuri · administrator", ORG_A, ADMIN_A], ["agenția cu 2.100 de anunțuri · agent", ORG_A, AGENT_A]] as const;
  const before: Record<string, HomeAction[]> = {};

  beforeAll(async () => {
    pg = startSv1Pg(bin ?? "");
    root = pg.session();
    pool = pg.session(12);
    await root.unsafe(TA1_SCHEMA);
    await root.unsafe(TA1_SEED);
    await root.unsafe(TA2_SEED);
    serverClient();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    // Înainte de TA1: fără funcțiile și indexurile noi, cu încărcarea veche și estimările rând cu rând.
    for (const [cine, org, user] of CASES) {
      if (cine === "agenția cu 2.100 de anunțuri · administrator" && !FULL) continue;
      const { client, stats } = as(user);
      before[cine] = (await timed("înainte de TA1", cine, stats, true, (r) => r.actions.length, () => legacyLoadDailyBrief(client, org, user, NOW))).actions;
    }
    await root.unsafe(ta1MigrationSql());
    await root.unsafe("ANALYZE");
  }, 1800000);
  afterAll(async () => {
    vi.useRealTimers();
    console.table(runs);
    console.table(stages);
    await pg?.stop();
  });

  it("datele de probă: 106 anunțuri cu 62 vechi și 2.100 cu 213 vechi, fără lead-uri recente", async () => {
    const active = async (org: string) => ((await root.unsafe(`SELECT count(*)::int AS n FROM properties WHERE organization_id='${org}' AND status='active' AND deleted_at IS NULL AND archived_at IS NULL`))[0] as unknown as { n: number }).n;
    const old = async (org: string) => ((await root.unsafe(CANDIDATES(org)))[0] as unknown as { n: number }).n;
    expect([await active(ORG_C), await old(ORG_C)]).toEqual([106, OLD.small]);
    expect([await active(ORG_A), await old(ORG_A)]).toEqual([2100, OLD.large]);
  });

  it.each(CASES)("%s: lista vine sub 3 secunde fără prețuri, iar cu prețurile adăugate este lista de dinainte", async (cine, org, user) => {
    // După TA1: estimările se fac în aceeași cerere cu lista, în limita de timp.
    const ta1 = as(user);
    const sameRequest = await timed("după TA1", cine, ta1.stats, false, (r) => r.actions.length, () => loadDailyBrief(ta1.client, org, user, NOW));
    // După TA2: lista fără estimări noi...
    const main = as(user);
    const list = await timed("după TA2 · lista", cine, main.stats, false, (r) => r.actions.length, () => loadDailyBrief(main.client, org, user, NOW, undefined, { prices: "stored" }));
    expect(runs.at(-1)?.ms).toBeLessThan(3000);
    expect(list.partial).toBeUndefined();
    expect(list.actions.some((a) => a.kind === "price_review")).toBe(false);
    expect(main.stats.log.some((l) => l.what === "home_price_pool rpc" || l.what === "home_price_acp rpc" || l.what.startsWith("acp_"))).toBe(false);
    expect(list.pricePending ?? 0).toBeGreaterThan(0);
    if (user === ADMIN_C) expect(list.pricePending).toBe(OLD.small);
    if (user === ADMIN_A) expect(list.pricePending).toBe(OLD.large);
    // ...apoi acțiunile de preț, într-o cerere separată.
    const second = as(user);
    const serverFrom = server.log.length;
    const prices = await timed("după TA2 · prețurile", cine, second.stats, false, (r) => r.actions.length, () => loadPriceActions(second.client, org, user, NOW));
    // Lead-urile se numără o singură dată, pentru toate anunțurile.
    expect(server.log.slice(serverFrom).map((l) => l.what)).toEqual(["home_properties_with_recent_leads rpc"]);
    expect(prices.pending).toBe(0);
    expect(prices.actions.length).toBeGreaterThan(0);
    expect(prices.actions.every((a) => a.kind === "price_review")).toBe(true);
    // Comparabilele se citesc o dată pentru toată lista: anunțurile agenției o dată, ofertele o dată pe localitate, analizele o dată.
    const count = (what: string) => second.stats.log.filter((l) => l.what === what).length;
    expect(count("home_active_properties rpc")).toBe(1);
    expect(count("home_price_acp rpc")).toBe(1);
    expect(count("home_price_pool rpc")).toBeGreaterThan(0);
    expect(count("home_price_pool rpc")).toBeLessThanOrEqual(4);
    for (const table of ["properties", "listings", "acp_analyses", "acp_comparables", "leads"]) expect(second.stats.log.some((l) => l.what.startsWith(`${table} `)), table).toBe(false);
    const merged = mergePriceActions(list.actions, prices.actions);
    // Același rezultat ca atunci când estimările se fac în cererea listei...
    const complete = sameRequest.pricePending ? await loadDailyBrief(as(user).client, org, user, NOW, undefined, { priceBudgetMs: 120000 }) : sameRequest;
    expect(merged).toEqual(complete.actions);
    // ...și ca încărcarea de dinainte de TA1: aceleași acțiuni, texte și ordine.
    const old = before[cine];
    expect(merged.some((a) => a.kind === "price_review")).toBe(true);
    if (old) expect(merged).toEqual(old);
    else expect(FULL).toBe(false);
  }, 300000);

  it("prețuri căzute: lista rămâne întreagă, eroarea este a cererii de prețuri", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await root.unsafe("DELETE FROM public.daily_briefs");
      const whole = await loadDailyBrief(as(ADMIN_C).client, ORG_C, ADMIN_C, NOW, undefined, { prices: "stored" });
      for (const broken of ["home_price_pool", "home_price_acp", "home_properties_with_recent_leads"]) {
        serverClient([broken]);
        const list = await dailyActions(as(ADMIN_C, [broken]).client, ADMIN_C, { prices: "stored" });
        // Numărătoarea de lead-uri căzută lasă lista fără acțiuni de preț, marcată incompletă; restul nu atinge lista.
        if (broken === "home_properties_with_recent_leads") expect(list.data.partial).toBe(true); else { expect(list.data.partial).toBeUndefined(); expect(list.data.pricesPending).toBe(true); }
        expect(list.data.actions).toEqual(whole.actions);
        await expect(dailyPriceActions(as(ADMIN_C, [broken]).client, ADMIN_C)).rejects.toThrow(broken);
        expect((await cachedDailyActions(as(ADMIN_C).client, ADMIN_C))?.data.actions).toEqual(whole.actions);
      }
      // Habi („Ce am de făcut azi?”): prețurile căzute lasă restul listei.
      const habi = await dailyActions(as(ADMIN_C, ["home_price_pool"]).client, ADMIN_C);
      expect(habi.data.actions).toEqual(whole.actions);
      expect(habi.data.partial).toBe(true);
      expect(logged.mock.calls.some((c) => String(c[0]).includes("„prices”"))).toBe(true);
    } finally { logged.mockRestore(); serverClient(); await root.unsafe("DELETE FROM public.daily_briefs"); }
  }, 120000);

  it("prețuri întârziate: ce nu încape în limita de timp vine la cererea următoare, fără să fie refăcut", async () => {
    await root.unsafe("DELETE FROM public.daily_briefs");
    const admin = () => as(ADMIN_A);
    const first = admin();
    const list = await dailyActions(first.client, ADMIN_A, { prices: "stored", shareRecent: true });
    expect(list.data.pricesPending).toBe(true);
    expect(list.data).not.toHaveProperty("priceCache");
    // Fără timp: nicio estimare, nicio eroare; lista de pe ecran nu se schimbă.
    const none = await loadPriceActions(admin().client, ORG_A, ADMIN_A, NOW, undefined, { priceBudgetMs: 0 });
    expect(none).toMatchObject({ actions: [], pending: OLD.large });
    const step = admin();
    const done = await dailyPriceActions(step.client, ADMIN_A);
    expect(done.pending).toBe(false);
    const merged = mergePriceActions(list.data.actions, done.actions);
    // Pe un anunț care are deja o acțiune mai importantă, acțiunea de preț nu se adaugă.
    const shown = merged.filter((a) => a.kind === "price_review").length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThanOrEqual(done.actions.length);
    // Lista păstrată a zilei are deja prețurile: la deschiderea următoare apar imediat.
    expect((await cachedDailyActions(admin().client, ADMIN_A))?.data.actions).toEqual(merged);
    vi.setSystemTime(new Date(NOW.getTime() + SHARE_MS + 1000));
    try {
      const again = admin();
      const next = await dailyActions(again.client, ADMIN_A, { prices: "stored", shareRecent: true });
      expect(next.data.pricesPending).toBeUndefined();
      expect(next.data.actions.filter((a) => a.kind === "price_review").map((a) => a.id)).toEqual(merged.filter((a) => a.kind === "price_review").map((a) => a.id));
      expect(again.stats.log.some((l) => l.what === "home_price_pool rpc" || l.what === "home_price_acp rpc")).toBe(false);
      // Habi folosește aceleași estimări păstrate.
      const habi = admin();
      const answer = await dailyActions(habi.client, ADMIN_A);
      expect(answer.data.actions.map((a) => a.id)).toEqual(next.data.actions.map((a) => a.id));
      expect(habi.stats.log.some((l) => l.what === "home_price_pool rpc")).toBe(false);
    } finally { vi.setSystemTime(NOW); await root.unsafe("DELETE FROM public.daily_briefs"); }
  }, 120000);

  it("o cerere la care pagina a renunțat nu mai pornește nicio citire", async () => {
    await root.unsafe("DELETE FROM public.daily_briefs");
    const gone = new AbortController(); gone.abort();
    const idle = as(ADMIN_A);
    await expect(loadDailyBrief(idle.client, ORG_A, ADMIN_A, NOW, undefined, { prices: "stored", signal: gone.signal })).rejects.toBeInstanceOf(BriefStopped);
    await expect(loadPriceActions(idle.client, ORG_A, ADMIN_A, NOW, undefined, { signal: gone.signal })).rejects.toBeInstanceOf(BriefStopped);
    expect(idle.stats.requests).toBe(0);
    // Renunțare în timpul primelor citiri: al doilea val (oferte de la particulari, scoruri, prețuri) nu mai pornește.
    const midway = new AbortController();
    const { client, stats } = as(ADMIN_A);
    const rpc = client.rpc;
    client.rpc = (name: string, args: Record<string, unknown>) => { if (name === "home_active_properties") midway.abort(); return rpc(name, args); };
    await expect(loadDailyBrief(client, ORG_A, ADMIN_A, NOW, undefined, { signal: midway.signal })).rejects.toBeInstanceOf(BriefStopped);
    for (const what of ["listings select", "lead_ai_insights select", ...PRICE_READS]) expect(stats.log.some((l) => l.what === what), what).toBe(false);
    // Renunțare în timpul estimărilor: se oprește după citirea în curs, fără estimări pentru orașele rămase.
    const pricing = new AbortController();
    const second = as(ADMIN_A);
    const pool2 = second.client.rpc;
    second.client.rpc = (name: string, args: Record<string, unknown>) => { if (name === "home_price_acp") pricing.abort(); return pool2(name, args); };
    await expect(loadPriceActions(second.client, ORG_A, ADMIN_A, NOW, undefined, { signal: pricing.signal })).resolves.toMatchObject({ actions: [], pending: OLD.large });
    expect(second.stats.log.some((l) => l.what === "home_price_pool rpc")).toBe(false);
  }, 60000);

  it("două deschideri apropiate fac un singur calcul; după un timp, lista se calculează din nou", async () => {
    await root.unsafe("DELETE FROM public.daily_briefs");
    const one = as(AGENT_A), two = as(AGENT_A);
    const [a, b] = await Promise.all([dailyActions(one.client, AGENT_A, { prices: "stored", shareRecent: true }), dailyActions(two.client, AGENT_A, { prices: "stored", shareRecent: true })]);
    const computed = (stats: Ta1Stats) => stats.log.filter((l) => l.what === "home_active_properties rpc").length;
    expect(computed(one.stats) + computed(two.stats)).toBe(1);
    expect(a.data.actions.length).toBeGreaterThan(0);
    expect(b.data.actions).toEqual(a.data.actions);
    // A treia, imediat după: tot lista calculată adineauri.
    const three = as(AGENT_A);
    expect((await dailyActions(three.client, AGENT_A, { prices: "stored", shareRecent: true })).data.actions).toEqual(a.data.actions);
    expect(computed(three.stats)).toBe(0);
    // „Actualizează” calculează mereu.
    const forced = as(AGENT_A);
    await dailyActions(forced.client, AGENT_A, { prices: "stored", shareRecent: true, refresh: true });
    expect(computed(forced.stats)).toBe(1);
    vi.setSystemTime(new Date(NOW.getTime() + SHARE_MS + 1000));
    try {
      const later = as(AGENT_A);
      await dailyActions(later.client, AGENT_A, { prices: "stored", shareRecent: true });
      expect(computed(later.stats)).toBe(1);
    } finally { vi.setSystemTime(NOW); await root.unsafe("DELETE FROM public.daily_briefs"); }
  }, 60000);

  it("comparabilele ACP rămân sub politicile de acces: altă agenție și un agent fără acces nu primesc nimic", async () => {
    const ids = [7, 14, 21].map((n) => id(23, n));
    const own = (await as(ADMIN_C).client.rpc("home_price_acp", { _org: ORG_C, _ids: ids })).data as unknown[][];
    // Câte patru comparabile alese, fără cel exclus, numai din cea mai nouă analiză încheiată.
    expect(own).toHaveLength(12);
    expect(new Set(own.map((r) => r[0]))).toEqual(new Set(ids));
    expect((await as(ADMIN_B).client.rpc("home_price_acp", { _org: ORG_C, _ids: ids })).data).toEqual([]);
    expect((await as(AGENT_C).client.rpc("home_price_acp", { _org: ORG_C, _ids: ids })).data).toEqual([]);
    expect((await ta1Client(pool, { userId: null, role: "authenticated" }).client.rpc("home_price_acp", { _org: ORG_C, _ids: ids })).data).toEqual([]);
  });
});

describe("TA2 — fără bază de date", () => {
  const action = (kind: HomeAction["kind"], key: string, at: string, entityKey = `${kind}:${key}`): HomeAction => ({ id: `${kind}:${key}`, kind, entityKey, title: key, reason: "", to: "/app", button: "", at, source: null, propertyTitle: null, ageHours: 0, agentId: null });
  it("acțiunea de preț ia locul celor mai puțin importante de pe același anunț și cedează celor mai importante", () => {
    const list = [action("match", "m1", "2026-01-01", "property:1"), action("required", "2", "2026-01-02", "property:2"), action("owner", "3", "2026-01-03", "property:3"), action("map", "x", "2026-01-04")];
    const prices = [action("price_review", "1", "2026-01-01", "property:1"), action("price_review", "2", "2026-01-05", "property:2"), action("price_review", "4", "2026-01-02", "property:4")];
    expect(mergePriceActions(list, prices).map((a) => a.id)).toEqual(["match:m1", "price_review:4", "price_review:2", "owner:3", "map:x"]);
    // O listă ordonată altfel (de AI) își păstrează ordinea; prețurile noi vin la sfârșit, cele care nu mai sunt valabile dispar.
    const ranked = [action("map", "x", "2026-01-04"), action("price_review", "9", "2026-01-01", "property:9"), action("price_review", "4", "2026-01-02", "property:4"), action("match", "m1", "2026-01-01", "property:1")];
    expect(mergePriceActions(ranked, prices).map((a) => a.id)).toEqual(["map:x", "price_review:4", "match:m1", "price_review:2"]);
    expect(mergePriceActions(list, [])).toEqual(list);
  });
  it("migrarea TA2 conține numai o funcție de citire, cu drepturile utilizatorului", () => {
    const files = readdirSync("drizzle/migrations").filter((name) => /^\d+_ta2_.*\.sql$/.test(name));
    expect(files).toHaveLength(1);
    const sql = readFileSync(`drizzle/migrations/${files[0]}`, "utf8").replace(/--.*$/gm, "");
    expect(sql).toMatch(/SECURITY INVOKER/);
    expect(sql).toMatch(/LANGUAGE sql STABLE/);
    expect(sql).not.toMatch(/SECURITY DEFINER|\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE\s+(TABLE|POLICY|TRIGGER|INDEX))\b/i);
    expect(sql).not.toMatch(/TO\s+(PUBLIC|anon)\b/i);
  });
  it("estimarea pentru un singur anunț, folosită în alte pagini, este neschimbată față de TA1", () => {
    const source = readFileSync("src/lib/owner-reports/price.server.ts", "utf8");
    const single = source.slice(source.indexOf("export async function loadPriceEstimate("), source.indexOf("export type PriceBatch"));
    expect(single).toContain("db.from('listings').select('id,title,property_type,transaction_type,city,surface,rooms,price,currency,source,url').eq('city',p.city??'')");
    expect(single).toContain("return estimatePrice(subject,rows);");
    expect(single).not.toMatch(/home_price_/);
  });
});
