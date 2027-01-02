// SA1 — fișa completă a agenției și a utilizatorului, ștergerile, „Stare agenții”, „Jurnal audit”, „Elemente șterse” și
// „Date de test” pentru administratorul de platformă din aplicația de telefon. Fiecare operație întreabă întâi baza de
// date dacă cel care cheamă este superadmin (`assertPlatformAdmin`), apoi cheamă nucleele paginilor SuperAdmin de pe site:
// aceleași schimbări, aceleași verificări, același jurnal de audit. O acțiune care pe site are întrebare se face aici numai
// cu `confirmed`. Cheile, parolele și tokenurile nu se citesc și nu se întorc niciodată.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, Tables } from "@/integrations/supabase/types";
import { apiError } from "@/lib/api-route";
import { AGENCY_GONE, USER_GONE, searchTerm } from "@/lib/mobile-platform-admin";
import {
  ACCESS_REASON_MAX,
  ACCESS_REASON_MIN,
  AGENCY_AI_OFF,
  AGENCY_AI_ON,
  AGENCY_APPROVED,
  AGENCY_ARCHIVED,
  AGENCY_CONFIRMED_ACTIONS,
  AGENCY_CREDITS_SAVED,
  AGENCY_DETAILS_SAME,
  AGENCY_DETAILS_SAVED,
  AGENCY_HIDDEN,
  AGENCY_NO_TERM,
  AGENCY_SHOWN,
  AGENCY_UNARCHIVED,
  AUDIT_COLUMNS,
  AUDIT_EMPTY,
  AUDIT_PERIODS,
  CHECK_FIELDS,
  CONFIRM_FIRST,
  CONTROL_PAGE,
  DELETED_KINDS,
  DELETED_NOTE,
  DELETED_TEXT,
  DELETION_CHOOSE,
  DELETION_JOB_GONE,
  DELETION_STARTED,
  QA_GONE,
  QA_NEW_ACCOUNT,
  QA_NO_ACCOUNTS,
  QA_RESET_DONE,
  QA_TYPE_FIRST,
  USER_ACCESS_PENDING,
  USER_ACCESS_REASON_LONG,
  USER_ACCESS_REASON_SHORT,
  USER_ACCESS_SENT,
  USER_ACCESS_SENT_EMAIL,
  USER_ACCESS_SUPERADMIN,
  USER_PROFILE_HIDDEN,
  USER_PROFILE_SHOWN,
  USER_REASSIGN_OTHER,
  USER_SAVED,
  accessState,
  agencyFormValues,
  auditSince,
  auditTerm,
  deletionRefusal,
  qaPurged,
  qaTypedOk,
  reassignDone,
  toAgencyCard,
  toAgencyStates,
  toAuditRow,
  toDeletedLead,
  toDeletedProperty,
  toDeletionJob,
  toDeletionPlan,
  toMobileQa,
  toUserCard,
  userColleagues,
  userPatch,
  type AuditPeriod,
  type AuditRow,
  type DeletedKind,
  type DeletedLead,
  type DeletedProperty,
  type DeletionTarget,
  type UserAccess,
} from "@/lib/mobile-platform-control";
import { assertPlatformAdmin, refusal } from "@/lib/mobile-platform.server";
import { isPartnerApiSandboxAgency, PARTNER_API_SANDBOX_DELETE_ERROR } from "@/lib/partner-api/sandbox-identity";
import { reviewDemoResetSummary } from "@/lib/review-demo";
import type { PlatformUser } from "@/lib/superadmin-users.functions";
import { hasAssignedData } from "@/lib/user-deletion";

type Db = SupabaseClient<Database>;
type Org = Tables<"organizations">;

