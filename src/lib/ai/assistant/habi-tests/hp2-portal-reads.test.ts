// HP2 — Habi știe ce este programat și ce este sau nu este publicat pe portaluri.
// Totul rulează pe baza de probă, cu un MODEL SIMULAT: nicio publicare, retragere sau programare reală, niciun apel
// la portaluri sau la AI, niciun email. Numai date inventate.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiGenerateRequest, AiGenerateResult } from "@/lib/ai/providers/types";
import { ADMIN, AGENT, AGENT_B, COLLEAGUE, ORG_A, ORG_B, P_2CAM, P_3CAM, P_ARCHIVED, P_COLLEAGUE, P_STUDIO, P_UNIT, client, database, id, openDatabase, seed, server, type Row } from "./db";

type Seen = { system: string; messages: { role: string; content: string; toolName?: string }[]; tools: string[] };
const world = vi.hoisted(() => ({
  script: [] as ((request: unknown) => unknown)[],
  seen: [] as unknown[],
  /** Starea fiecărui anunț pe portaluri, cum o socotesc ecranele: `anunț → portal → stare`. */
  states: new Map<string, Record<string, string>>(),
  statesFail: false,
  enqueued: [] as unknown[],
}));
const seen = () => world.seen as Seen[];
const says = (text: string) => (): AiGenerateResult => ({ text, toolCalls: [], inputTokens: 100, outputTokens: 20 });
const calls = (name: string, args: Row) => (): AiGenerateResult => ({ text: "", toolCalls: [{ name, arguments: args, id: `apel-${name}` }], inputTokens: 100, outputTokens: 10 });

vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return client(); } }));
vi.mock("@/lib/ai/providers/registry.server", () => ({
  isAiConfigured: () => true,
  resolveAiProvider: () => ({
    id: "model-simulat",
    model: "standard-simulat",
    supportsTools: true,
    generate: async (request: AiGenerateRequest) => {
      world.seen.push({
        system: request.system,
        messages: request.messages.map((m) => ({ role: m.role, content: "content" in m ? m.content : "", ...("toolName" in m ? { toolName: m.toolName } : {}) })),
        tools: request.tools.map((tool) => tool.name),
      });
      const next = world.script.shift();
      if (!next) throw new Error("modelul simulat nu are niciun răspuns pregătit");
      await new Promise((resolve) => setTimeout(resolve, 5));
      return next(request) as AiGenerateResult;
    },
  }),
}));
vi.mock("@/lib/ai/features/features.server", async () => {
  const { defaultAiFeatureMap } = await import("@/lib/ai/features/keys");
  return { AI_DISABLED_MESSAGE: "Funcțiile AI sunt oprite.", isOrgAiEnabled: async () => true, isAiFeatureEnabled: async () => true, loadAiFeatures: async () => defaultAiFeatureMap() };
});
vi.mock("@/lib/ai/credits/credits.server", () => ({ aiCreditsBlockedMessage: async () => null, withAiCredits: async (_actor: unknown, _action: unknown, run: () => Promise<unknown>) => run() }));
vi.mock("@/lib/ai/usage/tracking.server", () => ({ writeAiUsage: async () => true }));
vi.mock("@/lib/ai/tracing/trace.server", () => ({ writeTraceEvents: async () => undefined }));
vi.mock("@/lib/habi/habi-look.server", () => ({ readHabiName: async () => undefined }));

