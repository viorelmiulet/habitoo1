// SA1 — administratorul de platformă în aplicația de telefon: fișa completă a agenției și a utilizatorului, ștergerile,
// „Stare agenții”, „Jurnal audit”, „Elemente șterse” și „Date de test”. Reguli pure, fără server: ce rânduri, ce cuvinte
// și ce întrebări primește telefonul, luate din paginile SuperAdmin de pe site. Telefonul nu compune și nu calculează
// nimic. Nicio cheie, parolă sau token nu trece pe aici.
import type { Tables } from "@/integrations/supabase/types";
import type { DeletionPreview } from "@/lib/account-deletion.functions";
import { AGENCY_DETAIL_SECTIONS } from "@/lib/agency-details";
import type { AiCreditUsage } from "@/lib/ai/credits/credits";
import type { ImpersonationRow } from "@/lib/impersonation.functions";
import { leadStageLabels, propertyStatusLabels, roleLabels } from "@/lib/labels";
import { displayLocality } from "@/lib/locality-name";
import { phonePageUrl } from "@/lib/mobile-links";
import { toMobileUser } from "@/lib/mobile-platform-admin";
import { isPartnerApiSandboxAgency } from "@/lib/partner-api/sandbox-identity";
import { PLAN_LABELS, normalizePlan, planAgentLimit, seatLimitLabel } from "@/lib/plans";
import { PORTAL_CONNECTION_LABEL, portalDisplayName, portalDisplayStatus, type PortalId } from "@/lib/portals/registry";
import type { QaStatus } from "@/lib/qa-seed.server";
import {
  REVIEW_DEMO_BADGE,
  REVIEW_DEMO_PARTNER_BADGE,
  REVIEW_DEMO_PARTNER_EXPLAIN,
  REVIEW_DEMO_RESET_EXPLAIN,
  REVIEW_DEMO_RESET_LABEL,
  REVIEW_DEMO_RESET_QUESTION,
} from "@/lib/review-demo";
import { subscriptionSummary } from "@/lib/subscription";
import { agencyHistoryDetails, agencyHistoryLabel } from "@/lib/superadmin-agency-history";
import type { AgencyOverview } from "@/lib/superadmin-agency-overview.functions";
import { ORG_STATUS_LABELS, agencyStateTotals, orgStatusBadge, userStatusBadge, type StatusTone } from "@/lib/superadmin-status";
import type { PlatformUser, PlatformUsersOverview } from "@/lib/superadmin-users.functions";
import { formatDeletionJobError, groupDeletionDestinations, hasAssignedData, organizationDeletionBlock } from "@/lib/user-deletion";

type Tone = "waiting" | "good" | "bad" | "quiet";
type Badge = { label: string; tone: Tone };
type Ask = { question: string; warning: string | null; confirm: string; busy: string };
type Org = Tables<"organizations">;

export const CONTROL_PAGE = 30;
export const CONFIRM_FIRST = "Confirmă întâi acțiunea.";
export const CHECK_FIELDS = "Verifică câmpurile.";

const TONE: Record<StatusTone, Tone> = { success: "good", warning: "waiting", danger: "bad", neutral: "quiet", primary: "waiting" };
const badge = (b: { label: string; tone: StatusTone }): Badge => ({ label: b.label, tone: TONE[b.tone] ?? "quiet" });
const ask = (question: string, warning: string | null, confirm: string, busy: string): Ask => ({ question, warning, confirm, busy });

const DAY = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeZone: "Europe/Bucharest" });
const DAY_TIME = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
function when(value: string | null | undefined, format: Intl.DateTimeFormat): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : format.format(date);
}
const day = (value: string | null | undefined) => when(value, DAY);
const dayTime = (value: string | null | undefined) => when(value, DAY_TIME);
const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
};
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const number = (value: number) => new Intl.NumberFormat("ro-RO").format(value);
const line = (label: string, value: string | null | undefined) => ({ label, value: clean(value) ?? "—" });

/** O pagină dintr-o listă ținută în memorie. */
export function slicePage<T>(rows: readonly T[], offset: number, limit: number = CONTROL_PAGE): { rows: T[]; next: number | null } {
  return { rows: rows.slice(offset, offset + limit), next: offset + limit < rows.length ? offset + limit : null };
}

/* --------------------------------- Fișa agenției --------------------------------- */

export const AGENCY_APPROVED = "Agenția a fost aprobată și are acces în aplicație.";
export const AGENCY_NO_TERM = "Agenția rămâne fără termen (acces nelimitat).";
export const AGENCY_ARCHIVED = "Agenția a fost arhivată.";
export const AGENCY_UNARCHIVED = "Agenția a fost reactivată.";
export const AGENCY_HIDDEN = "Agenția a fost ascunsă din lista publică.";
export const AGENCY_SHOWN = "Agenția nu mai este ascunsă din lista publică.";
export const AGENCY_AI_ON = "Funcțiile AI au fost activate pentru agenție.";
export const AGENCY_AI_OFF = "Funcțiile AI au fost dezactivate pentru agenție.";
export const AGENCY_CREDITS_SAVED = "Creditele bonus au fost salvate.";
export const AGENCY_DETAILS_SAVED = "Datele agenției au fost salvate.";
export const AGENCY_DETAILS_SAME = "Nicio modificare.";
export const AGENCY_DELETE_UNCHECKED = "Ștergerea nu poate fi verificată acum. Încearcă din nou.";
export const AGENCY_SITE_NOTE = "Pe site rămân importul de proprietăți din fișier, conexiunea IMMOFLUX (cere tokenul API al agenției) și schimbarea logo-ului.";
export const AGENCY_DEMO_NOTE =
  "Agenție demonstrativă pentru verificarea din magazinele de aplicații: date inventate, fără publicare pe portaluri, mesaje către clienți, feeduri sau pagini publice. În Colaborare lucrează numai cu agenția ei pereche, „Agenția Model (demo)”.";
