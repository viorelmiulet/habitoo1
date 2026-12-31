/**
 * Citirile paginii Acasă din platforma web. Fiecare parte eșuează singură: o parte lipsă din răspuns înseamnă
 * „necunoscut” (pagina arată „–” și „Reîncearcă”), niciodată zero.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { CHART_DAYS, lastSignInsPerDay, oldestTasks, type HomeAgendaItem, type HomeFrameData, type HomeViewing, type PlatformHomeData, type PlatformTask } from "@/lib/home-frame";
import { countOrNothing } from "@/lib/menu-counts";
import { ownLeadsFilter } from "@/lib/mobile-api";
import { propertyAddress } from "@/lib/mobile-api.server";
import { TO_SIGN_STATUSES } from "@/lib/mobile-inbox";

type Db = SupabaseClient<Database>;

/** O parte a paginii: rezultatul ei, sau nimic când citirea a eșuat (restul paginii nu e afectat). */
async function part<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch {
    return undefined;
  }
}

export type HomeFrameInput = { userId: string; org: string; days: string[]; ownLeads: boolean; mine: boolean };

/**
 * Acasă, agenție. `supabase` este clientul apelantului, deci RLS decide ce se vede: administratorul toată agenția,
 * iar agentul (`mine`) doar ce îi este atribuit lui sau nimănui, cu filtrul din aplicația de telefon.
 * `ownLeads` este vizualizarea „doar lead-urile mele” a administratorului.
 */