// Starea pe portaluri este cea inventată a testului; drepturile sunt cele ale bazei de probă.
vi.mock("@/lib/portals.functions", () => ({
  resolvePublishingOrg: async (context: { supabase: { rpc: (name: string) => Promise<{ data: unknown }> }; userId: string }) => {
    const { data: isOrgAdmin } = await context.supabase.rpc("is_org_admin");
    const rows = await server<Row>("select organization_id from profiles where id = $1", [context.userId]);
    return { organizationId: rows[0]?.["organization_id"], superadmin: false, agentOnly: isOrgAdmin !== true };
  },
  assertPortalPropertyAccess: async (input: { organizationId: string; propertyId: string; agentOnly: boolean; userId: string }) => {
    if (!input.agentOnly) return;
    const rows = await server<Row>("select assigned_to from properties where id = $1 and organization_id = $2", [input.propertyId, input.organizationId]);
    if (rows[0]?.["assigned_to"] !== input.userId) throw new Error("Acces refuzat.");
  },
  activatedPortalIds: async (organizationId: string) => {
    const rows = await server<Row>("select portal from portal_connections where organization_id = $1 and activated", [organizationId]);
    return new Set(rows.map((row) => String(row["portal"])));
  },
  loadPropertiesPortalMatrix: async (input: { propertyIds: string[] }) => ({
    canManage: true,
    contactBlocks: {},
    properties: Object.fromEntries(input.propertyIds.map((propertyId) => [propertyId, [{
      portalId: "storia", portalName: "Storia.ro", logo: "S", availability: "available", selected: false, configured: true, listingStatus: "not_published", state: "not_selected", pushSupported: true,
      lastSyncAt: null, lastError: null, mediaWarning: null, externalId: null, publicUrl: null, publicWarning: null, offerLinks: [], olxLinks: [], promotionFlag: false, promoted: false, missingRequirements: [], unconfirmedUpdate: false,
    }]])),
  }),
  // Aceeași formă ca funcția ecranelor: toate anunțurile neșterse ale agenției, pe portalurile cerute.
  computeOrgPortalStates: async (organizationId: string, scope?: { portalIds?: ReadonlySet<string> }) => {
    if (world.statesFail) throw new Error("Nu am putut citi starea portalurilor.");
    const rows = await server<{ id: string }>("select id from properties where organization_id = $1 and deleted_at is null", [organizationId]);
    return new Map(rows.map((row) => [row.id, [...(scope?.portalIds ?? [])].map((portalId) => ({ portalId, selected: false, state: world.states.get(row.id)?.[portalId] ?? "not_selected" }))]));
  },
}));
vi.mock("@/lib/mobile-portals.server", () => ({ loadMobilePortalContext: async () => ({ scheduled: new Set(), busy: new Set(), latestFailed: new Set(), slots: new Map() }) }));
vi.mock("@/lib/property-completeness.server", () => ({
  loadPropertyCompleteness: async () => ({ property: {}, result: {}, message: null }),
  publishPropertyCheckedCore: async () => { throw new Error("testul nu publică nimic"); },
}));
vi.mock("@/lib/portals/publish-enqueue.server", () => ({ enqueuePublishJobsForOrg: async (input: unknown) => { world.enqueued.push(input); return { results: [] }; } }));

import { chatTurnForUser, crmDecisionForUser } from "@/lib/ai/assistant/cores.server";
import { crmApprovalView } from "@/lib/ai/assistant/approval";
import { HABI_READ_TOOLS } from "@/lib/ai/assistant/habi";
import { PORTAL_COUNTS_UNREADABLE, SCHEDULES_UNREADABLE, countPortalStates, matchesCountState, romaniaDayName, scheduleWindows } from "@/lib/ai/agents/portal/reads";
import { countPortalListings, listPortalSchedules } from "@/lib/ai/agents/portal/reads.server";
import { buildAiSystemPrompt } from "@/lib/ai/prompts/system";
import { toGeminiTools } from "@/lib/ai/providers/gemini.server";
import { museRequestBody } from "@/lib/ai/providers/muse.server";
import { executeAiTool } from "@/lib/ai/tools/executors.server";
import { aiToolDeclarations, findAiTool } from "@/lib/ai/tools/registry";
import { checkActionPolicy } from "@/lib/ai/security/policy";

const db = (uid: string) => client(uid) as never;
const actor = (userId: string, role: "agent" | "admin" = "agent", organizationId = ORG_A) => ({ userId, organizationId, role }) as never;
const ask = (userId: string, message: string, extra: Row = {}) => chatTurnForUser(db(userId), userId, { message, ...extra });
const toolResult = (call: Seen | undefined, name: string) => call?.messages.find((m) => m.role === "tool_result" && m.toolName === name)?.content ?? "";
const scheduleRows = () => server<{ property_id: string; portal_key: string; status: string; at: string; reason: string | null }>(
  "select property_id, portal_key, status, to_char(scheduled_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as at, reason from portal_publish_schedules order by scheduled_at, property_id");
const schedule = (propertyId: string, portal: string, at: string, over: { status?: string; reason?: string | null; by?: string; org?: string } = {}) =>
  server("insert into portal_publish_schedules (organization_id, property_id, portal_key, scheduled_at, requested_by, status, reason) values ($1,$2,$3,$4,$5,$6,$7)",
    [over.org ?? ORG_A, propertyId, portal, at, over.by ?? AGENT, over.status ?? "scheduled", over.reason ?? null]);

/** 31 decembrie 2026, 00:01 și 10:00, ora României (UTC+2). */
const NIGHT = Date.parse("2026-12-30T22:01:00.000Z");
const MORNING = Date.parse("2026-12-31T08:00:00.000Z");
const P_1516 = id(1516);
type Data = { total: number; days: { day: string; date: string | null; total: number; shown: number; items: Row[] }[]; note?: string; portal: string };
type Counts = { portals: Row[]; list?: { state: string; total: number; shown: number; items: Row[] }; scope: string };
const data = <T,>(result: unknown) => (result as { ok: true; data: T }).data;