const pageOf = <T,>(rows: readonly T[], offset: number) => ({ rows: rows.slice(0, CONTROL_PAGE), next: rows.length > CONTROL_PAGE ? offset + CONTROL_PAGE : null });
/** Prima propoziție a unei validări eșuate, cu numele câmpului ei de pe site. */
function firstIssue(error: { issues: readonly { message: string }[] }): never {
  throw apiError(400, error.issues[0]?.message ?? CHECK_FIELDS);
}
/** Cât timp administratorul lucrează pe site în contul unui utilizator, nicio acțiune administrativă nu trece (ca pe site). */
async function noImpersonation(userId: string): Promise<void> {
  const { assertNoActiveImpersonation } = await import("@/lib/impersonation.functions");
  await assertNoActiveImpersonation(userId).catch(refusal);
}

async function names(db: Db, table: "organizations" | "profiles", ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  if (table === "organizations") {
    const { data } = await db.from("organizations").select("id,name").in("id", wanted);
    return new Map((data ?? []).map((row) => [row.id, row.name]));
  }
  const { data } = await db.from("profiles").select("id,full_name").in("id", wanted);
  return new Map((data ?? []).map((row) => [row.id, row.full_name ?? "—"]));
}

/* --------------------------------- Fișa agenției --------------------------------- */

async function agencyRow(db: Db, id: string): Promise<Org> {
  const { data, error } = await db.from("organizations").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, AGENCY_GONE);
  return data;
}

/** Fiecare parte a fișei se citește separat: una care nu merge își spune lipsa, fără să oprească fișa. */
async function agencyCard(db: Db, userId: string, org: Org, base: string) {
  const [members, roleRows, portals, activity, credits, superadminOrgIds, actor] = await Promise.all([
    db.from("profiles").select("id,full_name,is_active").eq("organization_id", org.id).order("full_name", { ascending: true }),
    db.from("user_roles").select("user_id,role").eq("organization_id", org.id),
    // Doar coloane de stare; cheile și parolele nu se citesc niciodată.
    db.from("portal_connections").select("portal,activated,last_sync_status,last_sync_error").eq("organization_id", org.id),
    db.from("audit_logs").select("id,action,created_at").eq("organization_id", org.id).order("created_at", { ascending: false }).limit(8),
    import("@/lib/superadmin-agency-admin.server").then((m) => m.readOrganizationAiCredits(db, org.id)).catch(() => null),
    import("@/lib/account-deletion-preview.server").then((m) => m.superadminOrganizationIds()).catch(() => null),
    db.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
  ]);
  const rolesOf = (id: string) => (roleRows.data ?? []).filter((r) => r.user_id === id).map((r) => r.role as string);
  return toAgencyCard(
    org,
    {
      members: members.error ? null : (members.data ?? []).map((m) => ({ id: m.id, full_name: m.full_name ?? "—", is_active: m.is_active, roles: rolesOf(m.id) })),
      portals: portals.error ? null : (portals.data ?? []),
      activity: activity.error ? null : (activity.data ?? []),
      credits,
      superadminOrgIds,
      actorOrgId: actor.data?.organization_id ?? null,
    },
    base,
  );
}

export async function mobilePlatformAgencyCard(db: Db, userId: string, base: string, input: { id: string }) {
  await assertPlatformAdmin(db);
  return agencyCard(db, userId, await agencyRow(db, input.id), base);
}

type AgencyAction = "approve" | "no_term" | "archive" | "unarchive" | "hide_public" | "show_public" | "ai_on" | "ai_off" | "demo_reset" | "credits" | "edit";

