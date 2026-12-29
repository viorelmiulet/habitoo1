// Agenți, Setări agenție și Tichete pentru aplicația de telefon. Fiecare operație verifică agenția activă și apoi cheamă
// nucleele paginilor de pe site (`agency-team.server.ts`, `support.server.ts`) sau scrie prin clientul celui care cere,
// ca drepturile din baza de date să decidă. Un agent fără drept primește refuzul site-ului, nu date.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { agencyIdentityForm, agencyIdentityPatch, agencyIdentityRefusal } from "@/lib/agency-settings";
import { memberPermissions } from "@/lib/agency-team";
import type { TeamContext } from "@/lib/agency-team.server";
import { apiError } from "@/lib/api-route";
import { assertMobileOrgActive } from "@/lib/mobile-api.server";
import {
  changedColumns,
  MOBILE_SETTINGS_ADMIN_ONLY,
  MOBILE_SETTINGS_FAILED,
  MOBILE_SETTINGS_LOGO_BAD,
  MOBILE_SETTINGS_SAVED,
  MOBILE_SETTINGS_UNCHANGED,
  MOBILE_TEAM_ADMIN_ONLY,
  MOBILE_TEAM_INVITED,
  MOBILE_TEAM_MEMBER_GONE,
  MOBILE_TEAM_NO_TOGGLE,
  MOBILE_TEAM_STATUS_SAVED,
  MOBILE_TICKET_REPLIED,
  MOBILE_TICKET_SENT,
  settingsFormWith,
  toMobileAgencySettings,
  toMobileTeam,
  toMobileTeamMember,
  toMobileTicket,
  toMobileTickets,
  type SeriesRow,
  type SettingsValues,
  type TeamNumbers,
} from "@/lib/mobile-admin";
import { saidStatus } from "@/lib/said-refusal";
import { AGENCY_LOGO_BUCKET, agencyLogoPath } from "@/lib/storage";
import { SUPPORT_LIMITS, type SupportCategory } from "@/lib/support";
import type { SupportContext } from "@/lib/support.server";
import { inviteAgentSchema } from "@/lib/user-profile";

type Db = SupabaseClient<Database>;

/**
 * Refuzul spus de CRM ajunge la agent cu propoziția lui; orice altă eroare rămâne eroare de server, fără text tehnic.
 * Refuzul paginii „Agenți” pentru cine nu e administrator se spune ca pe pagina de pe site.
 */
function pass(problem: unknown): never {
  const status = saidStatus(problem);
  if (status !== null && problem instanceof Error) throw apiError(status, status === 403 && problem.message.startsWith("Acces refuzat") ? MOBILE_TEAM_ADMIN_ONLY : problem.message);
  throw problem;
}

const teamContext = (db: Db, userId: string) => ({ supabase: db, userId }) as unknown as TeamContext;
const supportContext = (db: Db, userId: string) => ({ supabase: db, userId }) as unknown as SupportContext;

/* ---------------------------------- Agenți ---------------------------------- */

export async function mobileTeam(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const { teamOverviewCore } = await import("@/lib/agency-team.server");
  return toMobileTeam(await teamOverviewCore(teamContext(db, userId)).catch(pass), userId);
}

/** Numerele portofoliului de pe fișa agentului, citite cu drepturile celui care cere. */
async function memberNumbers(db: Db, organizationId: string, memberId: string): Promise<TeamNumbers> {
  const count = async (statuses: string[] | null) => {
    let query = db.from("properties").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("assigned_to", memberId).is("deleted_at", null);
    if (statuses) query = query.in("status", statuses as never);
    const { count: total, error } = await query;
    if (error) throw error;
    return total ?? 0;
  };
  const [active, closed, total] = await Promise.all([count(["active", "reserved", "negotiation"]), count(["sold", "rented"]), count(null)]);
  return { active, closed, total };
}

export async function mobileTeamMember(db: Db, userId: string, input: { id: string }) {
  await assertMobileOrgActive(userId);
  const { teamOverviewCore } = await import("@/lib/agency-team.server");
  const overview = await teamOverviewCore(teamContext(db, userId)).catch(pass);
  if (!overview.members.some((member) => member.id === input.id)) throw apiError(404, MOBILE_TEAM_MEMBER_GONE);
  const member = toMobileTeamMember(overview, input.id, userId, await memberNumbers(db, overview.organizationId, input.id));
  if (!member) throw apiError(404, MOBILE_TEAM_MEMBER_GONE);
  return member;
}