beforeAll(async () => {
  await openDatabase();
  await database().exec(`
    alter table public.audit_logs add column if not exists created_by uuid;
    create table public.portal_connections (organization_id uuid not null, portal text not null, activated boolean not null default false);
    create table public.portal_publish_jobs (id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal_key text not null,
      enabled boolean not null, status text not null default 'queued', result_ok boolean, result_message text, requested_by uuid, created_at timestamptz not null default now());
    create table public.portal_listings (organization_id uuid not null, property_id uuid not null, portal text not null, status text not null);
  `);
  // Tabela reală a programărilor, cu regula ei de acces, din migrarea ei.
  const { readFileSync } = await import("node:fs");
  const migration = readFileSync("drizzle/migrations/0138_portal_publish_schedules.sql", "utf8").replaceAll("--> statement-breakpoint", "");
  await database().exec(migration.slice(0, migration.indexOf("CREATE OR REPLACE FUNCTION")));
}, 120_000);
afterAll(async () => { await database().close(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
beforeEach(async () => {
  world.script.length = 0; world.seen.length = 0; world.enqueued.length = 0; world.states.clear(); world.statesFail = false;
  await database().exec("delete from portal_publish_schedules; delete from portal_publish_jobs; delete from portal_listings; delete from portal_connections;");
  await seed();
  await server("insert into properties (id, organization_id, reference, title, property_type, transaction_kind, status, price, rooms, city, assigned_to, publish_status) values ($1,$2,'HB-1516','Apartament 2 camere Tineretului','apartment','sale','active',99000,2,'București',$3,'published')", [P_1516, ORG_A, AGENT]);
  await server("insert into portal_connections (organization_id, portal, activated) values ($1,'storia',true), ($1,'olx_direct',true), ($1,'imobiliare_ro',false), ($2,'storia',true)", [ORG_A, ORG_B]);
});

/** Cele patru programări din 31 decembrie, între 08:00 și 09:00 ora României, pe Storia. */
async function fourOnStoria() {
  await schedule(P_1516, "storia", "2026-12-31T06:00:00Z");
  await schedule(P_3CAM, "storia", "2026-12-31T06:20:00Z");
  await schedule(P_2CAM, "storia", "2026-12-31T06:40:00Z");
  await schedule(P_STUDIO, "storia", "2026-12-31T07:00:00Z");
}

describe("HP2: zilele se socotesc pe data României", () => {
  it("„mâine” la 00:01 este ambiguu: ziua care a început și ziua următoare, fiecare cu data ei", () => {
    const asked = scheduleWindows({ day: "tomorrow" }, NIGHT);
    expect(asked).toMatchObject({
      ok: true, today: "2026-12-31", ambiguous: true,
      windows: [
        { date: "2026-12-31", label: "azi, 31 decembrie", fromIso: "2026-12-30T22:00:00.000Z", toIso: "2026-12-31T22:00:00.000Z" },
        { date: "2027-01-01", label: "1 ianuarie", fromIso: "2026-12-31T22:00:00.000Z", toIso: "2027-01-01T22:00:00.000Z" },
      ],
    });
    expect(asked.ok && asked.note).toContain("azi, 31 decembrie");
    expect(asked.ok && asked.note).toContain("1 ianuarie");
    // 04:59 este încă noapte; 05:00 nu mai este.
    expect(scheduleWindows({ day: "tomorrow" }, Date.parse("2026-12-31T02:59:00Z"))).toMatchObject({ ambiguous: true });
    expect(scheduleWindows({ day: "tomorrow" }, Date.parse("2026-12-31T03:00:00Z"))).toMatchObject({ ambiguous: false, windows: [{ date: "2027-01-01" }] });
  });

  it("„mâine” la 10:00 este o singură zi; „azi” și „dimineața” la fel, vara cu ora de vară", () => {
    expect(scheduleWindows({ day: "tomorrow" }, MORNING)).toMatchObject({ ok: true, ambiguous: false, note: null, windows: [{ date: "2027-01-01", label: "mâine, 1 ianuarie", fromIso: "2026-12-31T22:00:00.000Z", toIso: "2027-01-01T22:00:00.000Z" }] });
    expect(scheduleWindows({ day: "today" }, MORNING)).toMatchObject({ windows: [{ date: "2026-12-31", label: "azi, 31 decembrie" }] });
    expect(scheduleWindows({ day: "today", part: "morning" }, MORNING)).toMatchObject({ windows: [{ fromIso: "2026-12-31T03:00:00.000Z", toIso: "2026-12-31T10:00:00.000Z", label: "azi, 31 decembrie, dimineața (05:00–12:00)" }] });
    expect(scheduleWindows({ day: "today" }, Date.parse("2027-07-01T09:00:00Z"))).toMatchObject({ windows: [{ date: "2027-07-01", fromIso: "2027-06-30T21:00:00.000Z", toIso: "2027-07-01T21:00:00.000Z" }] });
    expect(romaniaDayName("2027-01-01", true)).toBe("1 ianuarie 2027");
  });

  it("o dată sau un interval numit; o dată greșită sau un interval întors nu se citesc", () => {
    expect(scheduleWindows({ from: "2027-01-05" }, MORNING)).toMatchObject({ ok: true, windows: [{ date: "2027-01-05", label: "5 ianuarie 2027" }] });
    expect(scheduleWindows({ from: "2026-12-31", to: "2027-01-02" }, MORNING)).toMatchObject({ ok: true, windows: [{ date: null, label: "31 decembrie 2026 – 2 ianuarie 2027", fromIso: "2026-12-30T22:00:00.000Z", toIso: "2027-01-02T22:00:00.000Z" }] });
    expect(scheduleWindows({}, MORNING)).toMatchObject({ ok: true, windows: [{ fromIso: null, toIso: null }] });
    expect(scheduleWindows({ from: "mâine" }, MORNING)).toMatchObject({ ok: false });
    expect(scheduleWindows({ from: "2027-01-05", to: "2027-01-01" }, MORNING)).toMatchObject({ ok: false });
  });

  it("grupele de stare sunt cele ale ecranelor: publicat sau în feed = publicat; în curs rămâne nepublicat", () => {
    expect(countPortalStates(["published", "in_feed", "syncing", "selected", "not_selected", "withdrawn", "expired", "error", undefined])).toEqual({ published: 2, unpublished: 6, inProgress: 1, error: 1, total: 9 });
    expect(matchesCountState("syncing", "unpublished")).toBe(true);
    expect(matchesCountState("syncing", "in_progress")).toBe(true);
    expect(matchesCountState("selected", "in_progress")).toBe(false);
  });
});

describe("HP2: „verifica cate am programat pentru publicare pe storia pentru maine” (31 decembrie, 00:01)", () => {
  it("Habi citește programările, nu ghidurile: 4 azi, 31 decembrie, niciuna pentru 1 ianuarie; nimic nu se schimbă", async () => {
    await fourOnStoria();
    const before = await scheduleRows();
    vi.useFakeTimers({ toFake: ["Date"], now: NIGHT });
    world.script.push(calls("list_portal_schedules", { portal: "storia", day: "tomorrow" }), says("Azi, 31 decembrie, ai 4 publicări programate pe Storia. Pentru 1 ianuarie nu ai niciuna."));
    const response = await ask(AGENT, "verifica cate am programat pentru publicare pe storia pentru maine");
    expect(response.status).toBe("ok");
    expect(seen()[0]?.tools).toEqual(expect.arrayContaining(["list_portal_schedules", "count_portal_listings"]));
    // Regula: datele se citesc, nu se răspunde din ghiduri; o citire eșuată nu este „nu ai”.
    expect(seen()[0]?.system).toContain("primește răspuns numai după ce ai citit datele cu un instrument, niciodată din ghiduri");
    expect(seen()[0]?.system).toContain("nu spui „nu ai” și nu spui zero");
    expect(seen()[0]?.system).not.toMatch(/nu po[țt]i programa/i);

    const result = JSON.parse(toolResult(seen()[1], "list_portal_schedules").replace(/^[^{]*/, "").replace(/[^}]*$/, "")) as { data?: Data } & Data;
    const read = result.data ?? result;
    expect(read.days.map((day) => [day.day, day.total])).toEqual([["azi, 31 decembrie", 4], ["1 ianuarie", 0]]);
    expect(read.total).toBe(4);
    expect(read.portal).toBe("Storia.ro + OLX.ro");
    expect(read.note).toContain("„mâine” a fost luat ca ziua care a început");
    // Fiecare rând: referința cu link, portalul și ora României.
    expect(read.days[0]?.items[0]).toMatchObject({ reference: "HB-1516", link: `/app/properties/${P_1516}`, portal: "Storia.ro + OLX.ro", at: "31.12.2026, 08:00, ora României", status: "Programată" });
    expect(read.days[0]?.items.map((item) => item["at"])).toEqual(["31.12.2026, 08:00, ora României", "31.12.2026, 08:20, ora României", "31.12.2026, 08:40, ora României", "31.12.2026, 09:00, ora României"]);
    expect(await scheduleRows()).toEqual(before);
    expect(world.enqueued).toEqual([]);
  });

  it("la 10:00, „mâine” este 1 ianuarie: cele 4 de azi nu se numără, iar cea de mâine da", async () => {
    await fourOnStoria();
    await schedule(P_1516, "olx_direct", "2027-01-01T07:30:00Z");
    const tomorrow = data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "tomorrow" }, "read:portals", MORNING));
    expect(tomorrow.days).toHaveLength(1);
    expect(tomorrow.days[0]).toMatchObject({ day: "mâine, 1 ianuarie", date: "2027-01-01", total: 1, items: [{ reference: "HB-1516", portal: "OLX.ro (cont prepaid)", at: "01.01.2027, 09:30, ora României" }] });
    expect(data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "tomorrow", portal: "storia" }, "read:portals", MORNING)).total).toBe(0);
    expect(data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "today", portal: "storia" }, "read:portals", MORNING)).days[0]).toMatchObject({ day: "azi, 31 decembrie", total: 4 });
    // „Dimineața” de azi: 05:00–12:00; „seara” nimic.
    expect(data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "today", part: "morning" }, "read:portals", MORNING)).total).toBe(4);
    expect(data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "today", part: "evening" }, "read:portals", MORNING)).total).toBe(0);
  });

  it("fără programări: răspunsul este o citire reușită cu zero, nu o eroare", async () => {
    const result = await executeAiTool(actor(AGENT), "list_portal_schedules", { portal: "storia", day: "tomorrow" }, { db: db(AGENT) });
    expect(result).toMatchObject({ ok: true });
    expect(data<Data>(result).total).toBe(0);
    expect(data<Data>(result).days.every((day) => day.total === 0 && day.items.length === 0)).toBe(true);
  });

  it("după anunț, agent și stare: executată, eșuată cu motiv, anulată", async () => {
    await fourOnStoria();
    await schedule(P_1516, "olx_direct", "2026-12-29T07:00:00Z", { status: "failed", reason: "Portalul a refuzat: lipsește etajul." });
    await schedule(P_3CAM, "olx_direct", "2026-12-28T07:00:00Z", { status: "executed" });
    await schedule(P_2CAM, "olx_direct", "2026-12-27T07:00:00Z", { status: "cancelled", reason: "Anulată de utilizator." });
    const failed = data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { status: "failed" }, "read:portals", MORNING));
    expect(failed.days[0]).toMatchObject({ total: 1, items: [{ reference: "HB-1516", status: "Eșuată", reason: "Portalul a refuzat: lipsește etajul.", at: "29.12.2026, 09:00, ora României" }] });
    const all = data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { status: "all" }, "read:portals", MORNING));
    expect(all.total).toBe(7);
    expect(new Set(all.days[0]?.items.map((item) => item["status"]))).toEqual(new Set(["Programată", "Executată", "Eșuată", "Anulată"]));
    const one = data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { propertyId: P_3CAM, status: "all" }, "read:portals", MORNING));
    expect(one.days[0]?.items.map((item) => item["status"])).toEqual(["Executată", "Programată"]);
    // Un portal care nu este activat pentru agenție: se spune unde se activează, nu „nu ai”.
    expect(await listPortalSchedules(db(AGENT), actor(AGENT), { portal: "imobiliare" }, "read:portals", MORNING)).toMatchObject({ ok: false, error: expect.stringContaining("Setări → Portaluri") });
  });
});

