// HP3 — Habi recunoaște toate portalurile activate ale agenției, și pe cele adăugate din SuperAdmin.
// Drumul unei conversații reale: cererea trece prin pasul comun al serverului (`withRequestPortalCatalog`, chemat de
// `src/start.ts`), apoi prin ruta care transmite răspunsul pe măsură ce este scris. Registrul de portaluri începe gol,
// ca într-un proces nou al serverului, iar starea pe portaluri este citită de funcțiile reale ale filei Publicare.
// Baza de probă, MODEL SIMULAT, coada de publicare a bazei de probă: nicio publicare reală, niciun apel la portaluri
// sau la AI, niciun email. Numai date inventate.
import { readFileSync, readdirSync, statSync } from "node:fs";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AiGenerateRequest, AiGenerateResult } from "@/lib/ai/providers/types";
import { ADMIN, AGENT, AGENT_B, ORG_A, ORG_B, client, database, id, openDatabase, seed, server, type Row } from "./db";

type Seen = { system: string; messages: { role: string; content: string; toolName?: string }[]; tools: string[] };
const world = vi.hoisted(() => ({ script: [] as ((request: unknown) => unknown)[], seen: [] as unknown[], caller: "" }));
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
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    const base = client();
    return { ...base, rpc: (name: string, args: Row = {}) => (name === "start_portal_publish_jobs_detailed" ? queue(args) : base.rpc(name, args)) };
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
vi.mock("@/lib/portals/requirements.server", () => ({ loadRequirementSubjects: async () => new Map() }));
vi.mock("@/lib/portals/housera/listing.server", () => ({ loadHouseraComplexNames: async () => new Map() }));
vi.mock("@/lib/portals/feed-pickup.server", () => ({ loadIndexFeedPickups: async () => ({}) }));
vi.mock("@/lib/portals/slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));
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
import { portalStateUnreadable, resolvePortals } from "@/lib/ai/agents/portal/actions";
import { chatConversationForUser, chatTurnForUser, crmDecisionForUser, portalOutcomesForUser } from "@/lib/ai/assistant/cores.server";
import { HABI_READ_TOOLS } from "@/lib/ai/assistant/habi";
import { HABI_STOP_PATH, HABI_STREAM_PATH, createHabiEventReader, type HabiStreamEvent } from "@/lib/ai/assistant/habi-stream";
import { buildAiSystemPrompt } from "@/lib/ai/prompts/system";
import { executeAiTool } from "@/lib/ai/tools/executors.server";
import { aiToolDeclarations, findAiTool } from "@/lib/ai/tools/registry";
import { decideMobileHabi } from "@/lib/mobile-habi.server";
import { portalCatalogScope } from "@/lib/portal-catalog-scope";
import { withRequestPortalCatalog } from "@/lib/portal-catalog.server";
import { PORTALS } from "@/lib/portals/registry";
import { Route as StreamRoute } from "@/routes/api/public/habi/stream";

const P_1516 = id(1516), P_1517 = id(1517), P_B = id(1601);
const SERVER_FN = "/_serverFn/abc";
const PHONE = "/api/public/mobile/habi/approvals";
const db = (uid: string) => client(uid) as never;
const actor = (userId: string, role: "agent" | "admin" = "admin", organizationId = ORG_A) => ({ userId, organizationId, role }) as never;
const toolResult = (call: Seen | undefined, name: string) => call?.messages.find((m) => m.role === "tool_result" && m.toolName === name)?.content ?? "";
const jobs = () => server<{ property_id: string; portal_key: string; enabled: boolean; requested_by: string }>("select property_id, portal_key, enabled, requested_by from portal_publish_jobs order by created_at");
const schedules = () => server<{ property_id: string; portal_key: string; status: string }>("select property_id, portal_key, status from portal_publish_schedules order by created_at");
const runs = () => server<{ id: string; status: string }>("select id, status from ai_workflow_runs order by created_at");
const tomorrow = () => new Date(Date.now() + 26 * 3_600_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Bucharest" });

type WebTurn = { status: string; answer: string; conversationId: string | null; run?: { id: string; status: string; proposalLabel: string } };
type PhoneTurn = { approval: { runId: string; title: string; entity: string } | null; conversationId: string | null; error: string | null };

/** O cerere de conversație, cum o primește serverul: pasul comun al cererii, apoi ruta reală; răspunsul se citește din flux. */
async function converse<T>(userId: string, message: string, extra: Row = {}, surface: "web" | "mobile" = "web"): Promise<T> {
  world.caller = userId;
  const post = (StreamRoute as unknown as { options: { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;
  const request = new Request(`https://crm.exemplu.test${HABI_STREAM_PATH}`, { method: "POST", body: JSON.stringify({ surface, turnId: crypto.randomUUID(), message, ...extra }) });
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
/** Modelul simulat cheamă unealta, apoi răspunde. */
const propose = <T = WebTurn>(userId: string, message: string, tool: string, args: Row, extra: Row = {}, surface: "web" | "mobile" = "web") => {
  world.script.push(calls(tool, args), says("Am pregătit propunerea. Așteaptă aprobarea ta."));
  return converse<T>(userId, message, extra, surface);
};
/** „Aprobă” de pe site: o funcție de server, cu lista de portaluri a adresei ei. */
const approve = (userId: string, runId: string, approved = true) => withRequestPortalCatalog(SERVER_FN, () => crmDecisionForUser(userId, runId, approved, db(userId)));
/** O unealtă a lui Habi, chemată într-o cerere a conversației. */
const tool = (userId: string, name: string, args: Row, role: "agent" | "admin" = "admin", organizationId = ORG_A) =>
  withRequestPortalCatalog(HABI_STREAM_PATH, () => executeAiTool(actor(userId, role, organizationId), name, args, { db: db(userId) }));
const data = <T,>(result: unknown) => {
  expect(result).toMatchObject({ ok: true });
  return (result as { data: T }).data;
};

beforeAll(async () => {
  await openDatabase();
  await database().exec(`
    alter table public.audit_logs add column if not exists created_by uuid;
    alter table public.profiles add column email text, add column phone text, add column avatar_url text;
    create table public.portal_connections (organization_id uuid not null, portal text not null, status text, activated boolean not null default false);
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
    -- Portalurile adăugate din SuperAdmin: citite din baza de date, nu din cod.
    create table public.dynamic_feed_portals (slug text primary key, display_name text not null, key_prefix text not null, website text, logo_path text, xml_enabled boolean not null default false,
      propertybook_xml_enabled boolean not null default false, active boolean not null default true, show_public boolean not null default true, integration_mode text not null default 'api');
    insert into public.dynamic_feed_portals (slug, display_name, key_prefix) values ('dealalert','DealAlert','hbde_'), ('cauta-ro','cauta.ro','hbca_'), ('vand-ro','vand.ro','hbva_'), ('propri-ro','propri.ro','hbpr_');
  `);
  const migration = readFileSync("drizzle/migrations/0138_portal_publish_schedules.sql", "utf8").replaceAll("--> statement-breakpoint", "");
  await database().exec(migration.slice(0, migration.indexOf("CREATE OR REPLACE FUNCTION")));
}, 120_000);
afterAll(async () => { await database().close(); });
afterEach(() => { vi.restoreAllMocks(); });
beforeEach(async () => {
  world.script.length = 0; world.seen.length = 0; world.caller = "";
  await database().exec("delete from portal_publish_schedules; delete from portal_publish_jobs; delete from portal_listings; delete from portal_publications; delete from partner_api_publications; delete from portal_api_keys; delete from portal_connections;");
  await seed();
  await server("update profiles set email = 'agent@exemplu.test', phone = '0712345678'");
  await server(
    `insert into properties (id, organization_id, reference, title, description, property_type, transaction_kind, status, price, rooms, city, assigned_to, publish_status) values
      ($1,$3,'HB-1516','Apartament 2 camere Tineretului','Descriere inventată.','apartment','sale','active',99000,2,'București',$5,'published'),
      ($2,$3,'HB-1517','Apartament 3 camere Tineretului','Descriere inventată.','apartment','sale','active',129000,3,'București',$5,'published'),
      ($6,$4,'HB-1601','Garsonieră din altă agenție','Descriere inventată.','studio','sale','active',55000,1,'Cluj-Napoca',$7,'published')`,
    [P_1516, P_1517, ORG_A, ORG_B, AGENT, P_B, AGENT_B],
  );
  // Agenția A: Storia și OLX (din cod), DealAlert și cauta.ro (din SuperAdmin). propri.ro există, dar nu este activat.
  // Agenția B: Storia și vand.ro. HB-1517 este deja publicat pe DealAlert și pe OLX.
  await server(
    `insert into portal_connections (organization_id, portal, status, activated) values
      ($1,'storia','connected',true), ($1,'olx_direct','connected',true), ($1,'dealalert','pending',true), ($1,'cauta-ro','pending',true), ($1,'propri-ro','pending',false),
      ($2,'storia','connected',true), ($2,'vand-ro','pending',true)`,
    [ORG_A, ORG_B],
  );
  await server("insert into portal_api_keys (organization_id, portal) values ($1,'dealalert'), ($1,'cauta-ro'), ($2,'vand-ro')", [ORG_A, ORG_B]);
  await server("insert into portal_publications (organization_id, property_id, portal_key, enabled, status) values ($1,$2,'dealalert',true,'pending'), ($1,$2,'olx_direct',true,'synced')", [ORG_A, P_1517]);
  await server("insert into partner_api_publications (organization_id, property_id, portal, status, url) values ($1,$2,'dealalert','published','https://dealalert.exemplu.test/anunt-1517')", [ORG_A, P_1517]);
  await server("insert into portal_listings (organization_id, property_id, portal, status) values ($1,$2,'olx_direct','published')", [ORG_A, P_1517]);
});

describe("HP3: cauza — conversația cu Habi nu primea lista completă de portaluri", () => {
  it("registrul începe gol, ca într-un proces nou: fără pasul comun, portalurile din SuperAdmin lipsesc din lista de portaluri", () => {
    expect(PORTALS.some((portal) => portal.id === "dealalert")).toBe(false);
    expect(PORTALS.some((portal) => portal.id === "storia")).toBe(true);
  });

  it("administratorul: „publică HB-1516 pe DealAlert” dă un card de propunere, iar după „Aprobă” anunțul intră în coada de publicare pentru DealAlert", async () => {
    const response = await propose(ADMIN, "publică HB-1516 pe DealAlert", "portal_publish", { propertyIds: [P_1516], portals: ["DealAlert"] });
    expect(toolResult(seen()[1], "portal_publish")).not.toContain("nu este printre portalurile activate");
    expect(response.run).toMatchObject({ status: "suspended", proposalLabel: "Publicare pe portaluri" });
    const card = crmApprovalView(response.run as never);
    expect(card?.changes.at(-1)).toMatchObject({ label: "Ce se schimbă", to: "se trimite la publicare pe DealAlert" });
    expect(JSON.stringify(card)).not.toContain("dealalert");
    // Fără „Aprobă” nu se întâmplă nimic.
    expect(await jobs()).toEqual([]);

    const decision = await approve(ADMIN, response.run?.id as string);
    expect(decision.ok && decision.run.execution).toMatchObject({ ok: true, message: expect.stringMatching(/^Trimis la publicare: HB-1516 pe DealAlert\./) });
    expect(await jobs()).toEqual([{ property_id: P_1516, portal_key: "dealalert", enabled: true, requested_by: ADMIN }]);
    // O propunere se execută o singură dată.
    expect(await approve(ADMIN, response.run?.id as string)).toMatchObject({ ok: false });
    expect(await jobs()).toHaveLength(1);

    // Rezultatul de după trimitere folosește numele afișat al portalului.
    await server("update portal_publish_jobs set status = 'done', result_ok = true");
    const outcome = await withRequestPortalCatalog(SERVER_FN, () => portalOutcomesForUser(ADMIN, { runId: response.run?.id as string }));
    expect(outcome.texts).toHaveLength(1);
    expect(outcome.texts[0]).toMatch(/^Rezultatul de la portaluri:\nHB-1516 pe DealAlert: /);
    const conversation = await withRequestPortalCatalog(SERVER_FN, () => chatConversationForUser(ADMIN, response.conversationId as string));
    expect(conversation.some((message) => message.content.includes("HB-1516 pe DealAlert"))).toBe(true);
  });

  it("adresele conversației cu Habi primesc lista completă, iar unealta o vede și după ce răspunsul a început să plece", async () => {
    expect(portalCatalogScope(HABI_STREAM_PATH)).toBe("complete");
    expect(portalCatalogScope(HABI_STOP_PATH)).toBe("complete");
    // Lista portalurilor este cerută de model după prima bucată de răspuns: cererea a întors deja fluxul.
    world.script.push(calls("list_agency_portals", {}), says("Ai patru portaluri active."));
    await converse<WebTurn>(ADMIN, "ce portaluri am active?");
    expect(toolResult(seen()[1], "list_agency_portals")).toContain("DealAlert");
  });

  it("protecția: orice rută prin care se ajunge la Habi primește lista completă, după adresa ei", () => {
    const walk = (folder: string): string[] => readdirSync(folder).flatMap((name) => (statSync(`${folder}/${name}`).isDirectory() ? walk(`${folder}/${name}`) : [`${folder}/${name}`]));
    const reaching = walk("src/routes/api").filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .map((file) => ({ file, source: readFileSync(file, "utf8") }))
      .filter(({ source }) => /lib\/ai\/assistant\/|lib\/mobile-habi|lib\/ai\/agents\/(crm|portal)\//.test(source));
    expect(reaching.map(({ file }) => file)).toEqual(expect.arrayContaining(["src/routes/api/public/habi/stream.ts", "src/routes/api/public/habi/stop.ts"]));
    for (const { file, source } of reaching) {
      const url = source.match(/createFileRoute\("([^"]+)"\)/)?.[1];
      expect(url, file).toBeDefined();
      expect(portalCatalogScope((url as string).replace(/\$[A-Za-z]+/g, P_1516)), file).toBe("complete");
    }
    // Site-ul cheamă restul (aprobarea, istoricul, rezultatul portalurilor) prin funcții de server.
    expect(portalCatalogScope(SERVER_FN)).toBe("complete");
    expect(portalCatalogScope(PHONE)).toBe("complete");
  });
});

describe("HP3: aceleași unelte pe site și în aplicația de telefon", () => {
  it("telefonul primește propunerea pe DealAlert și o aprobă; anunțul intră în coadă", async () => {
    const turn = await propose<PhoneTurn>(ADMIN, "publică HB-1516 pe deal alert", "portal_publish", { propertyIds: [P_1516], portals: ["deal alert"] }, {}, "mobile");
    expect(turn.error).toBeNull();
    expect(turn.approval).toMatchObject({ title: "Publicare pe portaluri", entity: "HB-1516 — Apartament 2 camere Tineretului" });
    const decided = await withRequestPortalCatalog(PHONE, () => decideMobileHabi(ADMIN, "crm", turn.approval?.runId as string, true, db(ADMIN)));
    expect(decided.error).toBeNull();
    expect(decided.entries[0]?.content).toMatch(/^Acțiune aprobată: Trimis la publicare: HB-1516 pe DealAlert/);
    expect(await jobs()).toEqual([{ property_id: P_1516, portal_key: "dealalert", enabled: true, requested_by: ADMIN }]);
  });
});

describe("HP3: retragerea și programarea pe un portal adăugat din SuperAdmin", () => {
  it("„scoate HB-1517 de pe DealAlert”: cardul spune că anunțul dispare de acolo; respins nu face nimic, aprobat trimite retragerea", async () => {
    const first = await propose(ADMIN, "scoate HB-1517 de pe dealalert", "portal_withdraw", { propertyIds: [P_1517], portals: ["dealalert"] });
    const card = crmApprovalView(first.run as never);
    expect(card?.title).toBe("Retragere de pe portaluri");
    expect(card?.changes.at(-1)?.to).toBe("dispare de pe DealAlert");
    await approve(ADMIN, first.run?.id as string, false);
    expect(await jobs()).toEqual([]);

    const second = await propose(ADMIN, "ba da, scoate-l", "portal_withdraw", { propertyIds: [P_1517], portals: ["DealAlert"] }, { conversationId: first.conversationId });
    const decision = await approve(ADMIN, second.run?.id as string);
    expect(decision.ok && decision.run.execution?.message).toMatch(/^Retragere trimisă: HB-1517 pe DealAlert\./);
    expect(await jobs()).toEqual([{ property_id: P_1517, portal_key: "dealalert", enabled: false, requested_by: ADMIN }]);
  });

  it("„programează HB-1516 pe căută.ro mâine la 8”: propusă, aprobată, apoi anulată tot cu aprobare", async () => {
    const response = await propose(AGENT, "programează HB-1516 pe căută.ro mâine la 8", "portal_schedule", { propertyIds: [P_1516], portals: ["căută.ro"], date: tomorrow(), time: "08:00" }, { propertyId: P_1516 });
    expect(response.run).toMatchObject({ status: "suspended", proposalLabel: "Programarea publicării" });
    expect(JSON.stringify(crmApprovalView(response.run as never))).toContain("cauta.ro");
    expect(await schedules()).toEqual([]);
    const decision = await approve(AGENT, response.run?.id as string);
    expect(decision.ok && decision.run.execution?.message).toMatch(/^Publicare programată: HB-1516 pe cauta\.ro/);
    expect(await schedules()).toEqual([{ property_id: P_1516, portal_key: "cauta-ro", status: "scheduled" }]);

    // Lista programărilor arată portalul cu numele lui și îl găsește după cum îl spune omul.
    const listed = data<{ total: number; portal: string; days: { items: Row[] }[] }>(await tool(AGENT, "list_portal_schedules", { portal: "cauta" }, "agent"));
    expect(listed).toMatchObject({ total: 1, portal: "cauta.ro" });
    expect(listed.days[0]?.items[0]).toMatchObject({ reference: "HB-1516", portal: "cauta.ro" });

    const cancel = await propose(AGENT, "anulează programarea", "portal_schedule_cancel", { propertyIds: [P_1516], portals: ["cauta"] }, { propertyId: P_1516, conversationId: response.conversationId });
    await approve(AGENT, cancel.run?.id as string);
    expect(await schedules()).toEqual([{ property_id: P_1516, portal_key: "cauta-ro", status: "cancelled" }]);
  });
});

describe("HP3: numărătoarea și lista portalurilor active", () => {
  it("„câte anunțuri am publicate pe DealAlert?”: totalul exact, cu numele afișat", async () => {
    const counts = data<{ portals: Row[]; list?: { total: number; items: Row[] } }>(await tool(ADMIN, "count_portal_listings", { portal: "deal alert", state: "published" }));
    expect(counts.portals).toHaveLength(1);
    expect(counts.portals[0]).toMatchObject({ portal: "DealAlert", portalId: "dealalert", published: 1 });
    expect(counts.list).toMatchObject({ total: 1 });
    expect(counts.list?.items[0]).toMatchObject({ reference: "HB-1517" });
    // Fără portal numit: toate portalurile agenției, și cele din SuperAdmin.
    const every = data<{ portals: { portal: string }[] }>(await tool(ADMIN, "count_portal_listings", {}));
    expect(every.portals.map((row) => row.portal)).toEqual(expect.arrayContaining(["DealAlert", "cauta.ro"]));
  });

  it("starea unui anunț pe portaluri arată și portalurile din SuperAdmin, cu numele lor", async () => {
    const state = data<{ availablePortals: number; portals: { name: string; state: string }[]; notSelected: string[] }>(await tool(ADMIN, "get_property_portals", { propertyId: P_1517 }));
    expect(state.availablePortals).toBe(4);
    expect(state.portals.find((portal) => portal.name === "DealAlert")).toMatchObject({ state: "Publicat" });
    expect(state.notSelected).toContain("cauta.ro");
  });

  it("„ce portaluri am active?”: lista completă a agenției, cu portalurile adăugate din SuperAdmin", async () => {
    expect(HABI_READ_TOOLS).toContain("list_agency_portals");
    expect(findAiTool("list_agency_portals")).toMatchObject({ kind: "read", capability: "read:portals" });
    expect(buildAiSystemPrompt(aiToolDeclarations())).toContain("list_agency_portals");
    world.script.push(calls("list_agency_portals", {}), says("Ai patru portaluri active: cauta.ro, DealAlert, OLX.ro și Storia.ro."));
    await converse<WebTurn>(AGENT, "ce portaluri am active?");
    expect(seen()[0]?.tools).toContain("list_agency_portals");
    const listed = (JSON.parse(toolResult(seen()[1], "list_agency_portals")) as { data: { total?: number; portals?: { name: string }[] } }).data;
    const names = (listed.portals ?? []).map((portal) => portal.name);
    expect(listed.total).toBe(4);
    expect(names).toEqual(expect.arrayContaining(["DealAlert", "cauta.ro"]));
    expect(names.some((name) => name.startsWith("Storia"))).toBe(true);
    expect(names.some((name) => name.startsWith("OLX"))).toBe(true);
    // propri.ro există, dar agenția nu l-a activat.
    expect(names).not.toContain("propri.ro");
  });
});

describe("HP3: portal neactivat și stare necitită", () => {
  it("portal neactivat la agenție: mesajul de până acum, cu lista portalurilor activate; nicio propunere", async () => {
    world.script.push(calls("portal_publish", { propertyIds: [P_1516], portals: ["propri"] }), says("propri.ro nu este activat pentru agenție."));
    const response = await converse<WebTurn>(ADMIN, "publică HB-1516 pe propri");
    const answer = toolResult(seen()[1], "portal_publish");
    expect(answer).toMatch(/„propri” nu este printre portalurile activate ale agenției\. Portalurile se activează din Setări → Portaluri, de către administrator\./);
    expect(answer).toMatch(/Portalurile activate acum: .*DealAlert/);
    expect(answer).toMatch(/Portalurile activate acum: .*cauta\.ro/);
    expect(answer).not.toMatch(/Portalurile activate acum: .*propri\.ro/);
    expect(response.run).toBeUndefined();
    expect(await runs()).toEqual([]);
    // La fel la citiri.
    expect(await tool(ADMIN, "count_portal_listings", { portal: "propri.ro" })).toMatchObject({ ok: false, code: "invalid_input", error: expect.stringMatching(/nu este printre portalurile activate.*Portalurile activate acum: .*DealAlert/) });
  });

  it("portal activat, dar absent din starea citită: Habi spune că nu a putut citi starea, nu că portalul nu este activat", async () => {
    // O cerere fără pasul comun: lista de portaluri a cererii nu are portalurile din SuperAdmin.
    world.script.push(calls("portal_publish", { propertyIds: [P_1516], portals: ["DealAlert"] }), says("Nu am putut citi starea pe DealAlert."));
    const response = await chatTurnForUser(db(ADMIN), ADMIN, { message: "publică HB-1516 pe DealAlert" });
    const answer = toolResult(seen()[1], "portal_publish");
    expect(answer).toContain(portalStateUnreadable("DealAlert"));
    expect(answer).not.toContain("nu este printre portalurile activate");
    expect(response.run).toBeUndefined();
    expect(await jobs()).toEqual([]);
    const outside = (name: string, args: Row) => executeAiTool(actor(ADMIN), name, args, { db: db(ADMIN) });
    expect(await outside("count_portal_listings", { portal: "dealalert" })).toMatchObject({ ok: false, code: "failed", error: portalStateUnreadable("DealAlert") });
    expect(await outside("list_portal_schedules", { portal: "deal alert" })).toMatchObject({ ok: false, code: "failed", error: portalStateUnreadable("DealAlert") });
    // Lista portalurilor active le spune tot activate.
    expect(data<Row>(await outside("list_agency_portals", {}))).toMatchObject({ total: 4, activatedButUnreadable: ["cauta.ro", "DealAlert"] });
  });
});

describe("HP3: portalurile vechi se comportă ca înainte", () => {
  it("Storia: propusă, aprobată, în coadă; OLX: retragere", async () => {
    const publish = await propose(AGENT, "publică-l pe Storia", "portal_publish", { propertyIds: [P_1516], portals: ["Storia"] }, { propertyId: P_1516 });
    expect(publish.run).toMatchObject({ status: "suspended", proposalLabel: "Publicare pe portaluri" });
    await approve(AGENT, publish.run?.id as string);
    expect(await jobs()).toEqual([{ property_id: P_1516, portal_key: "storia", enabled: true, requested_by: AGENT }]);

    const withdraw = await propose(AGENT, "scoate HB-1517 de pe OLX", "portal_withdraw", { propertyIds: [P_1517], portals: ["OLX"] });
    expect(crmApprovalView(withdraw.run as never)?.title).toBe("Retragere de pe portaluri");
    await approve(AGENT, withdraw.run?.id as string);
    expect((await jobs()).at(-1)).toEqual({ property_id: P_1517, portal_key: "olx_direct", enabled: false, requested_by: AGENT });
  });
});

describe("HP3: o agenție nu vede portalurile activate la altă agenție", () => {
  it("vand.ro este al agenției B: agenția A nu îl are în listă și nu poate publica pe el; agenția B nu vede DealAlert", async () => {
    const mine = data<{ portals: { name: string }[] }>(await tool(ADMIN, "list_agency_portals", {}));
    expect(mine.portals.map((portal) => portal.name)).not.toContain("vand.ro");
    world.script.push(calls("portal_publish", { propertyIds: [P_1516], portals: ["vând.ro"] }), says("vand.ro nu este activat pentru agenție."));
    const response = await converse<WebTurn>(ADMIN, "publică HB-1516 pe vând.ro");
    const answer = toolResult(seen()[1], "portal_publish");
    expect(answer).toContain("nu este printre portalurile activate ale agenției");
    expect(answer).not.toMatch(/Portalurile activate acum: .*vand\.ro/);
    expect(response.run).toBeUndefined();

    const other = data<{ total: number; portals: { name: string }[] }>(await tool(AGENT_B, "list_agency_portals", {}, "agent", ORG_B));
    expect(other.portals.map((portal) => portal.name)).toContain("vand.ro");
    expect(other.portals.map((portal) => portal.name)).not.toContain("DealAlert");
    expect(await tool(AGENT_B, "count_portal_listings", { portal: "DealAlert" }, "agent", ORG_B)).toMatchObject({ ok: false, code: "invalid_input" });
    // Anunțul altei agenții nu poate fi atins.
    expect(await tool(AGENT_B, "get_property_portals", { propertyId: P_1516 }, "agent", ORG_B)).toMatchObject({ ok: false });
    expect(await jobs()).toEqual([]);
  });
});

describe("HP3: numele portalurilor, cum le spune un om", () => {
  const portals = [
    { id: "storia", name: "Storia.ro" }, { id: "olx_direct", name: "OLX.ro (cont prepaid)" }, { id: "dealalert", name: "DealAlert" },
    { id: "cauta-ro", name: "cauta.ro" }, { id: "vand-ro", name: "vand.ro" }, { id: "propri-ro", name: "propri.ro" }, { id: "propertybook-ro", name: "PropertyBook.ro" },
  ];
  it.each([
    ["dealalert", "dealalert"], ["deal alert", "dealalert"], ["DealAlert", "dealalert"], ["Deal Alert", "dealalert"], ["dealalert.ai", "dealalert"],
    ["cauta", "cauta-ro"], ["cauta.ro", "cauta-ro"], ["căută.ro", "cauta-ro"], ["Caută", "cauta-ro"],
    ["vand.ro", "vand-ro"], ["vând.ro", "vand-ro"], ["vand", "vand-ro"],
    ["propri", "propri-ro"], ["propri.ro", "propri-ro"],
    ["Storia", "storia"], ["olx", "olx_direct"], ["storia.ro", "storia"],
  ])("„%s” → %s", (said, portalId) => {
    expect(resolvePortals([said], portals)).toEqual({ ok: true, ids: [portalId] });
  });

  it("un nume necunoscut enumeră portalurile activate; un portal activat cu starea necitită nu este „neactivat”", () => {
    expect(resolvePortals(["Vrexa"], portals.slice(0, 3))).toMatchObject({ ok: false, message: expect.stringContaining("Portalurile activate acum: Storia.ro, OLX.ro (cont prepaid), DealAlert.") });
    expect(resolvePortals(["deal alert"], portals.slice(0, 2), { unreadable: [portals[2] as (typeof portals)[number]] })).toEqual({ ok: false, message: portalStateUnreadable("DealAlert"), unreadable: true });
    expect(resolvePortals(["Vrexa"], [])).toMatchObject({ ok: false, message: expect.not.stringContaining("Portalurile activate acum") });
  });
});