export const CREDITS_MAX = 1_000_000;

/** Acțiunile cu întrebare ale fișei de agenție: serverul le face numai cu `confirmed`. */
export const AGENCY_CONFIRMED_ACTIONS = ["approve", "no_term", "archive", "unarchive", "hide_public", "show_public", "ai_on", "ai_off", "demo_reset"] as const;

const FIELD_MAX: Record<string, number> = { name: 200, legal_name: 200, cui: 12, trade_registry_number: 50, email: 255, phone: 40, city: 120, postal_code: 6, material_phone: 40, material_email: 255, material_website: 300, material_address: 300 };
const fieldKind = (key: string) => (key.endsWith("email") ? "email" : key.endsWith("phone") ? "phone" : "text");

export type AgencyMember = Pick<PlatformUser, "id" | "full_name" | "roles" | "is_active">;
export type AgencyPortalRow = { portal: string; activated: boolean | null; last_sync_status: string | null; last_sync_error: string | null };
export type AgencyCardParts = {
  members: readonly AgencyMember[] | null;
  portals: readonly AgencyPortalRow[] | null;
  activity: readonly { action: string; created_at: string }[] | null;
  credits: Pick<AiCreditUsage, "used" | "limit" | "bonus"> | null;
  /** Agențiile care au un cont de superadmin; `null` când nu au putut fi citite. */
  superadminOrgIds: readonly string[] | null;
  actorOrgId: string | null;
};

const roles = (list: readonly string[]) => (list.length ? list.map((r) => roleLabels[r] ?? r).join(", ") : "Fără rol");