export async function readHomeFrame(supabase: Db, input: HomeFrameInput): Promise<HomeFrameData> {
  const { userId, org } = input;
  const own = ownLeadsFilter(userId);
  const days = input.days;
  const dayStart = days[CHART_DAYS - 1]!;
  const dayEnd = days[CHART_DAYS]!;
  const weekEnd = new Date(Date.parse(dayStart) + 8 * 86_400_000).toISOString();
  const ownLeads = input.ownLeads || input.mine;

  const leads = () => {
    const query = supabase.from("leads").select("id", { count: "exact", head: true }).eq("organization_id", org).is("deleted_at", null);
    return ownLeads ? query.or(own) : query;
  };
  const activities = <T extends { or: (filter: string) => T }>(query: T): T => (input.mine ? query.or(own) : query);

  const [newLeads, viewingsToday, contracts, matches, noDescription, viewings, agenda, leadsPerDay] = await Promise.all([
    part(async () => {
      const base = supabase.from("leads").select("created_at", { count: "exact" }).eq("organization_id", org).is("deleted_at", null).eq("stage", "new");
      const { data: rows, count, error } = await (ownLeads ? base.or(own) : base).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1);
      if (error || typeof count !== "number") throw new Error("leads");
      return { count, oldest: rows?.[0]?.created_at ?? null };
    }),
    countOrNothing(() => activities(supabase.from("activities").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("kind", "viewing").neq("status", "cancelled").gte("starts_at", dayStart).lt("starts_at", dayEnd))),
    countOrNothing(() => supabase.from("contracts").select("id", { count: "exact", head: true }).in("status", [...TO_SIGN_STATUSES])),
    countOrNothing(() => supabase.from("active_match_alerts").select("id", { count: "exact", head: true }).eq("status", "new")),
    countOrNothing(() => {
      const query = supabase.from("properties").select("id", { count: "exact", head: true }).eq("organization_id", org).is("deleted_at", null).eq("status", "active").or("description.is.null,description.eq.");
      return input.mine ? query.eq("assigned_to", userId) : query;
    }),
    part(async (): Promise<HomeViewing[]> => {
      const { data: rows, error } = await activities(
        supabase.from("activities").select("id,title,starts_at,status,done,property_id,lead_id,contact_id").eq("organization_id", org).eq("kind", "viewing").neq("status", "cancelled").gte("starts_at", dayStart).lt("starts_at", weekEnd),
      ).order("starts_at", { ascending: true }).order("id", { ascending: true }).limit(100);
      if (error) throw error;
      const list = rows ?? [];
      const ids = (values: (string | null)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))];
      const propertyIds = ids(list.map((row) => row.property_id));
      const leadIds = ids(list.map((row) => row.lead_id));
      const contactIds = ids(list.map((row) => row.contact_id));
      const [properties, people, contacts] = await Promise.all([
        propertyIds.length ? supabase.from("properties").select("id,title,district,city,address,street,street_number").in("id", propertyIds).is("deleted_at", null) : null,
        leadIds.length ? supabase.from("leads").select("id,name,phone").in("id", leadIds).is("deleted_at", null) : null,
        contactIds.length ? supabase.from("contacts").select("id,first_name,last_name,phone").in("id", contactIds) : null,
      ]);
      const propertyById = new Map((properties?.data ?? []).map((row) => [row.id, row]));
      const leadById = new Map((people?.data ?? []).map((row) => [row.id, row]));
      const contactById = new Map((contacts?.data ?? []).map((row) => [row.id, row]));
      return list.map((row) => {
        const property = row.property_id ? propertyById.get(row.property_id) : undefined;
        const lead = row.lead_id ? leadById.get(row.lead_id) : undefined;
        const contact = row.contact_id ? contactById.get(row.contact_id) : undefined;
        const person = lead ? lead.name.trim() || null : contact ? `${contact.first_name} ${contact.last_name}`.trim() || null : null;
        return {
          id: row.id,
          at: new Date(row.starts_at).toISOString(),
          title: row.title,
          done: row.done || row.status === "done",
          propertyId: property?.id ?? null,
          propertyTitle: property?.title?.trim() || null,
          zone: property ? property.district?.trim() || property.city?.trim() || null : null,
          address: property ? propertyAddress(property) || null : null,
          person,
          phone: lead?.phone?.trim() || contact?.phone?.trim() || null,
        };
      });
    }),
    part(async (): Promise<HomeAgendaItem[]> => {
      const { data: rows, error } = await activities(
        supabase.from("activities").select("id,title,starts_at,description").eq("organization_id", org).gte("starts_at", dayStart).lt("starts_at", dayEnd),
      ).order("starts_at", { ascending: true }).order("id", { ascending: true }).limit(20);
      if (error) throw error;
      return (rows ?? []).map((row) => ({ id: row.id, at: new Date(row.starts_at).toISOString(), title: row.title, note: row.description?.trim() || null }));
    }),
    part(async () => {
      const counts = await Promise.all(days.slice(0, CHART_DAYS).map((from, i) => countOrNothing(() => leads().gte("created_at", from).lt("created_at", days[i + 1]!))));
      if (counts.some((count) => count === undefined)) throw new Error("chart");
      return counts as number[];
    }),
  ]);

  const out: HomeFrameData = {};
  if (newLeads) {
    out.leads = newLeads.count;
    out.oldestNewLeadAt = newLeads.oldest;
  }
  if (viewingsToday !== undefined) out.viewingsToday = viewingsToday;
  if (contracts !== undefined) out.contracts = contracts;
  if (matches !== undefined) out.matches = matches;
  if (noDescription !== undefined) out.noDescription = noDescription;
  if (viewings) out.viewings = viewings;
  if (agenda) out.agenda = agenda;
  if (leadsPerDay) out.leadsPerDay = leadsPerDay;
  return out;
}

