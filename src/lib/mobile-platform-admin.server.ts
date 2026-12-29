// SA2 — administratorul de platformă în aplicația de telefon: agenții, utilizatori, tichete, activări de portal și
// statistici. Fiecare operație întreabă întâi baza de date dacă cel care cheamă este superadmin (`assertPlatformAdmin`),
// apoi cheamă nucleele paginilor SuperAdmin de pe site: aceleași schimbări, aceleași notificări, același jurnal de audit.
// Datele de conectare ale portalurilor nu se citesc aici niciodată.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Tables } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import {
  AGENCIES_EMPTY,
  AGENCY_BLOCKED,
  AGENCY_EXPIRED_NOTE,
  AGENCY_FILTERS,
  AGENCY_GONE,
  AGENCY_LIST_COLUMNS,
  AGENCY_NOT_CHANGED,
  AGENCY_PLAN_SAVED,
  AGENCY_SANDBOX_NOTE,
  AGENCY_ARCHIVED_NOTE,
  AGENCY_UNBLOCKED,
  EXPIRY_REASONS,
  NOTHING_CHANGED,
  PLATFORM_PAGE,
  PLATFORM_REPLY_LONG,
  PLATFORM_REPLY_SHORT,
  PLATFORM_TICKET_REPLIED,
  PORTAL_ACTIVATED,
  PORTAL_FILTERS,
  PORTAL_KEY_NOT_SENT,
  PORTAL_KEY_REQUESTED,
  PORTAL_REJECTED,
  PORTAL_SITE_ONLY,
  PORTALS_EMPTY,
  TICKET_FILTERS,
  TICKETS_EMPTY,
  USER_DEACTIVATED,
  USER_GONE,
  USER_REACTIVATED,
  USERS_EMPTY,
  agencyKind,
  agencyTermSaved,
  filterUsers,
  isPlanKey,
  isSubscriptionTerm,
  pageOf,
  portalAlready,
  portalApproval,
  searchTerm,
  ticketStatusAlready,
  ticketStatusSaved,
  toMobileAgency,
  toMobileAgencyRow,
  toMobilePlatformTicket,
  toMobilePlatformTicketRow,
  toMobilePortalRequest,
  toMobileStats,
  toMobileUser,
  userAlready,
  type AgencyFilter,
  type AgencyListOrg,
  type PortalFilter,
  type TicketFilter,
} from "@/lib/mobile-platform-admin";
import { PLATFORM_REQUEST_GONE } from "@/lib/mobile-platform";
import { assertPlatformAdmin, refusal } from "@/lib/mobile-platform.server";
import { isPartnerApiSandboxAgency } from "@/lib/partner-api/sandbox-identity";
import { PLAN_LABELS, normalizePlan, planTermRefusal } from "@/lib/plans";
import { saidStatus } from "@/lib/said-refusal";
import { SUPPORT_LIMITS, type SupportStatus } from "@/lib/support";
import type { SupportContext } from "@/lib/support.server";

type Db = SupabaseClient<Database>;
type Org = Tables<"organizations">;

const supportContext = (db: Db, userId: string) => ({ supabase: db, userId }) as unknown as SupportContext;
/** Un refuz spus de nucleele site-ului în română ajunge la administrator cu propoziția lui; restul rămâne eroare de server. */
function pass(problem: unknown): never {
  const status = saidStatus(problem);
  if (status !== null && problem instanceof Error) throw apiError(status, problem.message);
  return refusal(problem);
}

/* ---------------------------------- Agenții ---------------------------------- */

const quoted = (value: string) => `"${value}"`;