export function toAgencyCard(org: Org, parts: AgencyCardParts, base: string) {
  const sandbox = isPartnerApiSandboxAgency(org.id);
  const archived = Boolean(org.archived_at);
  const members = parts.members ?? [];
  const block = sandbox ? null : parts.superadminOrgIds === null ? AGENCY_DELETE_UNCHECKED : organizationDeletionBlock(org.id, parts.actorOrgId, [...parts.superadminOrgIds]);
  const values = org as unknown as Record<string, unknown>;
  return {
    id: org.id,
    name: org.name,
    marks: [...(org.review_demo ? [org.review_demo_partner_of ? REVIEW_DEMO_PARTNER_BADGE : REVIEW_DEMO_BADGE] : []), ...(org.ai_enabled ? ["AI"] : [])],
    team: {
      note: parts.members === null ? "Echipa nu a putut fi citită." : members.length === 0 ? "Niciun membru." : `${members.length} membri`,
      members: members.map((m) => ({ id: m.id, name: m.full_name, role: roles(m.roles), state: badge(userStatusBadge(m.is_active)) })),
    },
    portals: {
      note: parts.portals === null ? "Portalurile nu au putut fi citite." : parts.portals.length === 0 ? "Niciun portal conectat." : "Doar starea conexiunii; datele de acces nu sunt afișate.",
      rows: (parts.portals ?? [])
        .map((p) => ({ name: portalDisplayName(p.portal as PortalId), state: badge(PORTAL_CONNECTION_LABEL[portalDisplayStatus({ activated: p.activated === true, configured: true, lastError: p.last_sync_error, lastSyncStatus: p.last_sync_status })]) }))
        .sort((a, b) => a.name.localeCompare(b.name, "ro")),
    },
    activity: (parts.activity ?? []).map((a) => ({ label: a.action, when: dayTime(a.created_at) ?? "—" })),
    switches: [
      {
        id: "public",
        label: "Ascunde din lista publică",
        detail: "Agențiile active sau în probă apar automat în lista agențiilor partenere (doar nume și logo).",
        on: org.public_hidden_by_admin === true,
        ask: org.public_hidden_by_admin
          ? ask(`Afișezi din nou „${org.name}”?`, "Agenția va reapărea dacă este activă sau în probă.", "Nu mai ascunde", "Se salvează…")
          : ask(`Ascunzi „${org.name}” din lista publică?`, "Numele și logo-ul agenției nu vor mai apărea în lista agențiilor partenere.", "Ascunde", "Se salvează…"),
      },
      {
        id: "ai",
        label: "Funcții AI activate",
        detail: "Când e activat, toți agenții agenției pot folosi funcțiile AI. Managerii nu pot schimba această setare.",
        on: org.ai_enabled === true,
        ask: org.ai_enabled
          ? ask("Dezactivezi funcțiile AI?", `Funcțiile AI vor fi blocate pentru toți utilizatorii din ${org.name}.`, "Dezactivează", "Se salvează…")
          : ask("Activezi funcțiile AI?", `Toți agenții din ${org.name} vor putea folosi funcțiile AI.`, "Activează", "Se salvează…"),
      },
    ],
    credits: {
      label: "Credite AI bonus (lunar, peste plan)",
      usage: parts.credits ? `Luna aceasta: ${parts.credits.used}/${parts.credits.limit} credite folosite.` : null,
      value: parts.credits?.bonus ?? org.ai_bonus_credits ?? 0,
      max: CREDITS_MAX,
      save: "Salvează",
      busy: "Se salvează…",
    },
    actions: [
      ...(org.status === "pending_approval" && !archived ? [{ id: "approve", label: "Aprobă", danger: false, ask: ask(`Aprobi agenția „${org.name}”?`, "Agenția primește acces în aplicație.", "Aprobă agenția", "Se aprobă…"), refusal: null }] : []),
      ...(org.subscription_term && !archived
        ? [{ id: "no_term", label: "Fără termen (nelimitat)", danger: false, ask: ask(`Lași agenția „${org.name}” fără termen?`, "Agenția rămâne cu acces nelimitat, fără dată de expirare.", "Salvează", "Se salvează…"), refusal: null }]
        : []),
      ...(org.review_demo && !org.review_demo_partner_of ? [{ id: "demo_reset", label: REVIEW_DEMO_RESET_LABEL, danger: false, ask: ask(REVIEW_DEMO_RESET_QUESTION, REVIEW_DEMO_RESET_EXPLAIN, REVIEW_DEMO_RESET_LABEL, "Se refac datele…"), refusal: null }] : []),
      ...(sandbox
        ? []
        : archived
          ? [{ id: "unarchive", label: "Reactivează", danger: false, ask: ask(`Reactivezi agenția „${org.name}”?`, "Agenția reapare în liste, iar membrii ei pot intra din nou în aplicație.", "Reactivează agenția", "Se reactivează…"), refusal: null }]
          : [
              {
                id: "archive",
                label: "Arhivează",
                danger: true,
                ask: ask(`Arhivezi „${org.name}”?`, "Datele agenției (proprietăți, utilizatori, lead-uri) NU se șterg. Agenția dispare din listele normale și membrii ei nu mai pot accesa aplicația până la reactivare.", "Arhivează agenția", "Se arhivează…"),
                refusal: null,
              },
            ]),
    ],
    form: {
      title: `Editează datele — ${org.name}`,
      note: "Fiecare modificare se înregistrează în jurnalul de audit.",
      sections: AGENCY_DETAIL_SECTIONS.map((s) => ({
        title: s.section,
        fields: s.items.map((f) => ({ key: f.key, label: f.label, value: String(values[f.key] ?? ""), hint: f.placeholder ?? null, kind: fieldKind(f.key), max: FIELD_MAX[f.key] ?? 300, choices: [] as { value: string; label: string }[] })),
      })),
      save: "Salvează",
      busy: "Se salvează…",
    },
    deletion: sandbox ? null : { label: "Șterge agenția", refusal: block },
    demo: org.review_demo
      ? { note: org.review_demo_partner_of ? REVIEW_DEMO_PARTNER_EXPLAIN : AGENCY_DEMO_NOTE, partnerId: org.review_demo_partner_of ?? null, partnerLabel: org.review_demo_partner_of ? "Deschide agenția demonstrativă" : null }
      : null,
    site: [{ label: "Deschide agenția pe site", note: AGENCY_SITE_NOTE, url: phonePageUrl(base, `/superadmin/agencies/${org.id}`) }],
  };
}

/** Valorile unui formular de agenție, pe toate cheile lui: ce lipsește este gol. */
export function agencyFormValues(values: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of AGENCY_DETAIL_SECTIONS) for (const field of section.items) out[field.key] = values?.[field.key] ?? "";
  return out;
}

/* -------------------------------- Fișa utilizatorului -------------------------------- */

export const USER_PROFILE_HIDDEN = "Profilul public a fost ascuns.";
export const USER_PROFILE_SHOWN = "Profilul public este din nou vizibil.";
export const USER_SAVED = "Contul a fost actualizat.";
export const USER_ACCESS_SENT = "Cererea a fost trimisă. Utilizatorul o vede în aplicație.";
export const USER_ACCESS_SENT_EMAIL = "Cererea a fost trimisă. Utilizatorul a primit notificare în aplicație și pe email.";
export const USER_ACCESS_PENDING = "Cerere trimisă, în așteptarea acordului utilizatorului.";
export const USER_ACCESS_UNREAD = "Starea cererilor de acces nu a putut fi citită.";
export const USER_ACCESS_NOTE = "Utilizatorul trebuie să aprobe explicit. Accesul durează 24 de ore de la aprobare, iar cererea expiră în 48 de ore dacă nu primește răspuns.";
export const USER_ACCESS_SITE_NOTE = "Intrarea în contul utilizatorului se face pe site, unde banda de sus arată tot timpul în contul cui lucrezi.";
export const USER_ACCESS_REASON_SHORT = "Motivul trebuie să aibă cel puțin 10 caractere.";
export const USER_ACCESS_REASON_LONG = "Motivul poate avea cel mult 500 de caractere.";
export const USER_ACCESS_SUPERADMIN = "Accesul temporar nu se cere pentru un cont de superadmin.";
export const USER_REASSIGN_NOTE = "Mută tot ce este asignat utilizatorului (proprietăți, lead-uri, activități, cereri, contacte, obiective) către un coleg din aceeași agenție. Nu se șterge nimeni.";
export const USER_REASSIGN_EMPTY = "Agenția nu are alt membru care să preia datele.";
export const USER_REASSIGN_OTHER = "Alege un coleg din aceeași agenție.";
export const USER_DELETE_SUPERADMIN = "Un cont de superadmin nu poate fi șters.";
export const USER_DELETE_SELF = "Nu îți poți șterge propriul cont.";
export const ACCESS_REASON_MIN = 10;
export const ACCESS_REASON_MAX = 500;

