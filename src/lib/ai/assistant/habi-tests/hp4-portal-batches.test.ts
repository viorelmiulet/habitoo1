// HP4 — Habi publică sau retrage oricâte anunțuri, cu o singură aprobare.
// Drumul unei conversații reale: pasul comun al cererii, ruta care transmite răspunsul, propunerea suspendată și
// „Aprobă”. Selecția este rezolvată de server cu drepturile utilizatorului, starea vine din funcțiile reale ale
// ecranelor, iar lotul pornește prin `startPortalBulkJobCore`, ca din lista Proprietăți.
// Baza de probă, MODEL SIMULAT, lot scris în baza de probă fără worker: nicio publicare reală, niciun apel la
// portaluri sau la AI, niciun email. Numai date inventate.
import { readFileSync } from "node:fs";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiGenerateRequest, AiGenerateResult } from "@/lib/ai/providers/types";
import { ADMIN, AGENT, AGENT_B, COLLEAGUE, ORG_A, ORG_B, client, database, id, openDatabase, seed, server, type Row } from "./db";

type Seen = { system: string; messages: { role: string; content: string; toolName?: string }[]; tools: string[] };
const world = vi.hoisted(() => ({ script: [] as ((request: unknown) => unknown)[], seen: [] as unknown[], caller: "", missing: [] as string[] }));
const seen = () => world.seen as Seen[];
const says = (text: string) => (): AiGenerateResult => ({ text, toolCalls: [], inputTokens: 100, outputTokens: 20 });
const calls = (name: string, args: Row) => (): AiGenerateResult => ({ text: "", toolCalls: [{ name, arguments: args, id: `apel-${name}` }], inputTokens: 100, outputTokens: 10 });

/** Coada de publicare a bazei de probă: scrie rândul din coadă și bifa, fără niciun portal. */
async function queue(args: Row) {
  const jobs = args["_jobs"] as { portal_key: string; enabled: boolean }[];
  for (const job of jobs) {
    await server("insert into portal_publish_jobs (organization_id, property_id, portal_key, enabled, requested_by) values ($1,$2,$3,$4,$5)", [args["_org"], args["_property"], job.portal_key, job.enabled, args["_actor"]]);
    await server("delete from portal_publications where property_id = $1 and portal_key = $2", [args["_property"], job.portal_key]);
    await server("insert into portal_publications (organization_id, property_id, portal_key, enabled, status) values ($1,$2,$3,$4,$5)", [args["_org"], args["_property"], job.portal_key, job.enabled, job.enabled ? "pending" : "disabled"]);
  }
  return { data: { queued: jobs.map((job) => job.portal_key) }, error: null };
}
/** Pornirea lotului în baza de probă: lotul și elementele lui, ca `start_portal_bulk_job`, fără worker și fără portal. */
async function startLot(args: Row) {
  const accepted = args["_accepted"] as Row[], skipped = args["_skipped"] as Row[];
  const [job] = await server<{ id: string }>("insert into portal_bulk_jobs (organization_id, requested_by, total, done, status) values ($1,$2,$3,$4,$5) returning id",
    [args["_org"], args["_requested_by"], accepted.length + skipped.length, skipped.length, accepted.length === 0 ? "done" : "queued"]);
  const shape = "x(property_id uuid, portal_key text, enabled boolean, promoted boolean, message text)";
  await server(`insert into portal_bulk_items (job_id, property_id, portal_key, enabled, promoted) select $1, x.property_id, x.portal_key, x.enabled, x.promoted from jsonb_to_recordset($2::jsonb) as ${shape}`, [job?.id, JSON.stringify(accepted)]);
  await server(`insert into portal_bulk_items (job_id, property_id, portal_key, enabled, promoted, status, message) select $1, x.property_id, x.portal_key, x.enabled, x.promoted, 'skipped', x.message from jsonb_to_recordset($2::jsonb) as ${shape}`, [job?.id, JSON.stringify(skipped)]);
  return { data: { job_id: job?.id, queued: accepted.length, skipped: skipped.length }, error: null };
}
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    const base = client();
    return { ...base, rpc: (name: string, args: Row = {}) => (name === "start_portal_publish_jobs_detailed" ? queue(args) : name === "start_portal_bulk_job" ? startLot(args) : base.rpc(name, args)) };
  },
}));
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