describe("HP2: drepturi", () => {
  it("agentul vede numai programările anunțurilor pe care le vede; administratorul, ale agenției; nimeni, altă agenție", async () => {
    await fourOnStoria();
    await schedule(P_COLLEAGUE, "storia", "2026-12-31T06:10:00Z", { by: COLLEAGUE });
    await server("insert into properties (id, organization_id, reference, title, status, assigned_to) values ($1,$2,'ALT-1','Anunț din altă agenție','active',$3)", [id(9001), ORG_B, AGENT_B]);
    await schedule(id(9001), "storia", "2026-12-31T06:15:00Z", { by: AGENT_B, org: ORG_B });

    const agent = data<Data>(await listPortalSchedules(db(AGENT), actor(AGENT), { day: "today" }, "read:portals", MORNING));
    expect(agent.total).toBe(4);
    expect(JSON.stringify(agent)).not.toContain("HAB-201");
    const admin = data<Data>(await listPortalSchedules(db(ADMIN), actor(ADMIN, "admin"), { day: "today" }, "read:portals", MORNING));
    expect(admin.total).toBe(5);
    expect(admin.days[0]?.items.map((item) => item["reference"])).toContain("HAB-201");
    expect(JSON.stringify(admin)).not.toContain("ALT-1");
    // Administratorul poate cere un singur agent.
    const colleague = data<Data>(await listPortalSchedules(db(ADMIN), actor(ADMIN, "admin"), { day: "today", agentId: COLLEAGUE }, "read:portals", MORNING));
    expect(colleague.days[0]).toMatchObject({ total: 1, items: [{ reference: "HAB-201", agent: "Coleg Inventat" }] });
    expect(data<Data>(await listPortalSchedules(db(ADMIN), actor(ADMIN, "admin"), { day: "today", mine: true }, "read:portals", MORNING)).total).toBe(0);
    // Un anunț al colegului, cerut pe ID de agent, nu ajunge la instrument.
    expect(await executeAiTool(actor(AGENT), "list_portal_schedules", { propertyId: P_COLLEAGUE }, { db: db(AGENT) })).toMatchObject({ ok: false, code: "not_found" });
    // Fără clientul utilizatorului nu se citește nimic.
    expect(await executeAiTool(actor(AGENT), "list_portal_schedules", { day: "today" }, {})).toMatchObject({ ok: false, code: "denied" });
    expect(await executeAiTool(actor(AGENT), "count_portal_listings", { portal: "storia" }, {})).toMatchObject({ ok: false, code: "denied" });
  });

  it("numărătoarea: agentul numără anunțurile lui, administratorul pe ale agenției", async () => {
    world.states.set(P_1516, { storia: "published" });
    world.states.set(P_3CAM, { storia: "syncing" });
    world.states.set(P_2CAM, { storia: "error" });
    world.states.set(P_COLLEAGUE, { storia: "in_feed" });
    world.states.set(P_ARCHIVED, { storia: "published" });
    world.states.set(P_UNIT, { storia: "published" });
    await schedule(P_STUDIO, "storia", "2026-12-31T07:00:00Z");

    const agent = data<Counts>(await executeAiTool(actor(AGENT), "count_portal_listings", { portal: "storia", state: "unpublished" }, { db: db(AGENT) }));
    // HB-1516 publicat; HAB-101 în curs; HAB-102 cu eroare; HAB-103 nepublicat și programat. Arhivatul și unitatea din ansamblu nu intră.
    expect(agent.portals).toEqual([expect.objectContaining({ portal: "Storia.ro + OLX.ro", published: 1, unpublished: 2, ofWhichInProgress: 1, ofWhichScheduled: 1, withError: 1, totalListings: 4 })]);
    expect(agent.list).toMatchObject({ state: "Nepublicate", total: 2, shown: 2 });
    expect(agent.list?.items).toEqual([
      expect.objectContaining({ reference: "HAB-101", link: `/app/properties/${P_3CAM}`, state: "în curs", scheduled: false }),
      expect.objectContaining({ reference: "HAB-103", link: `/app/properties/${P_STUDIO}`, state: "Nepublicat", scheduled: true }),
    ]);
    expect((agent.portals[0] as { links: Row }).links).toMatchObject({ unpublished: "/app/properties?portal=storia:unpublished" });
    expect(agent.scope).toContain("fără arhivate și fără unitățile din ansambluri");

    const admin = data<Counts>(await executeAiTool(actor(ADMIN, "admin"), "count_portal_listings", { portal: "storia" }, { db: db(ADMIN) }));
    expect(admin.portals[0]).toMatchObject({ published: 2, unpublished: 2, withError: 1, totalListings: 5 });
    expect(admin.list).toBeUndefined();
    // Cu unitățile din ansambluri și numai un agent.
    const units = data<Counts>(await executeAiTool(actor(ADMIN, "admin"), "count_portal_listings", { portal: "storia", includeDevelopmentUnits: true, agentId: AGENT }, { db: db(ADMIN) }));
    expect(units.portals[0]).toMatchObject({ published: 2, totalListings: 5 });
    // Fără portal numit: toate portalurile activate, fiecare cu totalurile lui.
    const every = data<Counts>(await executeAiTool(actor(AGENT), "count_portal_listings", {}, { db: db(AGENT) }));
    expect(every.portals.map((row) => [row["portal"], row["published"], row["unpublished"]])).toEqual([["OLX.ro (cont prepaid)", 0, 4], ["Storia.ro + OLX.ro", 1, 2]]);
    // Altă agenție nu vede nimic din acestea.
    const other = data<Counts>(await executeAiTool(actor(AGENT_B, "agent", ORG_B), "count_portal_listings", { portal: "storia" }, { db: db(AGENT_B) }));
    expect(other.portals[0]).toMatchObject({ published: 0, unpublished: 1, totalListings: 1 });
  });
});

