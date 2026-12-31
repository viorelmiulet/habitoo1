/**
 * HP2 — citirile lui Habi despre portaluri, pe server: publicările programate și numărătoarea anunțurilor pe un
 * portal. Amândouă citesc cu CLIENTUL UTILIZATORULUI: un anunț pe care ecranele nu i-l arată nu este numărat și nu
 * este numit. Totalurile se socotesc peste toate rândurile, nu peste cele arătate. Nimic de aici nu scrie și niciun
 * portal nu este chemat. O citire eșuată întoarce eroare, niciodată zero.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { AiActor } from "../../gateway/types";
import type { AiToolExecution } from "../../tools/executors.server";
import { resolvePortals } from "./actions";
import type { AgencyPortals } from "./agency-portals.server";
import {
  AGENCY_PORTALS_UNREADABLE,
  PORTAL_COUNTS_UNREADABLE,
  SCHEDULES_UNREADABLE,
  SCHEDULE_STATUSES,
  SCHEDULE_STATUS_LABELS,
  countPortalStates,
  matchesCountState,
  scheduleWindows,
  type PortalCountState,
  type ScheduleStatus,
  type ScheduleWindow,
} from "./reads";
import { romaniaNow } from "../../prompts/system";
import { formatScheduleLabel } from "@/lib/portals/publish-schedule";
import type { PortalSelectionState } from "@/lib/portals/portal-state";

type Db = SupabaseClient<Database>;
type Row = Record<string, unknown>;

const PAGE = 1000;
const NO_PORTALS = "Agenția nu are niciun portal activat. Portalurile se activează din Setări → Portaluri, de către administrator.";

class Unreadable extends Error {}

/** Toate rândurile unei citiri, în pagini; o pagină eșuată oprește tot, ca totalul să nu fie parțial. */
async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Unreadable();
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);
const limitOf = (args: Row, fallback: number, max: number): number => {
  const raw = args["limit"];
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(Math.max(1, Math.trunc(raw)), max) : fallback;
};
const propertyLink = (id: string) => `/app/properties/${id}`;

/** Portalurile agenției (HP3), cu cele adăugate din SuperAdmin. O citire eșuată este eroare, nu „niciun portal”. */
async function agencyPortals(organizationId: string): Promise<AgencyPortals> {
  const { loadAgencyPortals } = await import("./agency-portals.server");
  return loadAgencyPortals(organizationId).catch(() => { throw new Unreadable(); });
}

type PropertyRow = { id: string; reference: string | null; title: string | null; assigned_to: string | null };

/** Anunțurile cerute, citite cu clientul utilizatorului: cele pe care nu le vede lipsesc din răspuns. */
async function visibleProperties(db: Db, organizationId: string, ids: readonly string[]): Promise<Map<string, PropertyRow>> {
  const found = new Map<string, PropertyRow>();
  const unique = [...new Set(ids)];
  for (let at = 0; at < unique.length; at += 200) {
    const { data, error } = await db.from("properties").select("id,reference,title,assigned_to").eq("organization_id", organizationId).is("deleted_at", null).in("id", unique.slice(at, at + 200));
    if (error) throw new Unreadable();
    for (const row of (data ?? []) as PropertyRow[]) found.set(row.id, row);
  }
  return found;
}

async function agentNames(db: Db, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === "string" && id !== ""))];
  if (wanted.length === 0) return new Map();
  const { data } = await db.from("profiles").select("id,full_name").in("id", wanted);
  return new Map(((data ?? []) as { id: string; full_name: string | null }[]).flatMap((row) => (row.full_name ? [[row.id, row.full_name] as const] : [])));
}

type ScheduleRow = { id: string; property_id: string; portal_key: string; scheduled_at: string; status: string; reason: string | null; requested_by: string | null };

/**
 * `list_portal_schedules`: publicările programate, cu totalul exact pe fiecare zi cerută și primele rânduri.
 * „Azi” și „mâine” se socotesc aici, pe data României.
 */