export async function mobilePlatformAgencyAct(
  db: Db,
  userId: string,
  base: string,
  input: { id: string; action: AgencyAction; confirmed?: boolean | undefined; credits?: number | undefined; values?: Record<string, string> | undefined },
) {
  await assertPlatformAdmin(db);
  if ((AGENCY_CONFIRMED_ACTIONS as readonly string[]).includes(input.action) && input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
  const org = await agencyRow(db, input.id);
  const answer = async (done: boolean, message: string, warnings: string[] = []) => ({ done, message, warnings, card: await agencyCard(db, userId, done ? await agencyRow(db, org.id) : org, base) });
  const same = (text: string) => answer(false, `${text} Nu s-a schimbat nimic acum.`);
  const sandbox = isPartnerApiSandboxAgency(org.id);
  const actions = await import("@/lib/superadmin-agency-actions");
  try {
    switch (input.action) {
      case "approve":
        if (org.status !== "pending_approval") return same(`Agenția „${org.name}” nu mai aștepta aprobarea.`);
        await actions.approveAgency(db, org.id);
        return answer(true, AGENCY_APPROVED);
      case "no_term":
        if (org.archived_at) throw apiError(409, "Agenția este arhivată.");
        if (!org.subscription_term) return same(`Agenția „${org.name}” era deja fără termen.`);
        await actions.setAgencySubscription(db, org.id, null);
        return answer(true, AGENCY_NO_TERM);
      case "archive":
      case "unarchive": {
        if (sandbox) throw apiError(409, "Agenția de test a Partner API nu se arhivează.");
        const archived = input.action === "archive";
        if (Boolean(org.archived_at) === archived) return same(`Agenția „${org.name}” era deja ${archived ? "arhivată" : "activă"}.`);
        await actions.setAgencyArchived(db, { id: org.id, archived, actorId: userId });
        // O schimbare pe care baza de date nu a primit-o nu dă eroare; se citește starea, ca telefonul să nu afle un „gata” fals.
        if (Boolean((await agencyRow(db, org.id)).archived_at) !== archived) throw apiError(409, "Agenția nu a putut fi schimbată. Încearcă din nou.");
        return answer(true, archived ? AGENCY_ARCHIVED : AGENCY_UNARCHIVED);
      }
      case "hide_public":
      case "show_public": {
        const hidden = input.action === "hide_public";
        if ((org.public_hidden_by_admin === true) === hidden) return same(`Agenția „${org.name}” era deja ${hidden ? "ascunsă din" : "în"} lista publică.`);
        await actions.setAgencyPublicHidden(db, org.id, hidden);
        if (((await agencyRow(db, org.id)).public_hidden_by_admin === true) !== hidden) throw apiError(409, "Agenția nu a putut fi schimbată. Încearcă din nou.");
        return answer(true, hidden ? AGENCY_HIDDEN : AGENCY_SHOWN);
      }
      case "ai_on":
      case "ai_off": {
        const enabled = input.action === "ai_on";
        if ((org.ai_enabled === true) === enabled) return same(`Funcțiile AI erau deja ${enabled ? "activate" : "dezactivate"} pentru „${org.name}”.`);
        const { setOrganizationAiEnabledCore } = await import("@/lib/superadmin-agency-admin.server");
        await setOrganizationAiEnabledCore(userId, { organizationId: org.id, enabled });
        return answer(true, enabled ? AGENCY_AI_ON : AGENCY_AI_OFF);
      }
      case "demo_reset": {
        await noImpersonation(userId);
        const { realReviewDemoResetDeps, resetReviewDemoCore } = await import("@/lib/review-demo-reset.server");
        const result = await resetReviewDemoCore(await realReviewDemoResetDeps(), { organizationId: org.id, actorId: userId });
        return answer(true, reviewDemoResetSummary(result), result.warnings);
      }
      case "credits": {
        if (typeof input.credits !== "number") throw apiError(400, "Scrie numărul de credite.");
        const { setOrganizationBonusCreditsCore } = await import("@/lib/superadmin-agency-admin.server");
        await setOrganizationBonusCreditsCore(db, userId, { organizationId: org.id, bonus: input.credits });
        return answer(true, AGENCY_CREDITS_SAVED);
      }
      case "edit": {
        await noImpersonation(userId);
        const { agencyDetailsSchema } = await import("@/lib/agency-details");
        const parsed = agencyDetailsSchema.safeParse(agencyFormValues(input.values));
        if (!parsed.success) firstIssue(parsed.error);
        const { saveAgencyDetailsCore } = await import("@/lib/superadmin-agency-admin.server");
        const saved = await saveAgencyDetailsCore(userId, { organizationId: org.id, details: parsed.data });
        return answer(saved.changed.length > 0, saved.changed.length > 0 ? AGENCY_DETAILS_SAVED : AGENCY_DETAILS_SAME);
      }
    }
  } catch (problem) {
    return refusal(problem);
  }
}

/* -------------------------------- Fișa utilizatorului -------------------------------- */

async function overview() {
  const { listPlatformUsersCore } = await import("@/lib/superadmin-users.server");
  return listPlatformUsersCore();
}

async function userCard(db: Db, userId: string, base: string, all: Awaited<ReturnType<typeof overview>>, user: PlatformUser) {
  const [properties, requests] = await Promise.all([
    db.from("properties").select("id", { count: "exact", head: true }).eq("assigned_to", user.id).is("deleted_at", null),
    import("@/lib/impersonation.server").then((m) => m.listMyImpersonationRequestsCore(db as never, userId)).then((rows): UserAccess[] => rows).catch(() => null),
  ]);
  return toUserCard(user, { users: all.users, organizations: all.organizations, properties: properties.error ? null : (properties.count ?? null), requests }, userId, base);
}

async function findUser(id: string) {
  const all = await overview();
  const user = all.users.find((u) => u.id === id);
  if (!user) throw apiError(404, USER_GONE);
  return { all, user };
}

export async function mobilePlatformUser(db: Db, userId: string, base: string, input: { id: string }) {
  await assertPlatformAdmin(db);
  const { all, user } = await findUser(input.id);
  return userCard(db, userId, base, all, user);
}

export async function mobilePlatformUserAct(
  db: Db,
  userId: string,
  base: string,
  input: { id: string; action: "hide_profile" | "show_profile" | "access" | "reassign" | "edit"; confirmed?: boolean | undefined; reason?: string | undefined; toUserId?: string | undefined; values?: Record<string, string> | undefined },
) {
  await assertPlatformAdmin(db);
  const { all, user } = await findUser(input.id);
  const fresh = async (done: boolean, message: string) => {
    const now = done ? await findUser(input.id) : { all, user };
    return { done, message, card: await userCard(db, userId, base, now.all, now.user) };
  };
  const users = await import("@/lib/superadmin-users.server");
  try {
    switch (input.action) {
      case "hide_profile":
      case "show_profile": {
        const hidden = input.action === "hide_profile";
        if (user.public_profile_hidden === hidden) return fresh(false, `Profilul public al contului „${user.full_name}” era deja ${hidden ? "ascuns" : "vizibil"}. Nu s-a schimbat nimic acum.`);
        await noImpersonation(userId);
        await users.setPlatformUserPublicProfileHiddenCore(userId, { userId: user.id, hidden });
        return fresh(true, hidden ? USER_PROFILE_HIDDEN : USER_PROFILE_SHOWN);
      }
      case "access": {
        if (input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
        if (user.roles.includes("superadmin")) throw apiError(409, USER_ACCESS_SUPERADMIN);
        const reason = (input.reason ?? "").trim();
        if (reason.length < ACCESS_REASON_MIN) throw apiError(400, USER_ACCESS_REASON_SHORT);
        if (reason.length > ACCESS_REASON_MAX) throw apiError(400, USER_ACCESS_REASON_LONG);
        const access = await import("@/lib/impersonation.server");
        // O cerere deja trimisă sau deja aprobată nu se trimite a doua oară.
        const state = accessState(await access.listMyImpersonationRequestsCore(db as never, userId), user.id);
        if (state.kind !== "none") return fresh(false, state.kind === "pending" ? USER_ACCESS_PENDING : "Accesul este deja aprobat de utilizator.");
        const sent = await access.requestImpersonationCore(db as never, userId, { targetUserId: user.id, reason });
        return fresh(true, sent.emailSent ? USER_ACCESS_SENT_EMAIL : USER_ACCESS_SENT);
      }
      case "reassign": {
        if (input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
        // Ca în fereastra de pe site: numai către un coleg din aceeași agenție.
        if (!input.toUserId || !userColleagues(user, all.users).some((c) => c.id === input.toUserId)) throw apiError(400, USER_REASSIGN_OTHER);
        await noImpersonation(userId);
        const moved = await users.reassignUserDataCore(userId, { fromUserId: user.id, toUserId: input.toUserId });
        return fresh(true, reassignDone(moved));
      }
      case "edit": {
        await noImpersonation(userId);
        const { platformUserPatchSchema } = await import("@/lib/superadmin-user-profile");
        const parsed = platformUserPatchSchema.safeParse(userPatch(user, input.values));
        if (!parsed.success) firstIssue(parsed.error);
        await users.updatePlatformUserCore(userId, parsed.data);
        return fresh(true, USER_SAVED);
      }
    }
  } catch (problem) {
    return refusal(problem);
  }
}

/* ------------------------------------ Ștergeri ------------------------------------ */

async function deletionTarget(db: Db, input: { kind: "user" | "organization"; id: string }, all: Awaited<ReturnType<typeof overview>>): Promise<DeletionTarget> {
  if (input.kind === "user") {
    const user = all.users.find((u) => u.id === input.id);
    if (!user) throw apiError(404, USER_GONE);
    return { kind: "user", user };
  }
  const org = await agencyRow(db, input.id);
  return { kind: "organization", id: org.id, name: org.name };
}

async function deletionContext(db: Db, userId: string, target: DeletionTarget) {
  if (target.kind === "organization" && isPartnerApiSandboxAgency(target.id)) return PARTNER_API_SANDBOX_DELETE_ERROR;
  const [{ superadminOrganizationIds }, actor] = await Promise.all([import("@/lib/account-deletion-preview.server"), db.from("profiles").select("organization_id").eq("id", userId).maybeSingle()]);
  return deletionRefusal(target, { actorId: userId, actorOrgId: actor.data?.organization_id ?? null, superadminOrgIds: await superadminOrganizationIds() });
}

export async function mobilePlatformDeletion(db: Db, userId: string, input: { kind: "user" | "organization"; id: string }) {
  await assertPlatformAdmin(db);
  await noImpersonation(userId);
  const all = await overview();
  const target = await deletionTarget(db, input, all);
  const { deletionPreviewCore } = await import("@/lib/account-deletion-preview.server");
  const [preview, stop] = await Promise.all([deletionPreviewCore(userId, { kind: input.kind, targetId: input.id }).catch(refusal), deletionContext(db, userId, target)]);
  return toDeletionPlan(target, preview, all.users, stop);
}

export async function mobilePlatformDeletionStart(
  db: Db,
  userId: string,
  input: { kind: "user" | "organization"; id: string; mode: "reassign" | "delete"; reassignToUserId?: string | undefined; confirmed?: boolean | undefined },
) {
  await assertPlatformAdmin(db);
  if (input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
  await noImpersonation(userId);
  const target = await deletionTarget(db, input, await overview());
  const stop = await deletionContext(db, userId, target);
  if (stop) throw apiError(409, stop);
  const { deletionPreviewCore } = await import("@/lib/account-deletion-preview.server");
  const preview = await deletionPreviewCore(userId, { kind: input.kind, targetId: input.id }).catch(refusal);
  // Fără date asignate nu este nimic de mutat: ștergere simplă, ca pe site. Cu date, alegerea este a administratorului.
  const withData = hasAssignedData(preview.workload);
  if (withData && input.mode === "reassign" && !input.reassignToUserId) throw apiError(400, DELETION_CHOOSE);
  const mode = withData ? input.mode : "delete";
  try {
    const [{ supabaseAdmin }, { startAccountDeletion, supabaseDeletionStore }] = await Promise.all([import("@/integrations/supabase/client.server"), import("@/lib/account-deletion.server")]);
    const started = await startAccountDeletion(supabaseDeletionStore(supabaseAdmin), { actorId: userId, kind: input.kind, targetId: input.id, mode, reassignToUserId: mode === "reassign" ? (input.reassignToUserId ?? null) : null });
    return { jobId: started.jobId, message: DELETION_STARTED };
  } catch (problem) {
    return refusal(problem);
  }
}

export async function mobilePlatformDeletionJob(db: Db, input: { id: string }) {
  await assertPlatformAdmin(db);
  const { readDeletionJob } = await import("@/lib/account-deletion-preview.server");
  const job = await readDeletionJob(input.id);
  if (!job) throw apiError(404, DELETION_JOB_GONE);
  return toDeletionJob(job);
}

/* ---------------------------------- Stare agenții ---------------------------------- */

export async function mobilePlatformAgencyStates(db: Db, input: { search?: string | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const { agencyOverviewCore } = await import("@/lib/superadmin-agency-overview.server");
  return toAgencyStates(await agencyOverviewCore(), input);
}

/* ----------------------------------- Jurnal audit ----------------------------------- */

export async function mobilePlatformAudit(db: Db, input: { search?: string | undefined; period?: AuditPeriod | undefined; agencyId?: string | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const offset = input.offset ?? 0;
  // Filtrele și căutarea se aplică în baza de date, cu accesul celui care cheamă; se cere un rând în plus, ca să se știe dacă mai urmează o pagină.
  let query = db.from("audit_logs").select(AUDIT_COLUMNS).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + CONTROL_PAGE);
  const since = auditSince(input.period);
  if (since) query = query.gte("created_at", since);
  if (input.agencyId) query = query.eq("organization_id", input.agencyId);
  // Punctul face parte din numele unei acțiuni („user.deactivated”): termenul rămâne cu el și merge între ghilimele.
  const term = auditTerm(input.search);
  if (term) query = query.or(`action.ilike."%${term}%",entity.ilike."%${term}%"`);
  const { data, error } = await query;
  if (error) throw error;
  const page = pageOf((data ?? []) as unknown as AuditRow[], offset);
  const [people, agencies] = await Promise.all([names(db, "profiles", page.rows.map((r) => r.actor_id)), names(db, "organizations", [...page.rows.map((r) => r.organization_id), input.agencyId ?? null])]);
  return {
    rows: page.rows.map((row) => toAuditRow(row, { people, agencies })),
    next: page.next,
    filters: AUDIT_PERIODS.map((p) => ({ value: p.value as string, label: p.label })),
    empty: AUDIT_EMPTY,
    agency: input.agencyId ? (agencies.get(input.agencyId) ?? null) : null,
  };
}

/* ---------------------------------- Elemente șterse ---------------------------------- */

/** Agențiile al căror nume se potrivește cu textul căutat; cel mult 50, ca filtrul trimis bazei de date să rămână scurt. */
async function agenciesNamed(db: Db, term: string): Promise<string[]> {
  const { data } = await db.from("organizations").select("id").ilike("name", `%${term}%`).limit(50);
  return (data ?? []).map((row) => row.id);
}

export async function mobilePlatformDeleted(db: Db, input: { kind?: DeletedKind | undefined; search?: string | undefined; offset?: number | undefined }) {
  await assertPlatformAdmin(db);
  const kind = input.kind ?? "properties";
  const offset = input.offset ?? 0;
  const term = searchTerm(input.search);
  const orgIds = term ? await agenciesNamed(db, term) : [];
  const inAgencies = orgIds.length ? `,organization_id.in.(${orgIds.join(",")})` : "";
  const shell = { kinds: DELETED_KINDS.map((k) => ({ value: k.value as string, label: k.label })), searchLabel: DELETED_TEXT[kind].search, empty: DELETED_TEXT[kind].empty, note: DELETED_NOTE };
  if (kind === "properties") {
    let query = db.from("properties").select("id, reference, title, organization_id, deleted_at, deleted_by, pre_delete_status").not("deleted_at", "is", null).order("deleted_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + CONTROL_PAGE);
    if (term) query = query.or(`reference.ilike.%${term}%${inAgencies}`);
    const { data, error } = await query;
    if (error) throw error;
    const page = pageOf((data ?? []) as unknown as DeletedProperty[], offset);
    const [agencies, people] = await Promise.all([names(db, "organizations", page.rows.map((r) => r.organization_id)), names(db, "profiles", page.rows.map((r) => r.deleted_by))]);
    return { rows: page.rows.map((row) => toDeletedProperty(row, { agencies, people })), next: page.next, ...shell };
  }
  let query = db.from("leads").select("id, name, organization_id, property_id, deleted_at, deleted_by, pre_delete_stage").not("deleted_at", "is", null).order("deleted_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + CONTROL_PAGE);
  if (term) query = query.or(`name.ilike.%${term}%${inAgencies}`);
  const { data, error } = await query;
  if (error) throw error;
  const page = pageOf((data ?? []) as unknown as DeletedLead[], offset);
  const propertyIds = [...new Set(page.rows.map((r) => r.property_id).filter((id): id is string => Boolean(id)))];
  const [agencies, people, props] = await Promise.all([
    names(db, "organizations", page.rows.map((r) => r.organization_id)),
    names(db, "profiles", page.rows.map((r) => r.deleted_by)),
    propertyIds.length ? db.from("properties").select("id,reference,title").in("id", propertyIds) : Promise.resolve({ data: [] as { id: string; reference: string | null; title: string | null }[] }),
  ]);
  const properties = new Map((props.data ?? []).map((p) => [p.id, `${p.reference ?? ""} ${p.title ?? ""}`.trim()]));
  return { rows: page.rows.map((row) => toDeletedLead(row, { agencies, people, properties })), next: page.next, ...shell };
}

export async function mobilePlatformDeletedRestore(db: Db, input: { kind: DeletedKind; id: string; confirmed?: boolean | undefined }) {
  await assertPlatformAdmin(db);
  if (input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
  const text = DELETED_TEXT[input.kind];
  // Rândul trebuie să fie încă șters: o restabilire făcută între timp de altcineva se spune, nu se repetă.
  const still = input.kind === "properties" ? await db.from("properties").select("id").eq("id", input.id).not("deleted_at", "is", null).maybeSingle() : await db.from("leads").select("id").eq("id", input.id).not("deleted_at", "is", null).maybeSingle();
  if (still.error) throw still.error;
  if (!still.data) return { done: false, message: `${text.gone} Nu s-a schimbat nimic acum.` };
  // Aceleași funcții ale bazei de date ca butonul „Restabilește” de pe site; ele verifică încă o dată rolul.
  const { error } = input.kind === "properties" ? await db.rpc("restore_property" as never, { _id: input.id } as never) : await db.rpc("restore_lead", { _id: input.id });
  if (error) return refusal(new Error(error.message));
  return { done: true, message: text.restored };
}

/* ------------------------------------ Date de test ------------------------------------ */

export async function mobilePlatformQa(db: Db, base: string) {
  await assertPlatformAdmin(db);
  const { qaStatusCore } = await import("@/lib/qa-actions.server");
  return toMobileQa(await qaStatusCore(), base);
}

export async function mobilePlatformQaAct(db: Db, userId: string, base: string, input: { action: "reset" | "purge"; confirmed?: boolean | undefined; typed?: string | undefined }) {
  await assertPlatformAdmin(db);
  if (input.confirmed !== true) throw apiError(400, CONFIRM_FIRST);
  if (input.action === "purge" && !qaTypedOk(input.typed)) throw apiError(400, QA_TYPE_FIRST);
  const qa = await import("@/lib/qa-actions.server");
  const before = await qa.qaStatusCore();
  if (!before.organization) throw apiError(404, QA_GONE);
  try {
    if (input.action === "reset") {
      // Fără conturi demo, resetarea le-ar crea cu parole pe care aplicația nu le arată: întâi popularea de pe site.
      if ((before.counts?.users ?? before.users.length) === 0) throw apiError(409, QA_NO_ACCOUNTS);
      const result = await qa.seedQaDemoCore(userId, "reset");
      return { done: true, message: QA_RESET_DONE, note: result.credentials.some((c) => c.created) ? QA_NEW_ACCOUNT : null, qa: toMobileQa(await qa.qaStatusCore(), base) };
    }
    const result = await qa.purgeQaDemoCore(userId);
    return { done: true, message: qaPurged(result.organizationName, result.deletedUsers), note: null, qa: toMobileQa(await qa.qaStatusCore(), base) };
  } catch (problem) {
    return refusal(problem);
  }
}