describe("HP2: „cate proprietati am nepublicate pe storia?”", () => {
  it("o singură citire dă totalul exact și primele rânduri", async () => {
    world.states.set(P_1516, { storia: "published" });
    world.script.push(calls("count_portal_listings", { portal: "storia", state: "unpublished" }), says("Ai 3 anunțuri nepublicate pe Storia."));
    const response = await ask(AGENT, "cate proprietati am nepublicate pe storia?");
    expect(response.status).toBe("ok");
    // Două apeluri la model: alegerea instrumentului și răspunsul.
    expect(seen()).toHaveLength(2);
    const text = toolResult(seen()[1], "count_portal_listings");
    expect(text).toContain('"unpublished":3');
    expect(text).toContain('"published":1');
    expect(text).toContain("HAB-101");
    expect(text).toContain("Nepublicate = restul fără eroare");
  });

  it("totaluri peste limita de rânduri: 35 nepublicate, 10 arătate; 45 de programări, 30 arătate", async () => {
    for (let n = 0; n < 31; n += 1) {
      await server("insert into properties (id, organization_id, reference, title, status, assigned_to) values ($1,$2,$3,'Anunț inventat','active',$4)", [id(3000 + n), ORG_A, `INV-${String(n).padStart(2, "0")}`, AGENT]);
    }
    const counts = data<Counts>(await executeAiTool(actor(AGENT), "count_portal_listings", { portal: "storia", state: "unpublished" }, { db: db(AGENT) }));
    expect(counts.portals[0]).toMatchObject({ unpublished: 35, published: 0, totalListings: 35 });
    expect(counts.list).toMatchObject({ total: 35, shown: 10 });
    expect(data<Counts>(await executeAiTool(actor(AGENT), "count_portal_listings", { portal: "storia", state: "unpublished", limit: 20 }, { db: db(AGENT) })).list).toMatchObject({ total: 35, shown: 20 });

    for (let n = 0; n < 31; n += 1) await schedule(id(3000 + n), "storia", new Date(Date.parse("2026-12-31T06:00:00Z") + n * 60_000).toISOString());
    for (let n = 0; n < 14; n += 1) await schedule(id(3000 + n), "olx_direct", new Date(Date.parse("2026-12-31T08:00:00Z") + n * 60_000).toISOString());
    const schedules = data<Data>(await executeAiTool(actor(AGENT), "list_portal_schedules", { from: "2026-12-31", to: "2026-12-31", limit: 30 }, { db: db(AGENT) }));
    expect(schedules.days[0]).toMatchObject({ total: 45, shown: 30 });
    expect(data<Data>(await executeAiTool(actor(AGENT), "list_portal_schedules", { from: "2026-12-31" }, { db: db(AGENT) })).days[0]).toMatchObject({ total: 45, shown: 20 });
  });
});