export async function mobileTeamSetActive(db: Db, userId: string, input: { id: string; active: boolean }) {
  await assertMobileOrgActive(userId);
  const team = await import("@/lib/agency-team.server");
  const before = await team.teamOverviewCore(teamContext(db, userId)).catch(pass);
  const target = before.members.find((member) => member.id === input.id);
  if (!target) throw apiError(404, MOBILE_TEAM_MEMBER_GONE);
  // Aceeași regulă ca butonul de pe site: propriul cont și conturile fără rol de agent nu au această acțiune.
  if (!memberPermissions(target, userId).canToggle) throw apiError(409, target.id === userId ? "Nu îți poți dezactiva propriul cont." : MOBILE_TEAM_NO_TOGGLE);
  // Deja în starea cerută (o apăsare repetată): nimic de scris.
  const overview = target.is_active === input.active ? before : await team.setAgentActiveCore(teamContext(db, userId), { userId: input.id, isActive: input.active }).catch(pass);
  const member = toMobileTeamMember(overview, input.id, userId, await memberNumbers(db, overview.organizationId, input.id));
  if (!member) throw apiError(404, MOBILE_TEAM_MEMBER_GONE);
  return { member, message: MOBILE_TEAM_STATUS_SAVED };
}

export async function mobileTeamInvite(db: Db, userId: string, input: { requestId: string; name: string; email: string; phone: string }) {
  await assertMobileOrgActive(userId);
  const parsed = inviteAgentSchema.safeParse({ email: input.email, full_name: input.name, phone: input.phone });
  if (!parsed.success) throw apiError(422, parsed.error.issues[0]?.message ?? "Datele agentului nu sunt valide.");
  const { inviteAgentCore } = await import("@/lib/agency-team.server");
  const { repeated } = await inviteAgentCore(teamContext(db, userId), parsed.data, input.requestId).catch(pass);
  return { message: MOBILE_TEAM_INVITED, repeated };
}

/* ------------------------------- Setări agenție ------------------------------ */

const ORG_COLUMNS = "id,name,city,postal_code,phone,email,legal_representative,legal_representative_title,public_description,cui,company_vat_payer,registered_seat,registered_address,county,plan,logo_path" as const;

/** Agenția celui care cere și dreptul lui de administrator; un agent este refuzat înainte de orice citire. */
async function settingsScope(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const [{ data: orgId }, { data: admin }] = await Promise.all([db.rpc("current_org"), db.rpc("is_org_admin")]);
  if (admin !== true || !orgId) throw apiError(403, MOBILE_SETTINGS_ADMIN_ONLY);
  return orgId;
}

async function readSettings(db: Db, orgId: string) {
  const [org, series] = await Promise.all([
    db.from("organizations").select(ORG_COLUMNS).eq("id", orgId).maybeSingle(),
    db.from("contract_number_series").select("kind,series,next_number"),
  ]);
  if (org.error) throw org.error;
  if (!org.data) throw apiError(403, MOBILE_SETTINGS_ADMIN_ONLY);
  if (series.error) throw series.error;
  return { org: org.data, series: (series.data ?? []) as SeriesRow[] };
}

async function settingsAnswer(db: Db, orgId: string) {
  const { org, series } = await readSettings(db, orgId);
  let logoUrl: string | null = null;
  if (org.logo_path) {
    const { data } = await db.storage.from(AGENCY_LOGO_BUCKET).createSignedUrl(org.logo_path, 3600);
    logoUrl = data?.signedUrl ?? null;
  }
  return toMobileAgencySettings({ org, series, logoUrl, canEdit: true });
}

export async function mobileAgencySettings(db: Db, userId: string) {
  return settingsAnswer(db, await settingsScope(db, userId));
}

