/**
 * Instrumentele de citire ale lui Habi (HA2).
 *
 * Fiecare citește cu CLIENTUL UTILIZATORULUI (regulile de acces ale bazei de date), deci vede exact ce îi arată ecranul
 * corespunzător: un agent, anunțurile, lead-urile și activitățile lui; administratorul, pe ale agenției. Agenția se
 * filtrează și explicit. Niciun instrument de aici nu scrie.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { AiActor, AiSource } from "../gateway/types";
import type { AiToolExecution } from "./executors.server";
import { activityKindLabels, propertyStatusLabels, propertyTypeLabels } from "@/lib/labels";
import { publicOfferLink } from "@/lib/marketing/offer-link";
import { foldText, helpIndexFor, helpSources, searchHelp } from "../assistant/help";

type Db = SupabaseClient<Database>;
type Row = Record<string, unknown>;

export const HABI_NO_ACCESS = "Această informație se citește cu drepturile tale și nu este disponibilă aici.";

const propertyLink = (id: unknown) => `/app/properties/${String(id)}`;
const leadLink = (id: unknown) => `/app/leads?lead=${String(id)}`;
const str = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const num = (value: unknown): number | null => (value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value));
const failed = (error: string): AiToolExecution => ({ ok: false, error, code: "failed" });
const missing = (error: string): AiToolExecution => ({ ok: false, error, code: "not_found" });

function limitOf(args: Row, fallback: number, max = 20): number {
  const raw = args["limit"];
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(Math.max(1, Math.trunc(raw)), max) : fallback;
}

async function agentNames(db: Db, ids: unknown[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string" && id !== ""))];
  if (wanted.length === 0) return new Map();
  const { data } = await db.from("profiles").select("id,full_name").in("id", wanted);
  return new Map((data ?? []).flatMap((row) => (row.full_name ? [[row.id, row.full_name] as const] : [])));
}

function propertySource(row: Row): AiSource {
  return { type: "property", id: String(row["id"]), label: String(row["reference"] ?? row["title"] ?? "Proprietate") };
}

function propertySummary(row: Row, agents: Map<string, string>) {
  return {
    id: row["id"],
    reference: row["reference"],
    title: row["title"],
    type: propertyTypeLabels[String(row["property_type"])] ?? row["property_type"],
    transaction: row["transaction_kind"] === "rent" ? "închiriere" : "vânzare",
    status: propertyStatusLabels[String(row["status"])] ?? row["status"],
    price: num(row["price"]),
    currency: row["currency"],
    rooms: row["rooms"],
    surface: num(row["surface"]),
    floor: str(row["floor_label"]) ?? row["floor"],
    city: row["city"],
    district: row["district"],
    development: row["development_name"] ?? null,
    developmentId: row["development_id"] ?? null,
    agent: typeof row["assigned_to"] === "string" ? (agents.get(row["assigned_to"]) ?? null) : null,
    link: propertyLink(row["id"]),
    publicLink: publicOfferLink({
      public_slug: str(row["public_slug"]),
      publish_status: str(row["publish_status"]),
      status: str(row["status"]),
      deleted_at: null,
      archived_at: str(row["archived_at"]),
    }),
  };
}

async function findProperties(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const filters: Row = { limit: limitOf(args, 10) };
  for (const key of ["query", "zone", "reference", "development", "developmentId", "transaction", "status", "roomsMin", "roomsMax", "minPrice", "maxPrice", "surfaceMin", "surfaceMax", "mine", "includeDevelopmentUnits"]) {
    if (args[key] !== undefined && args[key] !== null && args[key] !== "") filters[key] = args[key];
  }
  if (typeof args["propertyType"] === "string" && args["propertyType"] !== "") filters["propertyTypes"] = [args["propertyType"]];
  const { data, error } = await db.rpc("ai_find_properties", { _org: actor.organizationId, _f: filters as never });
  if (error || data === null || typeof data !== "object") {
    console.error("[habi] find_properties failed", error?.message);
    return failed("Căutarea anunțurilor nu a reușit.");
  }
  const result = data as { total?: number; inDevelopments?: number; items?: Row[] };
  const rows = Array.isArray(result.items) ? result.items : [];
  const agents = await agentNames(db, rows.map((row) => row["assigned_to"]));
  const total = Number(result.total ?? rows.length);
  const hidden = Number(result.inDevelopments ?? 0);
  return {
    ok: true,
    capability,
    data: {
      total,
      shown: rows.length,
      inDevelopments: hidden,
      ...(hidden > 0 ? { note: "Unitățile din ansambluri nu sunt în listă. Pentru ele: includeDevelopmentUnits sau un ansamblu anume." } : {}),
      items: rows.map((row) => propertySummary(row, agents)),
    },
    summary: `${total} anunțuri găsite${rows.length < total ? `, ${rows.length} arătate` : ""}${hidden > 0 ? `, plus ${hidden} în ansambluri` : ""}`,
    sources: rows.map(propertySource),
  };
}

const DETAIL_COLUMNS =
  "id,reference,external_reference,title,description,property_type,transaction_kind,status,price,currency,for_sale,for_rent,sale_price,sale_currency,rent_price,rent_currency,rooms,bedrooms,bathrooms,usable_surface,surface,built_surface,land_surface,floor,floor_label,building_floors,build_year,furnishing,heating,comfort,features,address,city,county,district,assigned_to,development_id,is_exclusive,publish_status,public_slug,archived_at,created_at,updated_at";

async function propertyDetails(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const propertyId = str(args["propertyId"]);
  const reference = str(args["reference"]);
  if (!propertyId && !reference) return { ok: false, error: "Precizează anunțul: ID sau referință.", code: "invalid_input" };
  let query = db.from("properties").select(DETAIL_COLUMNS).eq("organization_id", actor.organizationId).is("deleted_at", null);
  query = propertyId ? query.eq("id", propertyId) : query.ilike("reference", (reference ?? "").replace(/[%_\\]/g, " ").trim());
  const { data, error } = await query.limit(1);
  if (error) {
    console.error("[habi] get_property_details failed", error.message);
    return failed("Anunțul nu a putut fi citit.");
  }
  const row = ((data ?? []) as unknown as Row[])[0];
  if (!row) return missing("Anunțul nu există sau nu ai acces la el.");
  const [agents, development] = await Promise.all([
    agentNames(db, [row["assigned_to"]]),
    typeof row["development_id"] === "string"
      ? db.from("developments").select("id,name").eq("id", row["development_id"]).maybeSingle().then((r) => r.data)
      : null,
  ]);
  const summary = propertySummary({ ...row, surface: row["usable_surface"] ?? row["surface"], development_name: development?.name ?? null }, agents);
  return {
    ok: true,
    capability,
    data: {
      ...summary,
      externalReference: row["external_reference"],
      description: row["description"],
      forSale: row["for_sale"],
      salePrice: num(row["sale_price"]),
      saleCurrency: row["sale_currency"],
      forRent: row["for_rent"],
      rentPrice: num(row["rent_price"]),
      rentCurrency: row["rent_currency"],
      bedrooms: row["bedrooms"],
      bathrooms: row["bathrooms"],
      builtSurface: num(row["built_surface"]),
      landSurface: num(row["land_surface"]),
      buildingFloors: row["building_floors"],
      buildYear: row["build_year"],
      furnishing: row["furnishing"],
      heating: row["heating"],
      comfort: row["comfort"],
      features: row["features"],
      address: row["address"],
      county: row["county"],
      exclusive: row["is_exclusive"],
      published: row["publish_status"],
      createdAt: row["created_at"],
      updatedAt: row["updated_at"],
    },
    summary: `Anunțul ${String(row["reference"] ?? row["title"] ?? "")}`.trim(),
    sources: [propertySource(row)],
  };
}

async function propertyPortals(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const propertyId = String(args["propertyId"]);
  const portals = await import("@/lib/portals.functions");
  let scope: { organizationId: string; superadmin: boolean; agentOnly: boolean };
  try {
    scope = await portals.resolvePublishingOrg({ supabase: db, userId: actor.userId } as never, actor.organizationId);
    if (scope.organizationId !== actor.organizationId) return missing("Anunțul nu există sau nu ai acces la el.");
    await portals.assertPortalPropertyAccess({ organizationId: scope.organizationId, propertyId, agentOnly: scope.agentOnly, userId: actor.userId });
  } catch {
    return { ok: false, error: "Nu ai acces la publicarea acestui anunț.", code: "denied" };
  }
  const [{ mobilePortalRows, mobilePortalRules }, { loadMobilePortalContext }] = await Promise.all([import("@/lib/mobile-portals"), import("@/lib/mobile-portals.server")]);
  const [matrix, context] = await Promise.all([
    portals.loadPropertiesPortalMatrix({ organizationId: scope.organizationId, superadmin: scope.superadmin, supabase: db, propertyIds: [propertyId] }),
    loadMobilePortalContext({ organizationId: scope.organizationId, propertyId, userId: actor.userId }),
  ]);
  const blocked = matrix.contactBlocks?.[propertyId] ?? null;
  const rows = mobilePortalRows(matrix.properties[propertyId] ?? [], mobilePortalRules({ ...context, contactBlock: blocked, canManage: matrix.canManage }), "");
  const selected = rows.filter((row) => row.selected);
  return {
    ok: true,
    capability,
    data: {
      link: `${propertyLink(propertyId)}`,
      selectedPortals: selected.length,
      availablePortals: rows.length,
      blocked,
      portals: rows
        .filter((row) => row.selected || row.error)
        .map((row) => ({ name: row.name, selected: row.selected, state: row.stateLabel, error: row.error, warning: row.warning, publicUrl: row.publicUrl, missing: row.missing, scheduled: row.scheduled })),
      notSelected: rows.filter((row) => !row.selected && !row.error).map((row) => row.name),
    },
    summary: `Bifat pe ${selected.length} din ${rows.length} portaluri`,
    sources: [],
  };
}

const ACTIVITY_COLUMNS = "id,kind,title,status,done,starts_at,lead_id,contact_id,property_id,assigned_to";

function dayBoundary(value: unknown, boundary: "start" | "end", toIso: (date: string, boundary: "start" | "end") => string): string | null {
  const text = str(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return toIso(text, boundary);
  const at = Date.parse(text);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

async function listActivities(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const { romaniaDateBoundary } = await import("@/lib/property-list-filters");
  const entity = ["leadId", "contactId", "propertyId"].some((key) => typeof args[key] === "string");
  let from = dayBoundary(args["from"], "start", romaniaDateBoundary);
  const to = dayBoundary(args["to"], "end", romaniaDateBoundary);
  // Fără interval și fără lead, client sau anunț: de azi înainte, ca agenda.
  if (!from && !to && !entity) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    from = romaniaDateBoundary(today, "start");
  }
  let query = db.from("activities").select(ACTIVITY_COLUMNS, { count: "exact" }).eq("organization_id", actor.organizationId);
  if (from) query = query.gte("starts_at", from);
  if (to) query = query.lte("starts_at", to);
  if (typeof args["kind"] === "string") query = query.eq("kind", args["kind"] as never);
  if (typeof args["status"] === "string") query = query.eq("status", args["status"] as never);
  if (typeof args["leadId"] === "string") query = query.eq("lead_id", args["leadId"]);
  if (typeof args["contactId"] === "string") query = query.eq("contact_id", args["contactId"]);
  if (typeof args["propertyId"] === "string") query = query.eq("property_id", args["propertyId"]);
  if (args["mine"] !== false && !entity) query = query.eq("assigned_to", actor.userId);
  const ascending = Boolean(from) && !entity;
  const { data, error, count } = await query.order("starts_at", { ascending }).order("id", { ascending }).limit(limitOf(args, 15, 30));
  if (error) {
    console.error("[habi] list_activities failed", error.message);
    return failed("Activitățile nu au putut fi citite.");
  }
  const rows = (data ?? []) as unknown as Row[];
  const ids = (key: string) => [...new Set(rows.map((row) => row[key]).filter((id): id is string => typeof id === "string"))];
  const leadIds = ids("lead_id");
  const propertyIds = ids("property_id");
  const [leads, properties] = await Promise.all([
    leadIds.length ? db.from("leads").select("id,name").in("id", leadIds).is("deleted_at", null).then((r) => r.data ?? []) : [],
    propertyIds.length ? db.from("properties").select("id,reference,title").in("id", propertyIds).is("deleted_at", null).then((r) => r.data ?? []) : [],
  ]);
  const agents = await agentNames(db, rows.map((row) => row["assigned_to"]));
  const leadById = new Map(leads.map((lead) => [lead.id, lead]));
  const propertyById = new Map(properties.map((property) => [property.id, property]));
  const total = count ?? rows.length;
  return {
    ok: true,
    capability,
    data: {
      total,
      shown: rows.length,
      items: rows.map((row) => {
        const lead = typeof row["lead_id"] === "string" ? leadById.get(row["lead_id"]) : undefined;
        const property = typeof row["property_id"] === "string" ? propertyById.get(row["property_id"]) : undefined;
        return {
          id: row["id"],
          kind: activityKindLabels[String(row["kind"])] ?? row["kind"],
          title: row["title"],
          at: row["starts_at"],
          status: row["done"] === true || row["status"] === "done" ? "făcută" : row["status"] === "cancelled" ? "anulată" : "planificată",
          agent: typeof row["assigned_to"] === "string" ? (agents.get(row["assigned_to"]) ?? null) : null,
          lead: lead ? { id: lead.id, name: lead.name, link: leadLink(lead.id) } : null,
          property: property ? { id: property.id, reference: property.reference ?? property.title, link: propertyLink(property.id) } : null,
          contactId: row["contact_id"],
        };
      }),
    },
    summary: `${total} activități${rows.length < total ? `, ${rows.length} arătate` : ""}`,
    sources: [
      ...leads.map((lead) => ({ type: "lead" as const, id: lead.id, label: lead.name })),
      ...properties.map((property) => ({ type: "property" as const, id: property.id, label: property.reference ?? property.title ?? "Proprietate" })),
    ],
  };
}

const DEVELOPMENT_STATUS: Record<string, string> = { active: "Activ", draft: "Ciornă", archived: "Arhivat" };

async function findDevelopments(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  let query = db
    .from("developments")
    .select("id,name,developer_name,city,district,status,construction_stage,delivery_date,assigned_to")
    .eq("organization_id", actor.organizationId)
    .is("deleted_at", null);
  if (typeof args["developmentId"] === "string") query = query.eq("id", args["developmentId"]);
  const { data, error } = await query.order("name").order("id").limit(1000);
  if (error) {
    console.error("[habi] find_developments failed", error.message);
    return failed("Ansamblurile nu au putut fi citite.");
  }
  const words = foldText(str(args["query"]) ?? "").split(" ").filter(Boolean);
  const all = (data ?? []) as unknown as Row[];
  const matched = all.filter((row) => {
    const hay = foldText([row["name"], row["developer_name"], row["city"], row["district"]].filter(Boolean).join(" "));
    return words.every((word) => hay.includes(word));
  });
  const rows = matched.slice(0, limitOf(args, 10));
  const ids = rows.map((row) => String(row["id"]));
  const [summaries, agents] = await Promise.all([
    ids.length
      ? db.rpc("development_summaries", { _ids: ids }).then((r) => (r.error ? {} : ((r.data ?? {}) as Record<string, { active?: number; total?: number }>)))
      : ({} as Record<string, { active?: number; total?: number }>),
    agentNames(db, rows.map((row) => row["assigned_to"])),
  ]);
  return {
    ok: true,
    capability,
    data: {
      total: matched.length,
      shown: rows.length,
      items: rows.map((row) => {
        const counts = summaries[String(row["id"])];
        return {
          id: row["id"],
          name: row["name"],
          developer: row["developer_name"],
          place: [row["district"], row["city"]].filter(Boolean).join(", ") || null,
          status: DEVELOPMENT_STATUS[String(row["status"])] ?? row["status"],
          stage: row["construction_stage"],
          delivery: row["delivery_date"],
          activeUnits: counts?.active ?? null,
          totalUnits: counts?.total ?? null,
          agent: typeof row["assigned_to"] === "string" ? (agents.get(row["assigned_to"]) ?? null) : null,
          link: `/app/developments/${String(row["id"])}`,
        };
      }),
    },
    summary: `${matched.length} ansambluri${rows.length < matched.length ? `, ${rows.length} arătate` : ""}`,
    sources: [],
  };
}

async function findContracts(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const [{ listContractsCore }, { CONTRACT_KINDS, CONTRACT_STATUSES, contractKindLabels, contractStatusLabels }] = await Promise.all([
    import("@/lib/contracts/core.server"),
    import("@/lib/contracts/templates"),
  ]);
  const status = str(args["status"]);
  const kind = str(args["kind"]);
  const search = str(args["query"]);
  let rows;
  try {
    rows = await listContractsCore({ supabase: db, userId: actor.userId } as never, {
      ...(search ? { search } : {}),
      ...(status && (CONTRACT_STATUSES as readonly string[]).includes(status) ? { status } : {}),
      ...(kind && (CONTRACT_KINDS as readonly string[]).includes(kind) ? { kind } : {}),
    });
  } catch (problem) {
    console.error("[habi] find_contracts failed", problem instanceof Error ? problem.message : "");
    return failed("Contractele nu au putut fi citite.");
  }
  const shown = rows.slice(0, limitOf(args, 10));
  return {
    ok: true,
    capability,
    data: {
      total: rows.length,
      shown: shown.length,
      // Fără numele și datele părților: doar starea documentului.
      items: shown.map((row) => ({
        id: row.id,
        number: row.number,
        kind: contractKindLabels[row.kind] ?? row.kind,
        status: contractStatusLabels[row.status] ?? row.status,
        property: row.propertyTitle,
        propertyLink: row.propertyId ? propertyLink(row.propertyId) : null,
        createdAt: row.createdAt,
        signedAt: row.signedAt,
        signatures: `${row.partiesSigned} din ${row.partiesTotal}`,
        deletionRequested: row.deletionRequested,
        link: `/app/contracts/${row.id}`,
      })),
    },
    summary: `${rows.length} contracte${shown.length < rows.length ? `, ${shown.length} arătate` : ""}`,
    sources: [],
  };
}

async function report(db: Db, _actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const [{ readReportData }, { reportSummary }, { romaniaClock }, { toMobileReports, dayOf }] = await Promise.all([
    import("@/lib/results-read"),
    import("@/lib/reports-summary"),
    import("@/lib/report-clock"),
    import("@/lib/mobile-results"),
  ]);
  const period = (str(args["period"]) ?? "6months") as import("@/lib/reports-summary").PeriodOption;
  const ask = { period, from: str(args["from"]) ?? "", to: str(args["to"]) ?? "", agentId: str(args["agentId"]) ?? "all", source: "all", txKind: "all" };
  let view;
  try {
    // Ca pagina Rapoarte: toate rândurile sau eroare, niciodată cifre parțiale.
    const data = await readReportData(db);
    view = toMobileReports(reportSummary(data, ask, new Date(), romaniaClock), ask, data.profiles, (date) => dayOf(romaniaClock.parts(date)));
  } catch (problem) {
    console.error("[habi] get_report failed", problem instanceof Error ? problem.message : "");
    return failed("Raportul nu a putut fi citit complet, așa că nu dau cifre parțiale.");
  }
  return {
    ok: true,
    capability,
    data: {
      range: view.range,
      link: "/app/reports",
      kpis: view.kpis.map((kpi) => ({ label: kpi.label, value: kpi.value, detail: kpi.hint })),
      charts: view.charts.map((chart) => ({ title: chart.title, rows: chart.rows.map((row) => ({ label: row.label, value: row.value })) })),
      agents: { columns: view.agents.columns, rows: view.agents.rows.map((row) => ({ name: row.name, values: row.values })) },
    },
    summary: `Raport ${view.range}`,
    sources: [],
  };
}

async function agencyInsight(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const { data: allowed, error } = await db.rpc("has_role", { _user_id: actor.userId, _role: "agency_admin" });
  if (error || allowed !== true) return { ok: false, error: "Aceste întrebări sunt disponibile doar administratorului agenției.", code: "denied" };
  const { readAgencyInsight } = await import("@/lib/ai/agents/manager/agency-insights.server");
  try {
    const result = await readAgencyInsight(db, actor.organizationId, args["query"] as never);
    return {
      ok: true,
      capability,
      data: { title: result.title, period: result.period, total: result.items.length, items: result.items.slice(0, 40).map((item) => ({ label: item.label, link: item.href })) },
      summary: `${result.title}: ${result.items.length}`,
      sources: [],
    };
  } catch {
    return failed("Datele agenției nu au putut fi încărcate.");
  }
}

async function todayActions(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const [{ loadDailyBrief }, { ACTION_GROUP_LABELS }] = await Promise.all([import("@/lib/daily-brief/data.server"), import("@/lib/daily-brief/actions")]);
  try {
    const brief = await loadDailyBrief(db, actor.organizationId, actor.userId);
    const shown = brief.actions.slice(0, limitOf(args, 15));
    return {
      ok: true,
      capability,
      data: {
        total: brief.actions.length,
        shown: shown.length,
        items: shown.map((action) => ({
          group: ACTION_GROUP_LABELS[action.kind] ?? action.kind,
          title: action.title,
          reason: action.reason,
          link: `${action.to}${action.search && Object.keys(action.search).length > 0 ? `?${new URLSearchParams(action.search).toString()}` : ""}`,
        })),
      },
      summary: `${brief.actions.length} lucruri de făcut azi`,
      sources: [],
    };
  } catch {
    return failed("Lista de azi nu a putut fi încărcată.");
  }
}

async function help(_db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const { loadAiFeatures } = await import("@/lib/ai/features/features.server");
  const guides = helpIndexFor(actor.role, await loadAiFeatures(actor.organizationId));
  const found = searchHelp(guides, String(args["topic"] ?? ""));
  return {
    ok: true,
    capability,
    data:
      found.length === 0
        ? { found: false, note: "Ghidurile nu pomenesc asta. Spune că nu ai documentație despre ea. Nu inventa pași și nu afirma că funcția nu există în Habitoo." }
        : { found: true, guides: found.map((guide) => ({ title: guide.title, section: guide.group, page: guide.path, steps: guide.steps.map((step) => ({ title: step.title, text: step.text })) })) },
    summary: found.length === 0 ? "Nicio documentație găsită" : `Ghiduri: ${found.map((guide) => guide.title).join(", ")}`,
    // Ghidurile folosite ajung în conversație, unde butonul „Arată-mi” îl pornește pe cel al paginii.
    sources: helpSources(found),
  };
}

/** Execută un instrument de citire al lui Habi, cu clientul utilizatorului. Fără client nu citește nimic. */
export async function runHabiTool(actor: AiActor, name: string, args: Row, capability: string, db: unknown): Promise<AiToolExecution> {
  if (!db) return { ok: false, error: HABI_NO_ACCESS, code: "denied" };
  const client = db as Db;
  switch (name) {
    case "find_properties":
      return findProperties(client, actor, args, capability);
    case "get_property_details":
      return propertyDetails(client, actor, args, capability);
    case "get_property_portals":
      return propertyPortals(client, actor, args, capability);
    case "list_portal_schedules": {
      const { listPortalSchedules } = await import("../agents/portal/reads.server");
      return listPortalSchedules(client, actor, args, capability);
    }
    case "count_portal_listings": {
      const { countPortalListings } = await import("../agents/portal/reads.server");
      return countPortalListings(client, actor, args, capability);
    }
    case "list_agency_portals": {
      const { listAgencyPortals } = await import("../agents/portal/reads.server");
      return listAgencyPortals(actor, capability);
    }
    case "list_activities":
      return listActivities(client, actor, args, capability);
    case "find_developments":
      return findDevelopments(client, actor, args, capability);
    case "find_contracts":
      return findContracts(client, actor, args, capability);
    case "get_report":
      return report(client, actor, args, capability);
    case "get_agency_insight":
      return agencyInsight(client, actor, args, capability);
    case "get_today_actions":
      return todayActions(client, actor, args, capability);
    case "get_help":
      return help(client, actor, args, capability);
    default:
      return { ok: false, error: "Instrumentul cerut nu există.", code: "denied" };
  }
}