describe("HP2: citire eșuată", () => {
  /** Clientul utilizatorului, cu o tabelă care nu răspunde. */
  const failing: unknown = new Proxy({}, { get: (_target, key) => (key === "then" ? (resolve: (result: unknown) => unknown) => resolve({ data: null, error: { message: "timeout" } }) : () => failing) });
  const broken = (uid: string, table: string) => {
    const real = client(uid);
    return { ...real, from: (name: string) => (name === table ? failing : real.from(name)) } as never;
  };

  it("programările care nu pot fi citite sunt o eroare spusă, niciodată „nu ai”", async () => {
    await fourOnStoria();
    const result = await listPortalSchedules(broken(AGENT, "portal_publish_schedules"), actor(AGENT), { day: "today" }, "read:portals", MORNING);
    expect(result).toEqual({ ok: false, error: SCHEDULES_UNREADABLE, code: "failed" });
    expect(await listPortalSchedules(broken(AGENT, "properties"), actor(AGENT), { day: "today" }, "read:portals", MORNING)).toMatchObject({ ok: false, error: SCHEDULES_UNREADABLE });
    expect(SCHEDULES_UNREADABLE).toMatch(/nu au putut fi citite/);
    expect(SCHEDULES_UNREADABLE).not.toMatch(/nu ai\b/i);

    // Modelul primește eroarea, nu o listă goală.
    world.script.push(calls("list_portal_schedules", { day: "today" }), says("Nu am putut citi publicările programate acum. Încearcă din nou."));
    vi.spyOn(await import("@/lib/ai/agents/portal/reads.server"), "listPortalSchedules").mockResolvedValue({ ok: false, error: SCHEDULES_UNREADABLE, code: "failed" });
    await ask(AGENT, "ce am programat azi?");
    const text = toolResult(seen()[1], "list_portal_schedules");
    expect(text).toContain("nu au putut fi citite");
    expect(text).not.toContain('"total":0');
  });

  it("numărătoarea care nu poate fi citită complet nu dă cifre parțiale", async () => {
    world.statesFail = true;
    expect(await countPortalListings(db(AGENT), actor(AGENT), { portal: "storia" }, "read:portals")).toEqual({ ok: false, error: PORTAL_COUNTS_UNREADABLE, code: "failed" });
    world.statesFail = false;
    expect(await countPortalListings(broken(AGENT, "properties"), actor(AGENT), { portal: "storia" }, "read:portals")).toEqual({ ok: false, error: PORTAL_COUNTS_UNREADABLE, code: "failed" });
    // Un portal neactivat nu este „zero anunțuri”.
    expect(await countPortalListings(db(AGENT), actor(AGENT), { portal: "imobiliare" }, "read:portals")).toMatchObject({ ok: false, error: expect.stringContaining("Setări → Portaluri") });
  });
});