// Starea pe portaluri vine din funcțiile REALE ale filei Publicare (matricea, stările agenției, portalurile activate);
// numai drepturile sunt cele ale bazei de probă.
vi.mock("@/lib/portals.functions", async (original) => ({
  ...(await original<Record<string, unknown>>()),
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
}));
vi.mock("@/lib/site-feed/mapper", () => ({ isPropertyFeedEligible: (row: Row) => row["status"] === "active" }));
// Datele cerute de portal: anunțurile din `world.missing` au un câmp lipsă; regula rămâne a portalului.
vi.mock("@/lib/portals/requirements.server", () => ({ loadRequirementSubjects: async (_admin: unknown, _org: string, ids: string[]) => new Map(ids.map((propertyId) => [propertyId, { lipsa: world.missing.includes(propertyId) }])) }));
vi.mock("@/lib/portals/requirements", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  validatePortalRequirements: (_portal: string, subject: { lipsa?: boolean }) => ({ missing: subject.lipsa ? [{ label: "Etaj" }] : [] }),
}));

vi.mock("@/lib/portals/housera/listing.server", () => ({ loadHouseraComplexNames: async () => new Map() }));
vi.mock("@/lib/portals/feed-pickup.server", () => ({ loadIndexFeedPickups: async () => ({}) }));
// Locurile de publicare se citesc cu funcția reală, din tabelele bazei de probă.
vi.mock("@/lib/portals/slots.server", async (original) => ({ ...(await original<Record<string, unknown>>()), ensurePortalSlotAvailable: async () => ({ ok: true }) }));
vi.mock("@/lib/mobile-portals.server", () => ({ loadMobilePortalContext: async () => ({ scheduled: new Set(), busy: new Set(), latestFailed: new Set(), slots: new Map() }) }));
vi.mock("@/lib/property-completeness.server", () => ({ loadPropertyCompleteness: async () => ({ property: {}, result: {}, message: null }), publishPropertyCheckedCore: async () => undefined }));
// Ruta reală a conversației: utilizatorul conectat este cel al testului, cu clientul care citește cu drepturile lui.
vi.mock("@/lib/ai/assistant/habi-stream.server", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  habiStreamCaller: async () => (world.caller ? { userId: world.caller, db: client(world.caller) } : null),
}));
vi.mock("@/lib/ai-consent.server", () => ({ aiConsentGate: async () => ({ allowed: true }), consentHeaders: () => ({}), museTextProviderOn: async () => false, readAiConsentRow: async () => null }));
vi.mock("@/lib/org-access.server", () => ({ assertOrgActive: async () => undefined }));

import { crmApprovalView } from "@/lib/ai/assistant/approval";
import { BATCH_SKIP, PORTAL_BATCH_MAX_PAIRS, listingCount } from "@/lib/ai/agents/portal/batch";
import { PORTAL_PROPOSAL_EXPIRED } from "@/lib/ai/agents/portal/actions";
import { BATCH_NOT_VISIBLE, runPortalBatch } from "@/lib/ai/agents/portal/batch.server";
import { crmDecisionForUser, portalOutcomesForUser } from "@/lib/ai/assistant/cores.server";
import { HABI_STREAM_PATH, createHabiEventReader, type HabiStreamEvent } from "@/lib/ai/assistant/habi-stream";
import { buildAiSystemPrompt } from "@/lib/ai/prompts/system";
import { executeAiTool } from "@/lib/ai/tools/executors.server";
import { aiToolDeclarations, findAiTool } from "@/lib/ai/tools/registry";
import { decideMobileHabi } from "@/lib/mobile-habi.server";
import { withRequestPortalCatalog } from "@/lib/portal-catalog.server";
import { Route as StreamRoute } from "@/routes/api/public/habi/stream";

const SERVER_FN = "/_serverFn/abc";
const PHONE = "/api/public/mobile/habi/approvals";
const P = (n: number) => id(2000 + n);
const db = (uid: string) => client(uid) as never;
const toolResult = (call: Seen | undefined, name: string) => call?.messages.find((m) => m.role === "tool_result" && m.toolName === name)?.content ?? "";
const lots = () => server<{ id: string; requested_by: string; total: number; status: string }>("select id, requested_by, total, status from portal_bulk_jobs order by created_at");
const items = (status = "queued") => server<{ property_id: string; portal_key: string; enabled: boolean; promoted: boolean | null; reference: string; message: string | null }>(
  "select i.property_id, i.portal_key, i.enabled, i.promoted, i.message, p.reference from portal_bulk_items i join properties p on p.id = i.property_id where i.status = $1 order by p.reference", [status]);