/** Adresa la care telefonul trimite sigla; calea este cea folosită și de site. */
export async function mobileAgencyLogoStart(db: Db, userId: string) {
  const orgId = await settingsScope(db, userId);
  const path = agencyLogoPath(orgId, "image/jpeg");
  const { data, error } = await db.storage.from(AGENCY_LOGO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw apiError(403, MOBILE_SETTINGS_ADMIN_ONLY);
  return { path, uploadUrl: data.signedUrl };
}

/** Refuzul scris în română de funcția din baza de date; orice altceva primește textul general. */
function databaseSentence(problem: { code?: string; message?: string } | null): string {
  return problem && (problem.code === "P0001" || problem.code === "42501") && problem.message ? problem.message : MOBILE_SETTINGS_FAILED;
}

export async function mobileAgencySettingsSave(
  db: Db,
  userId: string,
  input: { values?: SettingsValues | undefined; series?: { kind: string; series: string; nextNumber: number }[] | undefined; logoPath?: string | undefined },
) {
  const orgId = await settingsScope(db, userId);
  const { org, series } = await readSettings(db, orgId);
  const current = agencyIdentityForm(org);
  const next = settingsFormWith(current, input.values);
  const refusal = agencyIdentityRefusal(next);
  if (refusal) throw apiError(422, refusal);

  let logoPath: string | null = null;
  if (input.logoPath && input.logoPath !== org.logo_path) {
    const name = input.logoPath.startsWith(`${orgId}/`) ? input.logoPath.slice(orgId.length + 1) : "";
    if (!/^logo-\d+\.jpg$/.test(name)) throw apiError(422, MOBILE_SETTINGS_LOGO_BAD);
    const { data: files } = await db.storage.from(AGENCY_LOGO_BUCKET).list(orgId, { search: name });
    if (!(files ?? []).some((file) => file.name === name)) throw apiError(422, MOBILE_SETTINGS_LOGO_BAD);
    logoPath = input.logoPath;
  }

  // Seriile întâi: funcția din baza de date le poate refuza (număr deja folosit), iar atunci nu se scrie nimic altceva.
  let changed = false;
  for (const row of input.series ?? []) {
    const saved = series.find((value) => value.kind === row.kind);
    const text = row.series.trim();
    if (/[\x00-\x1f\x7f]/.test(text) || text.length > 20) throw apiError(422, "Seria trebuie să aibă maximum 20 de caractere, fără caractere de control.");
    if ((saved?.series ?? "") === text && (saved?.next_number ?? 1) === row.nextNumber) continue;
    const { error } = await db.rpc("save_contract_number_series", { _kind: row.kind, _series: text, _next_number: row.nextNumber });
    if (error) throw apiError(error.code === "42501" ? 403 : 422, databaseSentence(error));
    changed = true;
  }

  const patch = { ...changedColumns(agencyIdentityPatch(current), agencyIdentityPatch(next)), ...(logoPath ? { logo_path: logoPath } : {}) };
  if (Object.keys(patch).length > 0) {
    const { data, error } = await db.from("organizations").update(patch).eq("id", orgId).select("id");
    if (error) throw apiError(error.code === "42501" ? 403 : 422, databaseSentence(error));
    if ((data ?? []).length === 0) throw apiError(403, MOBILE_SETTINGS_ADMIN_ONLY);
    changed = true;
    if (logoPath && org.logo_path && org.logo_path !== logoPath) await db.storage.from(AGENCY_LOGO_BUCKET).remove([org.logo_path]);
  }
  return { settings: await settingsAnswer(db, orgId), message: changed ? MOBILE_SETTINGS_SAVED : MOBILE_SETTINGS_UNCHANGED };
}

/* ---------------------------------- Tichete ---------------------------------- */

export async function mobileTickets(db: Db, userId: string) {
  await assertMobileOrgActive(userId);
  const { listMyTicketsCore } = await import("@/lib/support.server");
  return toMobileTickets(await listMyTicketsCore(supportContext(db, userId)).catch(pass));
}

export async function mobileTicket(db: Db, userId: string, input: { id: string }) {
  await assertMobileOrgActive(userId);
  const { getTicketCore } = await import("@/lib/support.server");
  return toMobileTicket(await getTicketCore(supportContext(db, userId), { ticketId: input.id }).catch(pass));
}

export async function mobileTicketImageStart(db: Db, userId: string, input: { ticketId: string; messageId: string; index: number }) {
  await assertMobileOrgActive(userId);
  const { startTicketImageCore } = await import("@/lib/support.server");
  return startTicketImageCore(supportContext(db, userId), input).catch(pass);
}

export async function mobileTicketCreate(db: Db, userId: string, input: { requestId: string; subject: string; body: string; category: SupportCategory; images?: number | undefined }) {
  await assertMobileOrgActive(userId);
  const subject = input.subject.trim();
  const body = input.body.trim();
  // Aceleași limite și aceleași propoziții ca formularul de pe site.
  if (subject.length < SUPPORT_LIMITS.subjectMin) throw apiError(422, "Adaugă un subiect (minim 4 caractere).");
  if (subject.length > SUPPORT_LIMITS.subjectMax) throw apiError(422, "Subiectul este prea lung (maximum 160 de caractere).");
  if (body.length < SUPPORT_LIMITS.bodyMin) throw apiError(422, "Descrie problema în câteva cuvinte (minim 10 caractere).");
  if (body.length > SUPPORT_LIMITS.bodyMax) throw apiError(422, "Mesajul este prea lung (maximum 5000 de caractere).");
  const { createTicketCore } = await import("@/lib/support.server");
  const answer = await createTicketCore(supportContext(db, userId), { subject, body, category: input.category, contextPath: "aplicația de telefon" }, { id: input.requestId, images: input.images ?? 0 }).catch(pass);
  return { id: answer.ticketId, message: MOBILE_TICKET_SENT, repeated: answer.repeated };
}

export async function mobileTicketReply(db: Db, userId: string, input: { id: string; requestId: string; body: string; images?: number | undefined }) {
  await assertMobileOrgActive(userId);
  const body = input.body.trim();
  if (body.length < SUPPORT_LIMITS.replyMin) throw apiError(422, "Scrie un mesaj înainte de a trimite.");
  if (body.length > SUPPORT_LIMITS.bodyMax) throw apiError(422, "Mesajul este prea lung (maximum 5000 de caractere).");
  const support = await import("@/lib/support.server");
  const context = supportContext(db, userId);
  const answer = await support.replyTicketCore(context, { ticketId: input.id, body }, { id: input.requestId, images: input.images ?? 0 }).catch(pass);
  return { ticket: toMobileTicket(await support.getTicketCore(context, { ticketId: input.id }).catch(pass)), message: MOBILE_TICKET_REPLIED, repeated: answer.repeated };
}