describe("HP2: din listă, anularea și mutarea unei programări, cu aprobare (HP1)", () => {
  const decide = (userId: string, runId: string, approved: boolean) => crmDecisionForUser(userId, runId, approved, db(userId));

  it("mutarea: cardul spune de la ce oră la ce oră; fără „Aprobă” nu se schimbă nimic, apoi vechea se anulează și cea nouă se salvează", async () => {
    const soon = new Date(Date.now() + 26 * 3_600_000);
    soon.setUTCMinutes(0, 0, 0);
    await schedule(P_1516, "storia", soon.toISOString());
    const later = new Date(soon.getTime() + 2 * 3_600_000);
    const parts = (await import("@/lib/portals/publish-schedule")).utcToBucharestParts(later.toISOString());
    world.script.push(calls("portal_schedule", { propertyIds: [P_1516], portals: ["storia"], date: parts.date, time: parts.time }), says("Am pregătit mutarea. Așteaptă aprobarea ta."));
    const response = await ask(AGENT, "muta programarea lui HB-1516 de pe storia cu doua ore mai tarziu", { propertyId: P_1516 });
    const card = crmApprovalView(response.run as never);
    expect(card?.changes.map((change) => change.to)).toEqual(expect.arrayContaining(["Mutarea programării", "Storia.ro"]));
    expect(card?.changes.at(-1)).toMatchObject({ from: expect.stringContaining("Storia.ro: programat la"), to: expect.stringContaining("programarea de pe Storia.ro se mută la") });
    expect(await scheduleRows()).toEqual([expect.objectContaining({ status: "scheduled", at: soon.toISOString().replace(".000Z", "Z") })]);

    expect(await decide(AGENT, response.run?.id as string, true)).toMatchObject({ ok: true, run: { status: "completed", execution: { ok: true } } });
    expect(await scheduleRows()).toEqual([
      expect.objectContaining({ status: "cancelled", at: soon.toISOString().replace(".000Z", "Z"), reason: "Mutată la altă oră de utilizator." }),
      expect.objectContaining({ status: "scheduled", at: later.toISOString().replace(".000Z", "Z") }),
    ]);
    // A doua aprobare nu mai face nimic.
    await decide(AGENT, response.run?.id as string, true);
    expect(await scheduleRows()).toHaveLength(2);
    expect(world.enqueued).toEqual([]);
  });

  it("anularea din listă este tot o propunere; respinsă, programarea rămâne", async () => {
    const soon = new Date(Date.now() + 26 * 3_600_000).toISOString();
    await schedule(P_1516, "storia", soon);
    world.script.push(calls("portal_schedule_cancel", { propertyIds: [P_1516], portals: ["storia"] }), says("Am pregătit anularea. Așteaptă aprobarea ta."));
    const response = await ask(AGENT, "anuleaz-o pe cea de pe storia", { propertyId: P_1516 });
    expect(response.run).toMatchObject({ status: "suspended", proposal: { tool: "portal_schedule_cancel" } });
    await decide(AGENT, response.run?.id as string, false);
    expect((await scheduleRows()).map((row) => row.status)).toEqual(["scheduled"]);
  });
});