export async function listPortalSchedules(db: Db, actor: AiActor, args: Row, capability: string, now: number = Date.now()): Promise<AiToolExecution> {
  const asked = scheduleWindows({ day: args["day"], from: args["from"], to: args["to"], part: args["part"] }, now);
  if (!asked.ok) return { ok: false, error: asked.message, code: "invalid_input" };
  const status = str(args["status"]) ?? "scheduled";
  const statuses: ScheduleStatus[] = status === "all" ? [...SCHEDULE_STATUSES] : (SCHEDULE_STATUSES as readonly string[]).includes(status) ? [status as ScheduleStatus] : ["scheduled"];
  const agentId = args["mine"] === true ? actor.userId : str(args["agentId"]);
  const propertyId = str(args["propertyId"]);
  const limit = limitOf(args, 20, 30);

  try {
    const agency = await agencyPortals(actor.organizationId);
    const portals = [...agency.active, ...agency.soon];
    const names = new Map(portals.map((portal) => [portal.id, portal.name]));
    let portalIds: string[] | null = null;
    const wanted = str(args["portal"]);
    if (wanted) {
      if (portals.length === 0 && agency.unreadable.length === 0) return { ok: false, error: NO_PORTALS, code: "invalid_input" };
      const resolved = resolvePortals([wanted], portals, { unreadable: agency.unreadable });
      if (!resolved.ok) return { ok: false, error: resolved.message, code: resolved.unreadable ? "failed" : "invalid_input" };
      portalIds = resolved.ids;
    }

    const read = (window: ScheduleWindow) =>
      readAll<ScheduleRow>((from, to) => {
        let query = db.from("portal_publish_schedules").select("id,property_id,portal_key,scheduled_at,status,reason,requested_by").eq("organization_id", actor.organizationId).in("status", statuses);
        if (portalIds) query = query.in("portal_key", portalIds);
        if (propertyId) query = query.eq("property_id", propertyId);
        if (window.fromIso) query = query.gte("scheduled_at", window.fromIso);
        if (window.toIso) query = query.lt("scheduled_at", window.toIso);
        return query.order("scheduled_at").order("id").range(from, to);
      });
    const perWindow = await Promise.all(asked.windows.map(read));
    const properties = await visibleProperties(db, actor.organizationId, perWindow.flat().map((row) => row.property_id));
    const keep = (row: ScheduleRow) => {
      const property = properties.get(row.property_id);
      if (!property) return false;
      return !agentId || property.assigned_to === agentId || row.requested_by === agentId;
    };
    const kept = perWindow.map((rows) => rows.filter(keep));
    // Fără interval și fără „programate”: cele mai noi întâi.
    const newestFirst = asked.windows[0]?.fromIso === null && !statuses.includes("scheduled");
    const shownRows = kept.map((rows) => (newestFirst ? [...rows].reverse() : rows).slice(0, limit));
    const agents = await agentNames(db, shownRows.flat().flatMap((row) => [properties.get(row.property_id)?.assigned_to ?? null, row.requested_by]));

    const days = asked.windows.map((window, index) => ({
      day: window.label,
      date: window.date,
      total: (kept[index] as ScheduleRow[]).length,
      shown: (shownRows[index] as ScheduleRow[]).length,
      items: (shownRows[index] as ScheduleRow[]).map((row) => {
        const property = properties.get(row.property_id) as PropertyRow;
        return {
          reference: property.reference ?? "Anunț",
          title: property.title,
          link: propertyLink(property.id),
          propertyId: property.id,
          portal: names.get(row.portal_key) ?? row.portal_key,
          portalId: row.portal_key,
          at: `${formatScheduleLabel(row.scheduled_at)}, ora României`,
          status: SCHEDULE_STATUS_LABELS[row.status as ScheduleStatus] ?? row.status,
          reason: row.status === "failed" || row.status === "cancelled" ? row.reason : null,
          agent: agents.get(property.assigned_to ?? "") ?? null,
          scheduledBy: agents.get(row.requested_by ?? "") ?? null,
        };
      }),
    }));
    const total = days.reduce((sum, day) => sum + day.total, 0);
    return {
      ok: true,
      capability,
      data: {
        now: romaniaNow(new Date(now)),
        portal: portalIds ? portalIds.map((id) => names.get(id) ?? id).join(", ") : "toate portalurile",
        status: status === "all" ? "toate stările" : statuses.map((item) => SCHEDULE_STATUS_LABELS[item]).join(", "),
        total,
        days,
        ...(asked.note ? { note: asked.note } : {}),
        actions: "Anularea unei programări se propune cu portal_schedule_cancel, iar mutarea ei la altă oră cu portal_schedule, cu propertyId și portalul din rând. Amândouă cer aprobarea utilizatorului.",
      },
      summary: days.map((day) => `${day.day}: ${day.total}`).join("; "),
      sources: [...new Map(shownRows.flat().map((row) => [row.property_id, properties.get(row.property_id) as PropertyRow])).values()]
        .slice(0, 20)
        .map((property) => ({ type: "property" as const, id: property.id, label: property.reference ?? property.title ?? "Anunț" })),
    };
  } catch (problem) {
    if (!(problem instanceof Unreadable)) console.error("[habi-portal] schedules read failed", problem instanceof Error ? problem.message.slice(0, 200) : "");
    return { ok: false, error: SCHEDULES_UNREADABLE, code: "failed" };
  }
}