const workloadLabels: Record<string, string> = { properties: "proprietăți", leads: "lead-uri", activities: "activități", requests: "cereri", contacts: "contacte", goals: "obiective" };
/** „Realocare finalizată: 3 proprietăți, 2 lead-uri.”, ca pe site. */
export function reassignDone(moved: Record<string, number>): string {
  const parts = Object.entries(moved).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${n} ${workloadLabels[k] ?? k}`);
  return `Realocare finalizată: ${parts.length ? parts.join(", ") : "nimic asignat"}.`;
}

/** Colegii activi sau nu din aceeași agenție, ca în fereastra „Mută proprietățile” de pe site. */
export function userColleagues<T extends Pick<PlatformUser, "id" | "organization_id" | "full_name">>(user: Pick<PlatformUser, "id" | "organization_id">, users: readonly T[]): T[] {
  if (!user.organization_id) return [];
  return users.filter((u) => u.id !== user.id && u.organization_id === user.organization_id).sort((a, b) => a.full_name.localeCompare(b.full_name, "ro"));
}

export type UserAccess = Pick<ImpersonationRow, "id" | "target_user_id" | "status" | "expires_at">;
/** Cererea de acces a administratorului pentru acest cont: aprobată și neexpirată, în așteptare sau niciuna. */
export function accessState(requests: readonly UserAccess[] | null, userId: string, now: number = Date.now()): { kind: "unread" | "none" | "pending" } | { kind: "live"; until: string } {
  if (requests === null) return { kind: "unread" };
  const live = requests.find((r) => r.target_user_id === userId && r.status === "approved" && new Date(r.expires_at).getTime() > now);
  if (live) return { kind: "live", until: live.expires_at };
  return { kind: requests.some((r) => r.target_user_id === userId && r.status === "pending") ? "pending" : "none" };
}

export type UserCardParts = { users: readonly PlatformUser[]; organizations: PlatformUsersOverview["organizations"]; properties: number | null; requests: readonly UserAccess[] | null };

export function toUserCard(u: PlatformUser, parts: UserCardParts, actorId: string, base: string, now: number = Date.now()) {
  const isSuper = u.roles.includes("superadmin");
  const agency = clean(u.organization_name) ?? "Fără agenție";
  const url = phonePageUrl(base, `/superadmin/users/${u.id}`);
  const access = accessState(parts.requests, u.id, now);
  const status = userStatusBadge(u.is_active);
  return {
    user: toMobileUser(u, actorId),
    agencyId: u.organization_id,
    sections: [
      { title: "Profil", lines: [line("Nume", u.full_name), line("Email", u.email), line("Telefon", u.phone), line("Funcție", u.job_title)] },
      { title: "Agenție și rol", lines: [line("Agenție", agency), line("Rol", u.roles.map((r) => roleLabels[r] ?? r).join(", "))] },
      { title: "Securitate", lines: [line("Ultima autentificare", dayTime(u.last_sign_in_at) ?? "Niciodată"), line("Stare cont", status.label), line("Cont creat", day(u.created_at))] },
    ],
    figures: [{ label: "Proprietăți asignate", value: parts.properties === null ? "–" : number(parts.properties) }],
    switches: [{ id: "profile", label: "Ascunde profilul public", detail: "Numele și poza agentului nu apar pe site; pe oferte apare agenția.", on: u.public_profile_hidden, ask: null as Ask | null }],
    access: isSuper
      ? null
      : {
          note: USER_ACCESS_NOTE,
          state: access.kind === "live" ? `Acces aprobat de utilizator până la ${dayTime(access.until) ?? "–"}.` : access.kind === "pending" ? USER_ACCESS_PENDING : access.kind === "unread" ? USER_ACCESS_UNREAD : null,
          request:
            access.kind === "none"
              ? {
                  ...ask(`Ceri acces temporar la contul „${u.full_name}” (${agency})?`, null, "Trimite cererea", "Se trimite…"),
                  label: "Acces temporar",
                  reasonLabel: "Motivul accesului",
                  reasonHint: "Minim 10 caractere. Motivul este vizibil utilizatorului și rămâne în jurnalul de audit.",
                  reasonMin: ACCESS_REASON_MIN,
                  reasonMax: ACCESS_REASON_MAX,
                }
              : null,
          site: access.kind === "live" ? { label: "Intră în cont pe site", note: USER_ACCESS_SITE_NOTE, url } : null,
        },
    reassign: u.organization_id
      ? {
          label: "Mută proprietățile",
          note: USER_REASSIGN_NOTE,
          empty: USER_REASSIGN_EMPTY,
          colleagues: userColleagues(u, parts.users).map((c) => ({ id: c.id, name: c.full_name, ask: ask(`Muți tot ce are asignat „${u.full_name}” către „${c.full_name}”?`, USER_REASSIGN_NOTE, "Realocă", "Se realocă…") })),
        }
      : null,
    form: {
      title: "Editează contul",
      note: "Modificările se aplică imediat și se înregistrează în jurnalul de audit.",
      sections: [
        {
          title: "Cont",
          fields: [
            { key: "full_name", label: "Nume complet", value: u.full_name, hint: null, kind: "text", max: 200, choices: [] },
            { key: "email", label: "Email", value: u.email ?? "", hint: "Schimbarea emailului actualizează și datele de autentificare.", kind: "email", max: 255, choices: [] },
            { key: "phone", label: "Telefon", value: u.phone ?? "", hint: null, kind: "phone", max: 40, choices: [] },
            { key: "job_title", label: "Funcție", value: u.job_title ?? "", hint: null, kind: "text", max: 80, choices: [] },
          ],
        },
        ...(isSuper
          ? []
          : [
              {
                title: "Agenție și rol",
                fields: [
                  { key: "role", label: "Rol", value: u.roles.includes("agency_admin") ? "agency_admin" : "agent", hint: null, kind: "choice", max: 40, choices: [{ value: "agent", label: "Agent" }, { value: "agency_admin", label: "Admin agenție" }] },
                  {
                    key: "organizationId",
                    label: "Agenție",
                    value: u.organization_id ?? "none",
                    hint: "Mutarea nu duce cu ea datele asignate — realocă-le înainte, în agenția veche.",
                    kind: "choice",
                    max: 40,
                    choices: [{ value: "none", label: "Fără agenție" }, ...parts.organizations.map((o) => ({ value: o.id, label: o.name }))],
                  },
                ],
              },
            ]),
      ],
      save: "Salvează",
      busy: "Se salvează…",
    },
    deletion: { label: "Șterge utilizatorul", refusal: isSuper ? USER_DELETE_SUPERADMIN : u.id === actorId ? USER_DELETE_SELF : null },
    site: [{ label: "Deschide contul pe site", note: "Poza de profil se schimbă pe site, din „Editează”.", url }],
  };
}

/** Ce trimite formularul „Editează contul”, în forma funcției de pe site; rolul și agenția unui superadmin nu se ating. */
export function userPatch(u: Pick<PlatformUser, "id" | "roles" | "organization_id" | "full_name" | "email" | "phone" | "job_title">, values: Record<string, string> | undefined) {
  const text = (key: string, fallback: string | null) => (values && key in values ? (values[key] ?? "").trim() : (fallback ?? ""));
  const isSuper = u.roles.includes("superadmin");
  const org = text("organizationId", u.organization_id ?? "none");
  return {
    userId: u.id,
    full_name: text("full_name", u.full_name),
    email: text("email", u.email) || null,
    phone: text("phone", u.phone) || null,
    job_title: text("job_title", u.job_title) || null,
    role: isSuper ? null : text("role", u.roles.includes("agency_admin") ? "agency_admin" : "agent"),
    organizationId: isSuper ? u.organization_id : org === "none" || org === "" ? null : org,
  };
}

/* ------------------------------------ Ștergeri ------------------------------------ */

export const DELETION_WARNING = "Acțiunea nu poate fi anulată.";
export const DELETION_STARTED = "Ștergerea a pornit și rulează în fundal.";
export const DELETION_JOB_GONE = "Ștergerea nu a fost găsită.";
export const DELETION_CHOOSE = "Alege ce faci cu proprietățile și lead-urile.";

export type DeletionTarget = { kind: "user"; user: PlatformUser } | { kind: "organization"; id: string; name: string };

export function deletionRefusal(target: DeletionTarget, ctx: { actorId: string; actorOrgId: string | null; superadminOrgIds: readonly string[] }): string | null {
  if (target.kind === "user") return target.user.roles.includes("superadmin") ? USER_DELETE_SUPERADMIN : target.user.id === ctx.actorId ? USER_DELETE_SELF : null;
  return organizationDeletionBlock(target.id, ctx.actorOrgId, [...ctx.superadminOrgIds]);
}

export function toDeletionPlan(target: DeletionTarget, preview: DeletionPreview, users: readonly PlatformUser[], refusal: string | null) {
  const isUser = target.kind === "user";
  const id = isUser ? target.user.id : target.id;
  const name = isUser ? target.user.full_name : target.name;
  const w = preview.workload;
  const n = (key: string) => Number(w[key] ?? 0);
  const orgName = isUser ? (preview.organizationName ?? target.user.organization_name) : target.name;
  const sourceOrgId = isUser ? target.user.organization_id : target.id;
  const withdrawTotal = preview.withdrawals.reduce((sum, row) => sum + row.count, 0);
  const groups = groupDeletionDestinations([...users], isUser ? id : "", isUser ? undefined : id);
  const hasData = hasAssignedData(w);
  return {
    kind: target.kind as string,
    id,
    title: `${isUser ? "Șterge utilizatorul" : "Șterge agenția"} ${name}`,
    subtitle: isUser
      ? [orgName ?? "Fără agenție", target.user.roles.map((r) => roleLabels[r] ?? r).join(", ")].filter(Boolean).join(" · ")
      : "Se șterg membrii agenției și conturile lor, conexiunile la portaluri, cheile, documentele și setările.",
    chips: isUser
      ? [`${n("properties")} proprietăți`, `${n("leads")} lead-uri`, `${n("contacts")} contacte`, `${n("activities")} activități`]
      : [`${preview.members} membri`, `${n("properties")} proprietăți`, `${n("leads")} lead-uri`, `${preview.portalConnections} conexiuni portal`],
    refusal,
    hasData,
    question: "Ce faci cu proprietățile și lead-urile?",
    choices: hasData
      ? [
          { value: "reassign", label: "Realocă altui utilizator", lines: [] as string[] },
          {
            value: "delete",
            label: "Șterge definitiv datele",
            lines: [`Se șterg ${n("properties")} proprietăți cu pozele lor (${preview.images}), ${n("leads")} lead-uri și istoricul lor.`, ...preview.withdrawals.map((row) => `${portalDisplayName(row.portal as PortalId)}: se retrag întâi ${row.count}`)],
          },
        ]
      : [],
    destinationLabel: "Utilizatorul care preia datele",
    destinations: hasData
      ? groups.map((g) => ({
          agency: g.organizationName,
          users: g.users.map((u) => ({
            id: u.id,
            name: u.full_name,
            note: u.organization_id !== sourceOrgId ? `Datele se mută în agenția ${u.organization_name}. Anunțurile de pe portaluri ale agenției ${orgName} se retrag (${withdrawTotal}).` : null,
          })),
        }))
      : [],
    lastMember: isUser && target.user.organization_id !== null && preview.members === 0 ? `Agenția ${orgName} rămâne fără membri. O poți șterge din Agenții.` : null,
    warning: DELETION_WARNING,
    confirm: {
      delete: ask(`Ștergi definitiv ${isUser ? "utilizatorul" : "agenția"} „${name}”?`, DELETION_WARNING, isUser ? "Șterge definitiv" : "Șterge agenția", "Se pornește…"),
      reassign: ask(`Realoci datele și ștergi definitiv ${isUser ? "utilizatorul" : "agenția"} „${name}”?`, DELETION_WARNING, isUser ? "Șterge definitiv" : "Realocă și șterge agenția", "Se pornește…"),
    },
  };
}

type JobRow = { id: string; target_label: string | null; status: string; total: number | null; done: number | null; report: unknown; errors: unknown };
type JobReport = { withdrawn?: number; manual?: { propertyId: string; reference: string | null; portal: string; url: string | null }[] };

export function toDeletionJob(job: JobRow) {
  const report = (job.report && typeof job.report === "object" ? job.report : {}) as JobReport;
  const total = job.total ?? 0;
  const done = job.done ?? 0;
  const finished = job.status === "done";
  const failed = job.status === "failed";
  const errors = Array.isArray(job.errors) ? job.errors : [];
  const name = clean(job.target_label) ?? "Ținta";
  return {
    id: job.id,
    title: `Ștergere: ${name}`,
    note: "Operația rulează în fundal; poți închide ecranul. Rezultatul apare în Jurnal audit.",
    state: (finished ? { label: "Finalizat", tone: "good" } : failed ? { label: "Oprit cu eroare", tone: "bad" } : { label: "În curs", tone: "waiting" }) as Badge,
    line: `${done} din ${total} proprietăți · ${report.withdrawn ?? 0} retrase`,
    progress: total ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : finished ? 100 : 0,
    running: job.status === "queued" || job.status === "running",
    errors: (failed && !errors.length ? [null] : errors).map((e) => formatDeletionJobError(e)),
    manualTitle: "Retragere manuală necesară:",
    manual: (report.manual ?? []).map((m) => ({ label: `${m.reference ?? m.propertyId} · ${portalDisplayName(m.portal as PortalId)}`, url: m.url && /^https:\/\//.test(m.url) ? m.url : null })),
    done: finished ? `${name} a fost șters definitiv.` : null,
  };
}

/* ---------------------------------- Stare agenții ---------------------------------- */

export const STATES_EMPTY = { title: "Nicio agenție găsită", description: "Schimbă textul căutat." };
export const STATES_HISTORY_EMPTY = "Nicio schimbare înregistrată încă pentru această agenție.";

export function toAgencyStates(overview: AgencyOverview, input: { search?: string | undefined; offset?: number | undefined }, now: number = Date.now()) {
  const term = plain((input.search ?? "").trim());
  const found = overview.agencies.filter((o) => (term ? plain(`${o.name} ${o.city ?? ""}`).includes(term) : true));
  const page = slicePage(found, input.offset ?? 0);
  return {
    totals: agencyStateTotals(overview.agencies, now).map((t) => ({ label: t.label, value: number(t.value) })),
    rows: page.rows.map((org) => {
      const limit = planAgentLimit(org.plan);
      const summary = subscriptionSummary({ subscription_expires_at: org.subscriptionExpiresAt, subscription_grace_until: org.subscriptionGraceUntil ?? null, subscription_term: org.subscriptionTerm, is_trial: org.isTrial }, now);
      const history = overview.historyByAgency[org.id] ?? [];
      return {
        id: org.id,
        name: org.name,
        state: badge(orgStatusBadge({ status: org.status, is_trial: org.isTrial, archived_at: org.archivedAt })),
        place: `${displayLocality(org.city) ?? "—"} · creată la ${day(org.createdAt) ?? "—"}`,
        plan: `Plan ${PLAN_LABELS[normalizePlan(org.plan)]}`,
        seats: limit === null ? `${org.seatsUsed} · fără limită` : `${org.seatsUsed}/${seatLimitLabel(limit)} locuri`,
        subscription: `${summary.label}${summary.detail ? ` · ${summary.detail}` : ""}`,
        trial: org.isTrial ? "Perioadă de probă" : null,
        changes: `${history.length} ${history.length === 1 ? "schimbare" : "schimbări"}`,
        history: history.map((h) => ({ id: h.id, when: dayTime(h.createdAt) ?? "—", label: agencyHistoryLabel(h), detail: agencyHistoryDetails(h, (value) => day(value) ?? "—"), by: `de ${h.actorName ?? "Sistem"}` })),
      };
    }),
    next: page.next,
    empty: STATES_EMPTY,
    historyEmpty: STATES_HISTORY_EMPTY,
  };
}

/* ----------------------------------- Jurnal audit ----------------------------------- */

export const AUDIT_PERIODS = [
  { value: "all", label: "Oricând" },
  { value: "today", label: "Azi" },
  { value: "week", label: "7 zile" },
  { value: "month", label: "30 de zile" },
] as const;
export type AuditPeriod = (typeof AUDIT_PERIODS)[number]["value"];
export const AUDIT_EMPTY = { title: "Niciun eveniment înregistrat", description: "Schimbă căutarea sau perioada." };
export const AUDIT_COLUMNS = "id,action,entity,entity_id,actor_id,organization_id,created_at";
export type AuditRow = { id: string; action: string; entity: string | null; entity_id: string | null; actor_id: string | null; organization_id: string | null; created_at: string };

/** Textul căutat în jurnal, fără semnele care ar schimba filtrul trimis bazei de date; punctul rămâne. */
export function auditTerm(value: string | null | undefined): string {
  return (value ?? "").replace(/[%,()"\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/** De când se citește jurnalul; „Azi” începe la miezul nopții din România. `null` înseamnă fără limită. */
export function auditSince(period: AuditPeriod | undefined, now: number = Date.now()): string | null {
  if (!period || period === "all") return null;
  if (period === "week") return new Date(now - 7 * 86_400_000).toISOString();
  if (period === "month") return new Date(now - 30 * 86_400_000).toISOString();
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(Math.floor(now / 1000) * 1000 - (part("hour") * 3600 + part("minute") * 60 + part("second")) * 1000).toISOString();
}

export function toAuditRow(row: AuditRow, names: { people: ReadonlyMap<string, string>; agencies: ReadonlyMap<string, string> }) {
  return {
    id: row.id,
    action: row.action,
    entity: `${row.entity ?? "—"}${row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ""}`,
    actor: (row.actor_id ? names.people.get(row.actor_id) : null) ?? "Sistem",
    agency: (row.organization_id ? names.agencies.get(row.organization_id) : null) ?? "—",
    when: dayTime(row.created_at) ?? "—",
  };
}

/* ---------------------------------- Elemente șterse ---------------------------------- */

export const DELETED_KINDS = [
  { value: "properties", label: "Anunțuri" },
  { value: "leads", label: "Lead-uri" },
] as const;
export type DeletedKind = (typeof DELETED_KINDS)[number]["value"];
export const DELETED_NOTE = "Doar administratorul platformei poate restabili.";
export const DELETED_TEXT: Record<DeletedKind, { search: string; empty: { title: string; description: string }; restored: string; gone: string }> = {
  properties: { search: "Caută după referință sau agenție", empty: { title: "Niciun anunț șters", description: "Anunțurile șterse apar aici." }, restored: "Anunțul a fost restabilit.", gone: "Anunțul nu mai este în lista celor șterse." },
  leads: { search: "Caută după client sau agenție", empty: { title: "Niciun lead șters", description: "Lead-urile șterse apar aici." }, restored: "Lead-ul a fost restabilit.", gone: "Lead-ul nu mai este în lista celor șterse." },
};

export type DeletedProperty = { id: string; reference: string | null; title: string; organization_id: string; deleted_at: string; deleted_by: string | null; pre_delete_status: string | null };
export type DeletedLead = { id: string; name: string; organization_id: string; property_id: string | null; deleted_at: string; deleted_by: string | null; pre_delete_stage: string | null };
type DeletedNames = { agencies: ReadonlyMap<string, string>; people: ReadonlyMap<string, string>; properties?: ReadonlyMap<string, string> };

export function toDeletedProperty(row: DeletedProperty, names: DeletedNames) {
  const agency = names.agencies.get(row.organization_id) ?? "—";
  return {
    id: row.id,
    title: `${row.reference ?? "—"} · ${row.title}`,
    lines: [line("Agenție", agency), line("Șters de", row.deleted_by ? names.people.get(row.deleted_by) : null), line("Status anterior", row.pre_delete_status ? (propertyStatusLabels[row.pre_delete_status] ?? row.pre_delete_status) : null)],
    when: `Șters pe ${dayTime(row.deleted_at) ?? "—"}`,
    restore: ask(`Restabilești anunțul ${row.reference ?? ""} („${row.title}”, ${agency})?`.replace("  ", " "), "Anunțul revine la statusul de dinainte, dar NU se republică automat pe portaluri.", "Restabilește", "Se restabilește…"),
  };
}

export function toDeletedLead(row: DeletedLead, names: DeletedNames) {
  const agency = names.agencies.get(row.organization_id) ?? "—";
  return {
    id: row.id,
    title: row.name,
    lines: [
      line("Agenție", agency),
      line("Proprietate", row.property_id ? names.properties?.get(row.property_id) : null),
      line("Etapa anterioară", row.pre_delete_stage ? (leadStageLabels[row.pre_delete_stage] ?? row.pre_delete_stage) : null),
      line("Șters de", row.deleted_by ? names.people.get(row.deleted_by) : null),
    ],
    when: `Șters pe ${dayTime(row.deleted_at) ?? "—"}`,
    restore: ask(`Restabilești lead-ul ${row.name} (${agency})?`, "Lead-ul revine în etapa de dinainte și redevine vizibil în agenție.", "Restabilește", "Se restabilește…"),
  };
}

/* ------------------------------------ Date de test ------------------------------------ */

export const QA_EMPTY = { title: "Nu există încă o agenție QA", description: "Agenția QA se creează și se populează de pe site, unde parolele conturilor demo se arată o singură dată." };
export const QA_ACCOUNTS_NOTE = "Conturi reale create prin autentificarea existentă (email confirmat automat). Se autentifică din pagina de login obișnuită.";
export const QA_SITE_NOTE = "„Populează date demo” și „Regenerează parolele” arată parolele conturilor demo o singură dată; ele nu se afișează în aplicație.";
export const QA_NO_ACCOUNTS = "Agenția QA nu are încă conturi demo. Populeaz-o de pe site, unde parolele se arată o singură dată.";
export const QA_RESET_DONE = "Datele demo au fost resetate și repopulate.";
export const QA_NEW_ACCOUNT = "A fost creat un cont demo nou. Parola lui se regenerează de pe site.";
export const QA_TYPED = "ȘTERGE";
export const QA_TYPE_FIRST = "Scrie ȘTERGE ca să confirmi.";
export const QA_GONE = "Nu există o agenție QA.";

/** Cuvântul de confirmare, cu sau fără diacritice, ca pe site. */
export function qaTypedOk(value: string | undefined): boolean {
  const text = (value ?? "").trim().toUpperCase();
  return text === "ȘTERGE" || text === "STERGE";
}
export function qaPurged(name: string, deletedUsers: number): string {
  return `Agenția „${name}” a fost ștearsă (${deletedUsers} conturi demo eliminate).`;
}

export function toMobileQa(status: QaStatus, base: string) {
  const org = status.organization;
  const counts = status.counts;
  const seeded = Boolean(org?.demo_seeded_at);
  return {
    agency: org
      ? {
          name: org.name,
          marks: ["DEMO / QA", ORG_STATUS_LABELS[org.status] ?? "–", `plan ${org.plan}`],
          lines: [line("Creată la", dayTime(org.created_at)), line("Ultimul seed", seeded ? `${dayTime(org.demo_seeded_at) ?? "—"}${org.demo_seed_version ? ` · versiune ${org.demo_seed_version}` : ""}` : "niciodată")],
        }
      : null,
    empty: org ? null : QA_EMPTY,
    figures:
      org && counts
        ? [
            { label: "Utilizatori", value: `${counts.users} din ${seatLimitLabel(org.max_users)} permiși` },
            { label: "Contacte", value: number(counts.contacts) },
            { label: "Proprietăți", value: `${number(counts.properties)} · ${number(counts.property_images)} fotografii` },
            { label: "Cereri", value: number(counts.requests) },
            { label: "Lead-uri", value: `${number(counts.leads)} · ${number(counts.lead_events)} evenimente în istoric` },
            { label: "Activități", value: number(counts.activities) },
            { label: "Evenimente viitoare", value: number(counts.upcoming_events) },
            { label: "Obiective · Notificări", value: `${counts.goals} · ${counts.notifications}` },
          ]
        : [],
    accounts: status.users.map((u) => ({ name: u.full_name, detail: `${u.email ?? "—"}${u.job_title ? ` · ${u.job_title}` : ""}`, role: u.role === "unknown" ? "fără rol" : (roleLabels[u.role] ?? u.role) })),
    accountsNote: QA_ACCOUNTS_NOTE,
    actions: org
      ? [
          {
            id: "reset",
            label: "Resetare date demo",
            danger: false,
            typed: null as string | null,
            ask: ask(
              "Resetezi datele demo?",
              `Toate contactele, proprietățile, fotografiile, cererile, lead-urile, activitățile, obiectivele și notificările agenției ${org.name} vor fi șterse și regenerate de la zero. Conturile demo și parolele lor rămân neschimbate. Agențiile reale nu sunt afectate.`,
              "Da, resetează",
              "Se resetează…",
            ),
            refusal: (counts?.users ?? status.users.length) === 0 ? QA_NO_ACCOUNTS : null,
          },
          {
            id: "purge",
            label: "Curăță agenția QA",
            danger: true,
            typed: QA_TYPED as string | null,
            ask: ask(
              "Ștergi complet agenția QA?",
              `Agenția ${org.name}, toate datele ei, fișierele din stocare și cele 4 conturi demo vor fi eliminate definitiv. Operațiunea este refuzată pentru orice agenție care nu are marcajul DEMO / QA. Scrie ȘTERGE pentru a confirma.`,
              "Șterge definitiv",
              "Se șterge…",
            ),
            refusal: null,
          },
        ]
      : [],
    site: [{ label: "Populare și parole, pe site", note: QA_SITE_NOTE, url: phonePageUrl(base, "/superadmin/qa") }],
  };
}