describe("HP2: la fel cu Gemini și cu Muse", () => {
  it("cele două citiri sunt declarate identic pentru ambii furnizori și nu cer aprobare", () => {
    const names = ["list_portal_schedules", "count_portal_listings"];
    for (const name of names) {
      expect(HABI_READ_TOOLS).toContain(name);
      expect(findAiTool(name)).toMatchObject({ kind: "read", capability: "read:portals", category: "habi" });
      expect(checkActionPolicy(name)).not.toMatchObject({ requiresApproval: true });
    }
    const declarations = aiToolDeclarations(true).filter((tool) => names.includes(tool.name));
    expect(declarations).toHaveLength(2);
    const gemini = JSON.stringify(toGeminiTools(declarations));
    const muse = museRequestBody("muse-spark-1.3", { system: buildAiSystemPrompt(declarations), messages: [{ role: "user", content: "cate am programate maine pe storia?" }], tools: declarations } as never) as { tools: { function: { name: string; parameters: unknown } }[]; messages: { content: unknown }[] };
    expect(muse.tools.map((tool) => tool.function.name)).toEqual(names);
    for (const declaration of declarations) {
      expect(gemini).toContain(`"name":"${declaration.name}"`);
      expect(muse.tools.find((tool) => tool.function.name === declaration.name)?.function.parameters).toEqual(declaration.parameters);
    }
    // Aceleași instrucțiuni la amândoi: regula datelor și a zilei exacte.
    const system = buildAiSystemPrompt(declarations);
    expect(JSON.stringify(muse.messages[0])).toContain("list_portal_schedules");
    expect(system).toContain("Azi, 31 decembrie, ai 4 publicări programate pe Storia. Pentru 1 ianuarie nu ai niciuna.");
    expect(system).toContain("mutarea ei la altă oră (portal_schedule");
  });
});