const COUNT_STATE_LABELS: Record<PortalCountState, string> = { published: "Publicate", unpublished: "Nepublicate", in_progress: "În curs", error: "Cu eroare" };

/**
 * `count_portal_listings`: câte anunțuri sunt publicate, nepublicate, în curs și cu eroare pe un portal, dintr-o
 * singură cerere. Anunțurile sunt cele din lista Proprietăți cu filtrele ei implicite, citite cu clientul
 * utilizatorului; starea pe portal este cea a ecranelor (`computeOrgPortalStates`).
 */
export async function countPortalListings(db: Db, actor: AiActor, args: Row, capability: string): Promise<AiToolExecution> {
  const state = (["published", "unpublished", "in_progress", "error"] as const).find((item) => item === args["state"]) ?? null;
  const agentId = args["mine"] === true ? actor.userId : str(args["agentId"]);
  const withUnits = args["includeDevelopmentUnits"] === true;
  const limit = limitOf(args, 10, 20);

  try {
    const agency = await agencyPortals(actor.organizationId);
    const portals = [...agency.active, ...agency.soon];
    // Un portal activat a cărui stare nu poate fi citită nu se numără ca zero și nu lipsește pe tăcute din total.
    if (portals.length === 0 && agency.unreadable.length > 0) return { ok: false, error: PORTAL_COUNTS_UNREADABLE, code: "failed" };
    if (portals.length === 0) return { ok: false, error: NO_PORTALS, code: "invalid_input" };
    const wanted = str(args["portal"]);
    let chosen = portals;
    if (wanted) {
      const resolved = resolvePortals([wanted], portals, { unreadable: agency.unreadable });
      if (!resolved.ok) return { ok: false, error: resolved.message, code: resolved.unreadable ? "failed" : "invalid_input" };
      chosen = portals.filter((portal) => resolved.ids.includes(portal.id));
    }
    const portalIds = chosen.map((portal) => portal.id);

    const [{ applyPropertyFilterClauses }, { emptyPropertyListFilters }, portalFunctions, { portalStateLabel }] = await Promise.all([
      import("@/lib/property-filter-query"),
      import("@/lib/property-list-filters"),
      import("@/lib/portals.functions"),
      import("@/lib/property-list-row"),
    ]);
    const filters = { ...emptyPropertyListFilters, showDevelopments: withUnits };
    const [properties, states, scheduled] = await Promise.all([
      readAll<PropertyRow>((from, to) => {
        const base = db.from("properties").select("id,reference,title,assigned_to").eq("organization_id", actor.organizationId).is("deleted_at", null);
        const filtered = applyPropertyFilterClauses(base as never, filters, { agentClause: agentId ? { kind: "agent", id: agentId } : { kind: "none" }, userId: actor.userId }) as typeof base;
        return filtered.order("id").range(from, to);
      }),
      portalFunctions.computeOrgPortalStates(actor.organizationId, { portalIds: new Set(portalIds) }).catch(() => { throw new Unreadable(); }),
      readAll<{ property_id: string; portal_key: string }>((from, to) =>
        db.from("portal_publish_schedules").select("id,property_id,portal_key").eq("organization_id", actor.organizationId).eq("status", "scheduled").in("portal_key", portalIds).order("id").range(from, to)),
    ]);
    const scheduledPairs = new Set(scheduled.map((row) => `${row.property_id}:${row.portal_key}`));
    const stateOf = (propertyId: string, portalId: string): PortalSelectionState | undefined => states.get(propertyId)?.find((cell) => cell.portalId === portalId)?.state;

    const single = chosen.length === 1 ? (chosen[0] as { id: string; name: string }) : null;
    const matching = single && state ? properties.filter((property) => matchesCountState(stateOf(property.id, single.id), state)).sort((a, b) => (a.reference ?? "").localeCompare(b.reference ?? "", "ro", { numeric: true })) : [];
    const shown = matching.slice(0, limit);
    const agents = await agentNames(db, shown.map((property) => property.assigned_to));

    const rows = chosen.map((portal) => {
      const counts = countPortalStates(properties.map((property) => stateOf(property.id, portal.id)));
      return {
        portal: portal.name,
        portalId: portal.id,
        published: counts.published,
        unpublished: counts.unpublished,
        ofWhichInProgress: counts.inProgress,
        ofWhichScheduled: properties.filter((property) => scheduledPairs.has(`${property.id}:${portal.id}`) && !matchesCountState(stateOf(property.id, portal.id), "published")).length,
        withError: counts.error,
        totalListings: counts.total,
        links: {
          published: `/app/properties?portal=${portal.id}:published`,
          unpublished: `/app/properties?portal=${portal.id}:unpublished`,
          withError: `/app/properties?portal=${portal.id}:error`,
        },
      };
    });
    return {
      ok: true,
      capability,
      data: {
        scope: `${agentId ? "Anunțurile agentului" : "Anunțurile pe care le vezi"} în lista Proprietăți cu filtrele ei implicite: fără arhivate${withUnits ? "" : " și fără unitățile din ansambluri"}.`,
        definitions: "Publicate = publicat sau preluat în feed, ca filtrul „Publicate” din lista Proprietăți. Nepublicate = restul fără eroare, ca filtrul „Nepublicate”; dintre ele, „în curs” așteaptă răspunsul portalului, iar „programate” au o publicare programată.",
        portals: rows,
        ...(!wanted && agency.unreadable.length > 0 ? { notCounted: `Activate, dar necitite acum: ${agency.unreadable.map((portal) => portal.name).join(", ")}. Spune că starea lor nu a putut fi citită.` } : {}),
        ...(single && state
          ? {
              list: {
                state: COUNT_STATE_LABELS[state],
                total: matching.length,
                shown: shown.length,
                items: shown.map((property) => {
                  const current = stateOf(property.id, single.id);
                  return {
                    reference: property.reference ?? "Anunț",
                    title: property.title,
                    link: propertyLink(property.id),
                    propertyId: property.id,
                    state: current ? portalStateLabel(current as never) : "Nepublicat",
                    scheduled: scheduledPairs.has(`${property.id}:${single.id}`),
                    agent: agents.get(property.assigned_to ?? "") ?? null,
                  };
                }),
              },
            }
          : {}),
      },
      summary: rows.map((row) => `${row.portal}: ${row.published} publicate, ${row.unpublished} nepublicate, ${row.withError} cu eroare`).join("; "),
      sources: shown.map((property) => ({ type: "property" as const, id: property.id, label: property.reference ?? property.title ?? "Anunț" })),
    };
  } catch (problem) {
    if (!(problem instanceof Unreadable)) console.error("[habi-portal] counts read failed", problem instanceof Error ? problem.message.slice(0, 200) : "");
    return { ok: false, error: PORTAL_COUNTS_UNREADABLE, code: "failed" };
  }
}