export async function mobilePlatformAgencies(db: Db, input: { search?: string | undefined; filter?: AgencyFilter | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const offset = input.offset ?? 0;
  const filter = input.filter ?? "all";
  const now = quoted(new Date().toISOString());
  const expiry = `(${EXPIRY_REASONS.join(",")})`;
  const running = `subscription_expires_at.is.null,subscription_expires_at.gt.${now}`;
  // Filtrele și căutarea se aplică în baza de date, cu accesul celui care cheamă; se cere un rând în plus, ca să se știe dacă mai urmează o pagină.
  let query = db.from("organizations").select(AGENCY_LIST_COLUMNS).order("name", { ascending: true }).order("id", { ascending: true }).range(offset, offset + PLATFORM_PAGE);
  if (filter !== "all") query = query.is("archived_at", null);
  if (filter === "active") query = query.eq("status", "active").eq("is_trial", false).or(running);
  else if (filter === "trial") query = query.in("status", ["active", "trial"]).or("is_trial.eq.true,status.eq.trial").or(running);
  else if (filter === "blocked") query = query.eq("status", "suspended").or(`suspended_reason.is.null,suspended_reason.not.in.${expiry}`);
  else if (filter === "expired") query = query.or(`and(status.eq.suspended,suspended_reason.in.${expiry}),and(status.neq.suspended,subscription_expires_at.lte.${now})`);
  const term = searchTerm(input.search);
  if (term) query = query.or(`name.ilike.%${term}%,city.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw error;
  const page = pageOf((data ?? []) as unknown as AgencyListOrg[], offset);
  return { agencies: page.rows.map((org) => toMobileAgencyRow(org)), next: page.next, filters: AGENCY_FILTERS.map((f) => ({ value: f.value as string, label: f.label })), empty: AGENCIES_EMPTY };
}

async function agencyRow(db: Db, id: string): Promise<Org> {
  const { data, error } = await db.from("organizations").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, AGENCY_GONE);
  return data;
}

async function agencyDetail(db: Db, org: Org) {
  // Numărători, nu liste: agenții activi și anunțurile neșterse. O numărătoare care nu merge arată „–”.
  const [agents, listings] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }).eq("organization_id", org.id).eq("is_active", true),
    db.from("properties").select("id", { count: "exact", head: true }).eq("organization_id", org.id).is("deleted_at", null),
  ]);
  return toMobileAgency(org, { agents: agents.error ? null : (agents.count ?? null), listings: listings.error ? null : (listings.count ?? null) });
}

export async function mobilePlatformAgency(db: Db, input: { id: string }) {
  await assertPlatformAdmin(db);
  return agencyDetail(db, await agencyRow(db, input.id));
}

export async function mobilePlatformAgencyChange(db: Db, input: { id: string; action: "plan" | "extend" | "block" | "unblock"; plan?: string | undefined; term?: string | undefined }) {
  await assertPlatformAdmin(db);
  const org = await agencyRow(db, input.id);
  const kind = agencyKind(org);
  const unchanged = async (message: string) => ({ done: false, message: `${message} ${NOTHING_CHANGED}`, agency: await agencyDetail(db, org) });
  if (kind === "archived") throw apiError(409, AGENCY_ARCHIVED_NOTE);
  const actions = await import("@/lib/superadmin-agency-actions");
  let message: string;
  try {
    if (input.action === "block" || input.action === "unblock") {
      if (isPartnerApiSandboxAgency(org.id)) throw apiError(409, AGENCY_SANDBOX_NOTE);
      const blocking = input.action === "block";
      if (blocking && org.status === "suspended") return unchanged(`Agenția „${org.name}” era deja oprită.`);
      if (!blocking && org.status !== "suspended") return unchanged(`Agenția „${org.name}” nu era blocată.`);
      if (!blocking && kind === "expired") throw apiError(409, AGENCY_EXPIRED_NOTE);
      await actions.updateAgency(db, org.id, { status: blocking ? "suspended" : "active" });
      // O schimbare pe care baza de date nu a primit-o nu dă eroare; se citește starea, ca telefonul să nu afle un „gata” fals.
      if ((await agencyRow(db, org.id)).status !== (blocking ? "suspended" : "active")) throw apiError(409, AGENCY_NOT_CHANGED);
      message = blocking ? AGENCY_BLOCKED : AGENCY_UNBLOCKED;
    } else if (input.action === "plan") {
      if (!isPlanKey(input.plan)) throw apiError(400, "Alege un plan.");
      if (normalizePlan(org.plan) === input.plan) return unchanged(`Agenția „${org.name}” are deja planul ${PLAN_LABELS[input.plan]}.`);
      const stop = planTermRefusal(input.plan, org.subscription_term);
      if (stop) throw apiError(409, `${stop} Schimbă întâi termenul.`);
      await actions.saveAgencyPlan(db, { id: org.id, plan: input.plan, previous: org.plan });
      if (normalizePlan((await agencyRow(db, org.id)).plan) !== input.plan) throw apiError(409, AGENCY_NOT_CHANGED);
      message = AGENCY_PLAN_SAVED;
    } else {
      if (!isSubscriptionTerm(input.term)) throw apiError(400, "Alege un termen.");
      await actions.setAgencySubscription(db, org.id, input.term);
      message = agencyTermSaved(input.term);
    }
  } catch (problem) {
    return refusal(problem);
  }
  return { done: true, message, agency: await agencyDetail(db, await agencyRow(db, org.id)) };
}

/* --------------------------------- Utilizatori --------------------------------- */

export async function mobilePlatformUsers(db: Db, userId: string, input: { search?: string | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const { listPlatformUsersCore } = await import("@/lib/superadmin-users.server");
  const offset = input.offset ?? 0;
  const found = filterUsers((await listPlatformUsersCore()).users, input.search);
  const page = pageOf(found.slice(offset, offset + PLATFORM_PAGE + 1), offset);
  return { users: page.rows.map((u) => toMobileUser(u, userId)), next: page.next, empty: USERS_EMPTY };
}

export async function mobilePlatformUserActive(db: Db, userId: string, input: { id: string; active: boolean }) {
  await assertPlatformAdmin(db);
  const users = await import("@/lib/superadmin-users.server");
  const before = (await users.listPlatformUsersCore()).users.find((u) => u.id === input.id);
  if (!before) throw apiError(404, USER_GONE);
  if (before.is_active === input.active) return { done: false, message: userAlready(before), user: toMobileUser(before, userId) };
  try {
    // Aceleași două verificări ca pe site: fără sesiune de acces în contul altcuiva și fără dezactivarea propriului cont.
    const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
    await assertNoActiveImpersonation(userId);
    await users.setPlatformUserActiveCore(userId, { userId: input.id, isActive: input.active });
  } catch (problem) {
    return refusal(problem);
  }
  return { done: true, message: input.active ? USER_REACTIVATED : USER_DEACTIVATED, user: toMobileUser({ ...before, is_active: input.active }, userId) };
}

/* ----------------------------------- Tichete ----------------------------------- */

export async function mobilePlatformTickets(db: Db, userId: string, input: { filter?: TicketFilter | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const { listAllTicketsCore } = await import("@/lib/support.server");
  const offset = input.offset ?? 0;
  const filter = input.filter ?? "open";
  const rows = await listAllTicketsCore(supportContext(db, userId), { status: filter === "resolved" ? "done" : "unresolved" }, { offset, limit: PLATFORM_PAGE + 1 }).catch(pass);
  const page = pageOf(rows, offset);
  return { tickets: page.rows.map(toMobilePlatformTicketRow), next: page.next, filters: TICKET_FILTERS.map((f) => ({ value: f.value as string, label: f.label })), empty: TICKETS_EMPTY[filter] };
}

async function ticketDetail(db: Db, userId: string, id: string) {
  const { getTicketCore } = await import("@/lib/support.server");
  return getTicketCore(supportContext(db, userId), { ticketId: id }).catch(pass);
}

export async function mobilePlatformTicket(db: Db, userId: string, input: { id: string }) {
  await assertPlatformAdmin(db);
  return toMobilePlatformTicket(await ticketDetail(db, userId, input.id));
}

export async function mobilePlatformTicketReply(db: Db, userId: string, input: { id: string; requestId: string; body: string }) {
  await assertPlatformAdmin(db);
  const body = input.body.trim();
  if (body.length < SUPPORT_LIMITS.replyMin) throw apiError(400, PLATFORM_REPLY_SHORT);
  if (body.length > SUPPORT_LIMITS.bodyMax) throw apiError(400, PLATFORM_REPLY_LONG);
  // Tichetul trebuie să existe și să fie vizibil înainte de a scrie ceva.
  await ticketDetail(db, userId, input.id);
  const { staffReplyCore } = await import("@/lib/support.server");
  const answer = await staffReplyCore(supportContext(db, userId), { ticketId: input.id, body, isInternalNote: false }, { id: input.requestId }).catch(pass);
  return { ticket: toMobilePlatformTicket(await ticketDetail(db, userId, input.id)), message: PLATFORM_TICKET_REPLIED, repeated: answer.repeated };
}

export async function mobilePlatformTicketStatus(db: Db, userId: string, input: { id: string; status: SupportStatus }) {
  await assertPlatformAdmin(db);
  const before = await ticketDetail(db, userId, input.id);
  if (before.status === input.status) return { done: false, message: ticketStatusAlready(input.status), ticket: toMobilePlatformTicket(before) };
  const { setTicketStatusCore } = await import("@/lib/support.server");
  const answer = await setTicketStatusCore(supportContext(db, userId), { ticketId: input.id, status: input.status }).catch(pass);
  const after = toMobilePlatformTicket(await ticketDetail(db, userId, input.id));
  return answer.changed ? { done: true, message: ticketStatusSaved(input.status), ticket: after } : { done: false, message: ticketStatusAlready(input.status), ticket: after };
}

/* ------------------------------ Activări portaluri ------------------------------ */

export async function mobilePlatformPortals(db: Db, base: string, input: { filter?: PortalFilter | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const { listPortalActivationRequestsCore } = await import("@/lib/portal-activation-requests.server");
  const offset = input.offset ?? 0;
  const filter = input.filter ?? "pending";
  const page = pageOf(await listPortalActivationRequestsCore(filter, { offset, limit: PLATFORM_PAGE + 1 }), offset);
  return { requests: page.rows.map((r) => toMobilePortalRequest(r, base)), next: page.next, filters: PORTAL_FILTERS.map((f) => ({ value: f.value as string, label: f.label })), empty: PORTALS_EMPTY[filter] };
}

/** O singură cerere, cu aceleași nume ca în listă. Citirea trece prin nucleul listei, după stare, ca rândul să arate la fel. */
async function portalRequest(db: Db, id: string) {
  const { data, error } = await db.from("portal_activation_requests").select("id,status").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, PLATFORM_REQUEST_GONE);
  const { listPortalActivationRequestsCore } = await import("@/lib/portal-activation-requests.server");
  // Cererea se caută în paginile stării ei; listele sunt scurte, iar căutarea se oprește la prima pagină care o are.
  for (let offset = 0; offset < 5000; offset += 200) {
    const rows = await listPortalActivationRequestsCore(data.status as "pending" | "approved" | "rejected", { offset, limit: 200 });
    const found = rows.find((r) => r.id === id);
    if (found) return found;
    if (rows.length < 200) break;
  }
  throw apiError(404, PLATFORM_REQUEST_GONE);
}

export async function mobilePlatformPortalDecide(db: Db, userId: string, base: string, input: { id: string; decision: "approve" | "reject"; reason?: string | undefined }) {
  await assertPlatformAdmin(db);
  const before = await portalRequest(db, input.id);
  if (before.status !== "pending") return { done: false, message: portalAlready(before.status), request: toMobilePortalRequest(before, base) };
  const how = portalApproval(before.portalId);
  if (input.decision === "approve" && how === "site") throw apiError(409, PORTAL_SITE_ONLY);
  let message = PORTAL_REJECTED;
  try {
    if (input.decision === "approve" && how === "direct") {
      // Aceeași activare ca butonul din SuperAdmin → Portaluri; ea închide și cererea în așteptare.
      const { applyPortalActivationForOrg } = await import("@/lib/portals.functions");
      await applyPortalActivationForOrg({ organizationId: before.organizationId, portalId: before.portalId, activated: true, actorId: userId });
      message = PORTAL_ACTIVATED;
    } else {
      const reason = input.reason?.trim();
      const { resolvePortalActivationRequestCore } = await import("@/lib/portal-activation-requests.server");
      const answer = await resolvePortalActivationRequestCore(userId, { requestId: input.id, status: input.decision === "approve" ? "approved" : "rejected", ...(reason ? { reason } : {}) });
      if (input.decision === "approve") message = answer.providerNotify && answer.providerNotify.status !== "sent" ? PORTAL_KEY_NOT_SENT : PORTAL_KEY_REQUESTED;
    }
  } catch (problem) {
    // Rezolvată între timp de altcineva: se spune asta, fără altă încercare.
    const now = await portalRequest(db, input.id);
    if (now.status !== "pending") return { done: false, message: portalAlready(now.status), request: toMobilePortalRequest(now, base) };
    return refusal(problem);
  }
  return { done: true, message, request: toMobilePortalRequest(await portalRequest(db, input.id), base) };
}

/* ---------------------------------- Statistici ---------------------------------- */

export async function mobilePlatformStats(db: Db) {
  await assertPlatformAdmin(db);
  const [{ agencyOverviewCore }, { superadminWeekAndTodoCore }] = await Promise.all([import("@/lib/superadmin-agency-overview.server"), import("@/lib/superadmin-dashboard.server")]);
  // Cele două citiri sunt independente: una care nu merge își lasă cifrele „–”, fără să o oprească pe cealaltă.
  const [overview, dashboard] = await Promise.allSettled([agencyOverviewCore(), superadminWeekAndTodoCore()]);
  return toMobileStats({
    agencies: overview.status === "fulfilled" ? overview.value.agencies : null,
    week: dashboard.status === "fulfilled" ? dashboard.value.week : null,
    counts: dashboard.status === "fulfilled" ? dashboard.value.todo.counts : null,
  });
}