const singles = () => server<Row>("select property_id from portal_publish_jobs");
const runs = () => server<{ id: string; status: string }>("select id, status from ai_workflow_runs order by created_at");

type Card = NonNullable<ReturnType<typeof crmApprovalView>>;
type WebTurn = { status: string; answer: string; conversationId: string | null; run?: { id: string; status: string; proposalLabel: string } };
type PhoneTurn = { approval: { runId: string; title: string; entity: string; changes: { label: string; to: string }[]; warnings: string[] } | null; conversationId: string | null; error: string | null };

async function converse<T>(userId: string, message: string, surface: "web" | "mobile" = "web"): Promise<T> {
  world.caller = userId;
  const post = (StreamRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;
  const request = new Request(`https://crm.exemplu.test${HABI_STREAM_PATH}`, { method: "POST", body: JSON.stringify({ surface, turnId: crypto.randomUUID(), message }) });
  const response = await withRequestPortalCatalog(new URL(request.url).pathname, () => post({ request }));
  expect(response.status).toBe(200);
  const events: HabiStreamEvent[] = [];
  const reader = createHabiEventReader((event) => events.push(event));
  reader.push(new Uint8Array(await response.arrayBuffer()));
  reader.end();
  const done = events.find((event) => event.t === "done");
  if (!done || done.t !== "done") throw new Error(`fluxul nu s-a încheiat cu un răspuns: ${JSON.stringify(events.at(-1))}`);
  return done.result as T;
}
const propose = <T = WebTurn>(userId: string, message: string, tool: string, args: Row, surface: "web" | "mobile" = "web") => {
  world.script.push(calls(tool, args), says("Am pregătit propunerea. Așteaptă aprobarea ta."));
  return converse<T>(userId, message, surface);
};
const approve = (userId: string, runId: string, approved = true) => withRequestPortalCatalog(SERVER_FN, () => crmDecisionForUser(userId, runId, approved, db(userId)));
const cardOf = (turn: WebTurn) => crmApprovalView(turn.run as never) as Card;
const row = (card: Card, label: string) => card.changes.find((change) => change.label === label)?.to;

const FROM_STORIA = { selection: { portal: "Storia", state: "published" }, portals: ["DealAlert"] };

/** `count` anunțuri inventate ale agenției A, HB-2001…, publicate pe site și pe Storia, nepublicate pe DealAlert. */
async function listings(count: number, from = 1) {
  await server(
    `insert into properties (id, organization_id, reference, title, description, property_type, transaction_kind, status, price, rooms, city, assigned_to, publish_status)
     select ('00000000-0000-4000-8000-' || lpad((2000 + n)::text, 12, '0'))::uuid, $1::uuid, 'HB-' || (2000 + n), 'Apartament inventat ' || n, 'Descriere inventată.', 'apartment', 'sale', 'active',
       50000 + n, 2, 'București', $2::uuid, 'published' from generate_series($3::int, $4::int) n`,
    [ORG_A, AGENT, from, from + count - 1],
  );
  await server(
    `insert into portal_publications (organization_id, property_id, portal_key, enabled, status)
     select $1::uuid, ('00000000-0000-4000-8000-' || lpad((2000 + n)::text, 12, '0'))::uuid, 'storia', true, 'synced' from generate_series($2::int, $3::int) n`,
    [ORG_A, from, from + count - 1],
  );
  await server(
    `insert into portal_listings (organization_id, property_id, portal, status)
     select $1::uuid, ('00000000-0000-4000-8000-' || lpad((2000 + n)::text, 12, '0'))::uuid, 'storia', 'published' from generate_series($2::int, $3::int) n`,
    [ORG_A, from, from + count - 1],
  );
}

beforeAll(async () => {
  await openDatabase();
  await database().exec(`
    alter table public.audit_logs add column if not exists created_by uuid;
    alter table public.profiles add column email text, add column phone text, add column avatar_url text;
    create table public.portal_connections (id uuid primary key default gen_random_uuid(), organization_id uuid not null, portal text not null, status text, activated boolean not null default false);
    create table public.portal_api_keys (organization_id uuid not null, portal text not null, status text not null default 'active');
    create table public.portal_publications (id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal_key text not null,
      enabled boolean not null default false, status text, last_synced_at timestamptz, last_error text, last_warning text, external_ref text, promoted boolean, imobiliare_mode text,
      alert_message text, alert_last_at timestamptz, alert_operation text);
    create table public.portal_listings (id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal text not null, status text not null,
      last_sync_at timestamptz, last_error text, last_warning text, external_id text, public_url text, portal_offers jsonb, imobiliare_mode text, valid_to timestamptz,
      storia_advert_states jsonb, withdraw_reason text);
    create table public.partner_api_publications (organization_id uuid not null, property_id uuid not null, portal text not null, status text not null, url text, reasons jsonb not null default '[]'::jsonb,
      occurred_at timestamptz not null default now());
    grant select on public.partner_api_publications to authenticated;
    create table public.portal_publish_jobs (id uuid primary key default gen_random_uuid(), organization_id uuid not null, property_id uuid not null, portal_key text not null,
      enabled boolean not null, status text not null default 'queued', result_ok boolean, result_message text, requested_by uuid, created_at timestamptz not null default now());
    create table public.portal_bulk_jobs (id uuid primary key default gen_random_uuid(), organization_id uuid not null, requested_by uuid, status text not null default 'queued',
      total int not null default 0, done int not null default 0, failed int not null default 0, created_at timestamptz not null default now());
    create table public.portal_bulk_items (id uuid primary key default gen_random_uuid(), job_id uuid not null, property_id uuid not null, portal_key text not null, enabled boolean not null,
      promoted boolean, status text not null default 'queued', message text, created_at timestamptz not null default now());
    create table public.portal_slot_limits (id uuid primary key default gen_random_uuid(), organization_id uuid not null, portal_key text not null, total_slots int);
    create table public.portal_slot_allocations (id uuid primary key default gen_random_uuid(), organization_id uuid not null, portal_key text not null, user_id uuid not null, slots int);
    create table public.dynamic_feed_portals (slug text primary key, display_name text not null, key_prefix text not null, website text, logo_path text, xml_enabled boolean not null default false,
      propertybook_xml_enabled boolean not null default false, active boolean not null default true, show_public boolean not null default true, integration_mode text not null default 'api');
    insert into public.dynamic_feed_portals (slug, display_name, key_prefix) values ('dealalert','DealAlert','hbde_');
  `);
  const migration = readFileSync("drizzle/migrations/0138_portal_publish_schedules.sql", "utf8").replaceAll("--> statement-breakpoint", "");
  await database().exec(migration.slice(0, migration.indexOf("CREATE OR REPLACE FUNCTION")));
}, 120_000);
afterAll(async () => { await database().close(); });
afterEach(() => { vi.restoreAllMocks(); });
beforeEach(async () => {
  world.script.length = 0; world.seen.length = 0; world.caller = ""; world.missing.length = 0;
  await database().exec("delete from portal_bulk_items; delete from portal_bulk_jobs; delete from portal_slot_limits; delete from portal_slot_allocations; delete from portal_publish_schedules; delete from portal_publish_jobs; delete from portal_listings; delete from portal_publications; delete from partner_api_publications; delete from portal_api_keys; delete from portal_connections;");
  await seed();
  await server("update profiles set email = 'agent@exemplu.test', phone = '0712345678'");
  await server("insert into portal_connections (organization_id, portal, status, activated) values ($1,'storia','connected',true), ($1,'dealalert','pending',true), ($2,'storia','connected',true)", [ORG_A, ORG_B]);
  await server("insert into portal_api_keys (organization_id, portal) values ($1,'dealalert')", [ORG_A]);
  await listings(61);
});

describe("HP4: un lot cu o singură aprobare", () => {
  it("61 de anunțuri publicate pe Storia, nepublicate pe DealAlert: un singur card cu 61, o aprobare, un singur lot cu 61 de elemente", async () => {
    const turn = await propose(ADMIN, "vreau să publici toate ofertele care sunt publicate pe storia și pe dealalert", "portal_publish", FROM_STORIA);
    expect(turn.run).toMatchObject({ status: "suspended", proposalLabel: "Publicare pe portaluri" });
    const card = cardOf(turn);
    expect(card.entity).toBe("61 de anunțuri");
    expect(card.entityLabel).toBe("Anunțuri");
    expect(row(card, "Portal")).toBe("DealAlert");
    expect(row(card, "Se trimit")).toBe("61 de anunțuri");
    // Cererea ambiguă: cardul scrie limpede ce a înțeles Habi.
    expect(row(card, "Ce am înțeles")).toMatch(/^Iau anunțurile publicate pe Storia.* și le public pe DealAlert\.$/);
    // Referințele stau într-o listă care se deschide, nu pe rândurile cardului.
    expect(card.changes.length).toBeLessThan(8);
    expect(JSON.stringify(card.changes)).not.toContain("HB-2001");
    expect(card.details?.[0]).toMatchObject({ label: "Anunțurile care se trimit (61)" });
    expect(card.details?.[0]?.items).toHaveLength(61);
    expect(card.details?.[0]?.items.slice(0, 2)).toEqual(["HB-2001", "HB-2002"]);
    // Modelul primește cifrele, nu 61 de rânduri.
    expect(toolResult(seen()[1], "portal_publish")).toContain("61 de anunțuri");
    expect(toolResult(seen()[1], "portal_publish")).not.toContain("HB-2030");

    // Fără aprobare nu se scrie nimic.
    expect(await lots()).toEqual([]);
    expect(await singles()).toEqual([]);

    const decision = await approve(ADMIN, turn.run?.id as string);
    expect(decision.ok && decision.run.execution).toMatchObject({ ok: true, message: expect.stringMatching(/^Am trimis la publicare 61 de anunțuri pe DealAlert, într-un singur lot\. Nu sunt încă publicate/) });
    expect(await lots()).toMatchObject([{ requested_by: ADMIN, total: 61, status: "queued" }]);
    const queued = await items();
    expect(queued).toHaveLength(61);
    expect(queued.every((item) => item.portal_key === "dealalert" && item.enabled === true && item.promoted === null)).toBe(true);
    // Nicio trimitere anunț cu anunț, pe lângă lot.
    expect(await singles()).toEqual([]);

    // Aprobarea apăsată a doua oară nu creează alt lot.
    expect(await approve(ADMIN, turn.run?.id as string)).toMatchObject({ ok: false });
    expect(await lots()).toHaveLength(1);
    expect(await items()).toHaveLength(61);
  });

  it("propunerea respinsă nu scrie nimic", async () => {
    const turn = await propose(ADMIN, "publică tot ce am pe storia și pe dealalert", "portal_publish", FROM_STORIA);
    await approve(ADMIN, turn.run?.id as string, false);
    expect(await lots()).toEqual([]);
    expect(await singles()).toEqual([]);
  });

  it("5 anunțuri cu probleme diferite: se trimit 56, iar cele 5 apar grupate pe motiv", async () => {
    await server("update properties set status = 'sold' where id = $1", [P(1)]);
    await server("update properties set publish_status = 'draft' where id = $1", [P(2)]);
    world.missing.push(P(3));
    await server("update profiles set phone = null where id = $1", [ADMIN]);
    await server("update properties set assigned_to = $2 where id = $1", [P(4), ADMIN]);
    await server("insert into portal_publications (organization_id, property_id, portal_key, enabled, status) values ($1,$2,'dealalert',true,'pending')", [ORG_A, P(5)]);

    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    const card = cardOf(turn);
    expect(row(card, "Se trimit")).toBe("56 de anunțuri");
    for (const reason of [BATCH_SKIP.status, BATCH_SKIP.site, BATCH_SKIP.missing("DealAlert"), BATCH_SKIP.contact, BATCH_SKIP.already("DealAlert")]) {
      expect(row(card, `Sărite – ${reason}`)).toBe("1 anunț");
    }
    expect(card.details?.map((detail) => detail.items.length)).toEqual([56, 1, 1, 1, 1, 1]);

    const decision = await approve(ADMIN, turn.run?.id as string);
    expect(decision.ok && decision.run.execution?.ok).toBe(true);
    const queued = await items();
    expect(queued).toHaveLength(56);
    expect(queued.map((item) => item.reference)).not.toEqual(expect.arrayContaining(["HB-2001", "HB-2002", "HB-2003", "HB-2004", "HB-2005"]));
  });

  it("un anunț nou apărut între propunere și aprobare nu intră în lot, iar unul schimbat între timp se sare singur, cu motiv", async () => {
    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    await listings(1, 99);
    await server("update properties set price = 1 where id = $1", [P(7)]);

    const decision = await approve(ADMIN, turn.run?.id as string);
    expect(decision.ok && decision.run.execution).toMatchObject({ ok: true, message: expect.stringContaining("Am trimis la publicare 60 de anunțuri pe DealAlert") });
    expect(decision.ok && decision.run.execution?.message).toContain("s-au schimbat de când am pregătit propunerea (1)");
    const queued = await items();
    expect(queued).toHaveLength(60);
    expect(queued.some((item) => item.reference === "HB-2099" || item.reference === "HB-2007")).toBe(false);
    expect(await items("skipped")).toMatchObject([{ reference: "HB-2007", message: BATCH_SKIP.changed }]);
    expect(await lots()).toHaveLength(1);
  });

  it("propunerea expiră după 30 de minute, iar fără aprobare nu se execută: nu pleacă nimic", async () => {
    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    const [stored] = await server<{ json: string }>("select state->'proposal'->>'argumentsJson' as json from ai_workflow_runs where id = $1", [turn.run?.id]);
    const args = JSON.parse(stored?.json as string) as Row;
    const admin = { userId: ADMIN, organizationId: ORG_A, role: "admin" } as never;
    const late = await withRequestPortalCatalog(SERVER_FN, () => runPortalBatch(admin, "portal_publish", args, "write:portals", { approvalGranted: true, db: db(ADMIN), now: Date.now() + 31 * 60_000 }));
    expect(late).toMatchObject({ ok: false, error: PORTAL_PROPOSAL_EXPIRED });
    const unapproved = await withRequestPortalCatalog(SERVER_FN, () => executeAiTool(admin, "portal_publish", args, { approvalGranted: false, db: db(ADMIN) }));
    expect(unapproved).toMatchObject({ ok: false });
    expect(await lots()).toEqual([]);
  });
});

describe("HP4: drepturi", () => {
  it("un agent trimite numai anunțurile lui; pe ale colegului nu le poate trimite nici cu o propunere străină", async () => {
    await server("update properties set assigned_to = $1 where id = any($2::uuid[])", [COLLEAGUE, [P(1), P(2), P(3)]]);
    const turn = await propose(AGENT, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    expect(row(cardOf(turn), "Se trimit")).toBe("58 de anunțuri");
    const decision = await approve(AGENT, turn.run?.id as string);
    expect(decision.ok && decision.run.execution?.ok).toBe(true);
    const queued = await items();
    expect(queued).toHaveLength(58);
    expect(queued.some((item) => ["HB-2001", "HB-2002", "HB-2003"].includes(item.reference))).toBe(false);

    // O propunere pregătită pentru administrator, executată cu drepturile agentului: anunțurile colegului sunt sărite.
    await database().exec("delete from portal_bulk_items; delete from portal_bulk_jobs;");
    const admin = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    const [stored] = await server<{ json: string }>("select state->'proposal'->>'argumentsJson' as json from ai_workflow_runs where id = $1", [admin.run?.id]);
    const result = await withRequestPortalCatalog(SERVER_FN, () => executeAiTool({ userId: AGENT, organizationId: ORG_A, role: "agent" } as never, "portal_publish", JSON.parse(stored?.json as string) as Row, { approvalGranted: true, db: db(AGENT) }));
    expect(result).toMatchObject({ ok: true });
    expect((await items()).some((item) => ["HB-2001", "HB-2002", "HB-2003"].includes(item.reference))).toBe(false);
    expect(await items("skipped")).toMatchObject([{ reference: "HB-2001", message: BATCH_SKIP.gone }, { reference: "HB-2002" }, { reference: "HB-2003" }]);
  });

  it("anunțuri numite pe care utilizatorul nu le vede opresc propunerea; altă agenție nu primește nimic", async () => {
    world.script.push(calls("portal_publish", { propertyIds: Array.from({ length: 12 }, (_, index) => P(index + 1)), portals: ["Storia"] }), says("Nu pot."));
    await converse<WebTurn>(AGENT_B, "publică-le pe storia");
    expect(toolResult(seen().at(-1), "portal_publish")).toContain(BATCH_NOT_VISIBLE.slice(0, 40));
    expect(await runs()).toEqual([]);
    expect(await lots()).toEqual([]);
  });
});

describe("HP4: locuri, limita unui lot, retragere", () => {
  it("locuri insuficiente: cardul spune câte încap, pleacă numai acelea, în ordinea referinței", async () => {
    await server("insert into portal_slot_limits (organization_id, portal_key, total_slots) values ($1,'dealalert',10)", [ORG_A]);
    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    const card = cardOf(turn);
    expect(row(card, "Se trimit")).toBe("10 anunțuri");
    expect(row(card, `Sărite – ${BATCH_SKIP.slots("DealAlert")}`)).toBe("51 de anunțuri");
    expect(card.warnings.join(" ")).toContain("DealAlert: locurile de publicare ajung pentru 10 anunțuri din 61");

    await approve(ADMIN, turn.run?.id as string);
    expect((await items()).map((item) => item.reference)).toEqual(Array.from({ length: 10 }, (_, index) => `HB-${2001 + index}`));
  });

  it("peste 500 de perechi: Habi spune câte sunt și propune primele 500", async () => {
    await listings(459, 100);
    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    const card = cardOf(turn);
    expect(row(card, "Se trimit")).toBe(listingCount(PORTAL_BATCH_MAX_PAIRS));
    expect(card.warnings.join(" ")).toContain("Sunt 520 de trimis, dar o propunere acoperă cel mult 500. Propun primele 500");
    await approve(ADMIN, turn.run?.id as string);
    expect(await lots()).toMatchObject([{ total: 500 }]);
    expect(await items()).toHaveLength(500);
  }, 60_000);

  it("retragere în lot: un card, o aprobare, un lot de debifări", async () => {
    const turn = await propose(ADMIN, "retrage tot de pe storia", "portal_withdraw", { selection: { portal: "storia", state: "published" }, portals: ["storia"] });
    expect(turn.run).toMatchObject({ status: "suspended", proposalLabel: "Retragere de pe portaluri" });
    const card = cardOf(turn);
    expect(row(card, "Se retrag")).toBe("61 de anunțuri");
    expect(card.details?.[0]?.label).toBe("Anunțurile care se retrag (61)");
    const decision = await approve(ADMIN, turn.run?.id as string);
    expect(decision.ok && decision.run.execution?.message).toMatch(/^Am trimis la retragere 61 de anunțuri pe /);
    const queued = await items();
    expect(queued).toHaveLength(61);
    expect(queued.every((item) => item.portal_key === "storia" && item.enabled === false)).toBe(true);
  });

  it("peste 10 anunțuri numite de om devin un lot, fără selecție", async () => {
    const turn = await propose(ADMIN, "publică-le pe dealalert", "portal_publish", { propertyIds: Array.from({ length: 12 }, (_, index) => P(index + 1)), portals: ["deal alert"] });
    const card = cardOf(turn);
    expect(card.entity).toBe("12 anunțuri");
    expect(row(card, "Ce am înțeles")).toBe("Iau cele 12 anunțuri numite și le public pe DealAlert.");
    await approve(ADMIN, turn.run?.id as string);
    expect(await items()).toHaveLength(12);
  });
});

describe("HP4: ce rămâne ca înainte și ce spune Habi după", () => {
  it("o cerere mică, cu un anunț numit, merge ca înainte: card pe nume și coada de publicare, fără lot", async () => {
    const turn = await propose(ADMIN, "publică HB-2001 pe DealAlert", "portal_publish", { propertyIds: [P(1)], portals: ["DealAlert"] });
    const card = cardOf(turn);
    expect(card.entity).toMatch(/^HB-2001 — /);
    expect(card.changes.at(-1)).toMatchObject({ label: "Ce se schimbă", to: "se trimite la publicare pe DealAlert" });
    expect(card.details).toBeUndefined();
    const decision = await approve(ADMIN, turn.run?.id as string);
    expect(decision.ok && decision.run.execution?.message).toMatch(/^Trimis la publicare: HB-2001 pe DealAlert\./);
    expect(await singles()).toEqual([{ property_id: P(1) }]);
    expect(await lots()).toEqual([]);
  });

  it("după trimitere: rezultatul apare o singură dată, cu numere, motive grupate și linkul listei filtrate", async () => {
    const turn = await propose(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA);
    await approve(ADMIN, turn.run?.id as string);
    const waiting = await withRequestPortalCatalog(SERVER_FN, () => portalOutcomesForUser(ADMIN, { runId: turn.run?.id as string }));
    expect(waiting).toMatchObject({ pending: true, texts: [] });

    await server("update portal_bulk_items set status = 'ok' where property_id in (select id from properties where reference <= 'HB-2050')");
    await server("update portal_bulk_items set status = 'failed', message = 'Prețul lipsește.' where status = 'queued'");
    await server("update portal_bulk_jobs set status = 'done'");
    await server("insert into portal_publications (organization_id, property_id, portal_key, enabled, status) select $1::uuid, property_id, 'dealalert', true, 'pending' from portal_bulk_items where status = 'ok'", [ORG_A]);
    const outcome = await withRequestPortalCatalog(SERVER_FN, () => portalOutcomesForUser(ADMIN, { runId: turn.run?.id as string }));
    expect(outcome.texts).toHaveLength(1);
    const text = outcome.texts[0] as string;
    expect(text).toContain("Rezultatul lotului de la portaluri:");
    expect(text).toContain("DealAlert: 50 publicate, 11 refuzate.");
    expect(text).toContain("– 11 × Prețul lipsește.");
    expect(text).toContain("(/app/properties?portal=dealalert:published)");
    expect(text.split("\n").length).toBeLessThan(8);
    // A doua citire nu mai scrie nimic.
    expect((await withRequestPortalCatalog(SERVER_FN, () => portalOutcomesForUser(ADMIN, { runId: turn.run?.id as string }))).texts).toEqual([]);
  });

  it("aplicația de telefon primește cardul cu numerele și motivele, fără listă și fără eroare, și aprobă lotul", async () => {
    await server("insert into portal_publications (organization_id, property_id, portal_key, enabled, status) values ($1,$2,'dealalert',true,'pending')", [ORG_A, P(5)]);
    const turn = await propose<PhoneTurn>(ADMIN, "publică pe dealalert tot ce e pe storia", "portal_publish", FROM_STORIA, "mobile");
    expect(turn.error).toBeNull();
    expect(turn.approval).toMatchObject({ title: "Publicare pe portaluri", entity: "60 de anunțuri" });
    expect(turn.approval?.changes.find((change) => change.label === "Se trimit")?.to).toBe("60 de anunțuri");
    expect(turn.approval?.changes.some((change) => change.label === `Sărite – ${BATCH_SKIP.already("DealAlert")}` && change.to === "1 anunț")).toBe(true);
    expect(JSON.stringify(turn)).not.toContain("details");
    expect(JSON.stringify(turn)).not.toContain("/app/properties/");
    const decided = await withRequestPortalCatalog(PHONE, () => decideMobileHabi(ADMIN, "crm", turn.approval?.runId as string, true, db(ADMIN)));
    expect(decided.error).toBeNull();
    expect(decided.entries[0]?.content).toMatch(/^Acțiune aprobată: Am trimis la publicare 60 de anunțuri pe DealAlert/);
    expect(await items()).toHaveLength(60);
  });

  it("instrumentele spun modelului că există loturi și cum se citește o cerere ambiguă", () => {
    const publish = findAiTool("portal_publish");
    expect(JSON.stringify(publish?.parameters)).toContain("selection");
    expect((publish?.parameters as { required?: string[] } | undefined)?.required).toEqual(["portals"]);
    expect(publish?.schema.safeParse({ portals: ["storia"] }).success).toBe(false);
    expect(publish?.schema.safeParse({ selection: { portal: "storia" }, portals: ["dealalert"] }).success).toBe(true);
    expect(findAiTool("portal_schedule")?.schema.safeParse({ selection: { portal: "storia" }, portals: ["dealalert"], date: "2027-01-02", time: "08:00" }).success).toBe(false);
    const prompt = buildAiSystemPrompt(aiToolDeclarations(true));
    expect(prompt).toContain("ia-le pe cele publicate pe Storia și publică-le pe DealAlert");
    expect(prompt).not.toContain("acțiunile în masă");
  });
});