/** Acasă platformă. `admin` este clientul de serviciu; apelantul a fost deja verificat ca SuperAdmin. */
export async function readPlatformHome(admin: Db, days: string[], portalName: (portal: string) => string): Promise<PlatformHomeData> {
  const { data: orgs, error } = await admin.from("organizations").select("id,name,is_demo,review_demo");
  if (error) return {};
  const demoIds = (orgs ?? []).filter((row) => row.is_demo || row.review_demo).map((row) => row.id);
  const names = new Map((orgs ?? []).map((row) => [row.id, row.name]));
  const real = <T extends { or: (filter: string) => T }>(query: T): T =>
    demoIds.length ? query.or(`organization_id.is.null,organization_id.not.in.(${demoIds.join(",")})`) : query;
  const head = { count: "exact" as const, head: true };
  const agency = (id: string | null) => (id ? names.get(id)?.trim() : null) || "O agenție";

  const [registrations, subscriptions, tickets, portals, tasks, lastSignIns] = await Promise.all([
    countOrNothing(() => real(admin.from("agency_registration_requests").select("id", head).eq("status", "pending"))),
    countOrNothing(() => real(admin.from("subscription_requests").select("id", head).eq("status", "pending"))),
    countOrNothing(() => real(admin.from("support_tickets").select("id", head).in("status", ["open", "in_progress"]))),
    countOrNothing(() => real(admin.from("portal_activation_requests").select("id", head).eq("status", "pending"))),
    part(async (): Promise<PlatformTask[]> => {
      const [reg, sub, tic, por] = await Promise.all([
        real(admin.from("agency_registration_requests").select("id,agency_name,anaf_verified_at,created_at,organization_id").eq("status", "pending")).order("created_at", { ascending: true }).limit(4),
        real(admin.from("subscription_requests").select("id,plan,requested_at,organization_id").eq("status", "pending")).order("requested_at", { ascending: true }).limit(4),
        real(admin.from("support_tickets").select("id,subject,created_at,organization_id").in("status", ["open", "in_progress"])).order("created_at", { ascending: true }).limit(4),
        real(admin.from("portal_activation_requests").select("id,portal,requested_at,organization_id").eq("status", "pending")).order("requested_at", { ascending: true }).limit(4),
      ]);
      if (reg.error || sub.error || tic.error || por.error) throw new Error("tasks");
      const plan = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
      return oldestTasks([
        ...(reg.data ?? []).map((row): PlatformTask => ({ kind: "registration", id: row.id, title: `${row.agency_name.trim() || "O agenție"} cere înscrierea`, note: row.anaf_verified_at ? "Firma este verificată la ANAF" : null, at: row.created_at })),
        ...(sub.data ?? []).map((row): PlatformTask => ({ kind: "subscription", id: row.id, title: `${agency(row.organization_id)} vrea planul ${plan(row.plan)}`, note: null, at: row.requested_at })),
        ...(tic.data ?? []).map((row): PlatformTask => ({ kind: "ticket", id: row.id, title: `Tichet: ${row.subject.trim() || "fără subiect"}`, note: row.organization_id ? agency(row.organization_id) : null, at: row.created_at })),
        ...(por.data ?? []).map((row): PlatformTask => ({ kind: "portal", id: row.id, title: `${agency(row.organization_id)} cere activarea ${portalName(row.portal)}`, note: null, at: row.requested_at })),
      ]);
    }),
    part(async () => {
      const { data: members, error: membersError } = await admin.from("profiles").select("id,organization_id").not("organization_id", "is", null);
      if (membersError) throw membersError;
      const demo = new Set(demoIds);
      const orgOf = new Map((members ?? []).filter((row) => row.organization_id && !demo.has(row.organization_id)).map((row) => [row.id, row.organization_id as string]));
      const last = new Map<string, string>();
      for (let page = 1; page <= 50; page++) {
        const { data: list, error: authError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (authError) throw authError;
        for (const user of list.users) {
          const orgId = orgOf.get(user.id);
          const at = user.last_sign_in_at;
          if (orgId && at && (!last.has(orgId) || at > last.get(orgId)!)) last.set(orgId, at);
        }
        if (list.users.length < 1000) break;
      }
      return lastSignInsPerDay(last.values(), days);
    }),
  ]);

  const out: PlatformHomeData = {};
  if (registrations !== undefined) out.registrations = registrations;
  if (subscriptions !== undefined) out.subscriptions = subscriptions;
  if (tickets !== undefined) out.tickets = tickets;
  if (portals !== undefined) out.portals = portals;
  if (tasks) out.tasks = tasks;
  if (lastSignIns) out.lastSignIns = lastSignIns;
  return out;
}