/**
 * `list_agency_portals` (HP3): portalurile activate ale agenției, cu numele afișat, inclusiv cele adăugate din
 * SuperAdmin. O singură citire, fără numărători.
 */
export async function listAgencyPortals(actor: AiActor, capability: string): Promise<AiToolExecution> {
  try {
    const agency = await agencyPortals(actor.organizationId);
    const portals = [...agency.active, ...agency.soon].sort((a, b) => a.name.localeCompare(b.name, "ro"));
    return {
      ok: true,
      capability,
      data: {
        total: portals.length + agency.unreadable.length,
        portals: portals.map((portal) => ({ name: portal.name, portalId: portal.id, ...(agency.soon.some((item) => item.id === portal.id) ? { note: "Publicarea nu este încă disponibilă." } : {}) })),
        ...(agency.unreadable.length > 0 ? { activatedButUnreadable: agency.unreadable.map((portal) => portal.name), unreadableNote: "Sunt activate; numai starea lor nu a putut fi citită acum." } : {}),
        ...(portals.length + agency.unreadable.length === 0 ? { note: NO_PORTALS } : {}),
        where: "Portalurile se activează din Setări → Portaluri, de către administrator.",
      },
      summary: `${portals.length + agency.unreadable.length} portaluri activate`,
      sources: [],
    };
  } catch (problem) {
    if (!(problem instanceof Unreadable)) console.error("[habi-portal] agency portals read failed", problem instanceof Error ? problem.message.slice(0, 200) : "");
    return { ok: false, error: AGENCY_PORTALS_UNREADABLE, code: "failed" };
  }
}
