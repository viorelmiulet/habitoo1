// SA2 — administratorul de platformă în aplicația de telefon: agenții, utilizatori, tichete, activări de portal și
// statistici. Reguli pure, fără server: ce rânduri, ce cuvinte și ce întrebări primește telefonul. Tot textul vine scris
// de aici; telefonul nu compune și nu calculează nimic. Nicio cheie, parolă sau setare de conectare nu trece pe aici.
import type { Tables } from "@/integrations/supabase/types";
import { companyIdLines } from "@/lib/company-vat";
import { shownSeat } from "@/lib/contracts/printed";
import { roleLabels } from "@/lib/labels";
import { displayLocality } from "@/lib/locality-name";
import { toMobileTicket, toTicketRow } from "@/lib/mobile-admin";
import { phonePageUrl } from "@/lib/mobile-links";
import { isPartnerApiSandboxAgency } from "@/lib/partner-api/sandbox-identity";
import { PLAN_KEYS, PLAN_LABELS, PLAN_VAT_NOTE, keepsLegacyPrice, normalizePlan, planAgentLimit, planAgentLimitLabel, planPriceLabel, planSeatsUsedLabel, planTermRefusal, type PlanKey } from "@/lib/plans";
import type { PortalActivationRequestRow } from "@/lib/portal-activation-requests.server";
import { isKeyRequestPortal } from "@/lib/portals/imospot-key-request";
import { getPortalDefinition } from "@/lib/portals/registry";
import { SUBSCRIPTION_TERMS, SUBSCRIPTION_TERM_LABELS, subscriptionState, subscriptionSummary, subscriptionTermLabel, type SubscriptionTerm } from "@/lib/subscription";
import { SUPPORT_LIMITS, SUPPORT_STATUS_LABELS, type SupportStatus, type SupportTicketDetail, type SupportTicketRow } from "@/lib/support";
import type { AgencyOverviewRow } from "@/lib/superadmin-agency-overview.functions";
import { agencyStateTotals } from "@/lib/superadmin-status";
import { COUNT_LABELS, type TodoCounts } from "@/lib/superadmin-todo";
import type { PlatformUser } from "@/lib/superadmin-users.functions";
import { weekDelta, type SuperadminWeek } from "@/lib/superadmin-week";

type Tone = "waiting" | "good" | "bad" | "quiet";
type Badge = { label: string; tone: Tone };
type Ask = { question: string; warning: string | null; confirm: string; busy: string };

/** Câte rânduri are o pagină a listelor de pe telefon. */
export const PLATFORM_PAGE = 30;
export const NOTHING_CHANGED = "Nu s-a schimbat nimic acum.";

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
const figure = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? String(Math.floor(value)) : "–");

/** O pagină dintr-o citire care a cerut un rând în plus: rândurile ei și de unde începe următoarea (`null` la capăt). */
export function pageOf<T>(rows: readonly T[], offset: number, limit: number = PLATFORM_PAGE): { rows: T[]; next: number | null } {
  return { rows: rows.slice(0, limit), next: rows.length > limit ? offset + limit : null };
}

/** Termenul căutat, fără semnele care ar schimba filtrul trimis bazei de date. */
export function searchTerm(value: string | null | undefined): string {
  return (value ?? "").replace(/[%,()."\\*:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* ---------------------------------- Agenții ---------------------------------- */

export const AGENCY_FILTERS = [
  { value: "all", label: "Toate" },
  { value: "active", label: "Active" },
  { value: "trial", label: "În probă" },
  { value: "expired", label: "Expirate" },
  { value: "blocked", label: "Blocate" },
] as const;
export type AgencyFilter = (typeof AGENCY_FILTERS)[number]["value"];

/** Motivele cu care platforma oprește singură o agenție la expirare; orice altă suspendare este o blocare făcută de administrator. */
export const EXPIRY_REASONS = ["subscription_expired", "trial_expired"] as const;

export const AGENCY_LIST_COLUMNS = "id,name,city,status,plan,is_trial,archived_at,suspended_reason,subscription_term,subscription_expires_at,subscription_grace_until";
export type AgencyListOrg = Pick<Tables<"organizations">, "id" | "name" | "city" | "status" | "plan" | "is_trial" | "archived_at" | "suspended_reason" | "subscription_term" | "subscription_expires_at" | "subscription_grace_until">;

export const AGENCIES_EMPTY = { title: "Nicio agenție găsită", description: "Schimbă filtrul sau căutarea." };
export const AGENCY_GONE = "Agenția nu a fost găsită.";

type AgencyKind = "archived" | "blocked" | "expired" | "pending" | "cancelled" | "trial" | "active" | "other";

/** Starea unei agenții, cu cuvintele filtrelor: o suspendare făcută de administrator este „Blocată”, una de la expirare „Expirată”. */
export function agencyKind(org: Pick<AgencyListOrg, "status" | "is_trial" | "archived_at" | "suspended_reason" | "subscription_expires_at" | "subscription_grace_until">, now: number = Date.now()): AgencyKind {
  if (org.archived_at) return "archived";
  const expiryStop = (EXPIRY_REASONS as readonly string[]).includes(org.suspended_reason ?? "");
  if (org.status === "suspended" && !expiryStop) return "blocked";
  if (org.status === "suspended" || subscriptionState(org, now).kind === "expired") return "expired";
  if (org.status === "pending_approval") return "pending";
  if (org.status === "cancelled") return "cancelled";
  if (org.status === "trial" || org.is_trial) return "trial";
  return org.status === "active" ? "active" : "other";
}

const AGENCY_BADGE: Record<AgencyKind, Badge> = {
  archived: { label: "Arhivată", tone: "quiet" },
  blocked: { label: "Blocată", tone: "bad" },
  expired: { label: "Expirată", tone: "bad" },
  pending: { label: "În așteptare", tone: "waiting" },
  cancelled: { label: "Anulată", tone: "bad" },
  trial: { label: "În probă", tone: "waiting" },
  active: { label: "Activă", tone: "good" },
  other: { label: "Necunoscută", tone: "quiet" },
};

const validity = (org: Pick<AgencyListOrg, "subscription_term" | "subscription_expires_at" | "subscription_grace_until" | "is_trial">, now: number) => {
  const summary = subscriptionSummary(org, now);
  return `${summary.label}${summary.detail ? ` · ${summary.detail}` : ""}`;
};

export function toMobileAgencyRow(org: AgencyListOrg, now: number = Date.now()) {
  return {
    id: org.id,
    name: org.name,
    place: clean(displayLocality(org.city)),
    state: AGENCY_BADGE[agencyKind(org, now)],
    plan: PLAN_LABELS[normalizePlan(org.plan)],
    validity: validity(org, now),
  };
}

const ask = (question: string, warning: string | null, confirm: string, busy: string): Ask => ({ question, warning, confirm, busy });

export const AGENCY_BLOCKED = "Agenția a fost blocată.";
export const AGENCY_UNBLOCKED = "Agenția a fost deblocată.";
export const AGENCY_PLAN_SAVED = "Planul agenției a fost salvat.";
export const AGENCY_NOT_CHANGED = "Agenția nu a putut fi schimbată. Încearcă din nou.";
export const AGENCY_EXPIRED_NOTE = "Agenția este oprită pentru că abonamentul a expirat. Prelungește abonamentul ca să o repornești.";
export const AGENCY_ARCHIVED_NOTE = "Agenția este arhivată. Reactivarea se face pe site.";
export const AGENCY_SANDBOX_NOTE = "Agenția de test a Partner API nu se blochează.";
export function agencyTermSaved(term: SubscriptionTerm): string {
  return `Termenul abonamentului a fost setat la ${SUBSCRIPTION_TERM_LABELS[term]}.`;
}

export type AgencyCounts = { agents: number | null; listings: number | null };

/** Fișa unei agenții: datele firmei și abonamentul ca pe site, cu întrebările fiecărei acțiuni, cu numele agenției scris. */
export function toMobileAgency(org: Tables<"organizations">, counts: AgencyCounts, now: number = Date.now()) {
  const kind = agencyKind(org, now);
  const plan = normalizePlan(org.plan);
  const legacy = keepsLegacyPrice(org.plan, org.legacy_price_plan);
  const named = `agenției „${org.name}”`;
  const office = [org.material_address, displayLocality(org.city), org.postal_code].filter(Boolean).join(", ");
  const representative = clean(org.legal_representative);
  const line = (label: string, value: string | null | undefined) => (clean(value) ? [{ label, value: clean(value) as string }] : []);
  const changeable = kind !== "archived";
  const sandbox = isPartnerApiSandboxAgency(org.id);
  const summary = subscriptionSummary(org, now);
  return {
    id: org.id,
    name: org.name,
    state: AGENCY_BADGE[kind],
    marks: [...(org.company_status === "inactiva" ? ["Firmă inactivă (ANAF)"] : []), ...(org.is_demo ? ["DEMO / QA"] : []), ...(legacy ? ["Preț păstrat"] : [])],
    figures: [
      { label: "Agenți activi", value: figure(counts.agents) },
      { label: "Anunțuri", value: figure(counts.listings) },
    ],
    contact: { name: representative ?? org.name, phone: clean(org.phone), email: clean(org.email) },
    sections: [
      {
        title: "Abonament",
        lines: [
          { label: "Plan", value: `${PLAN_LABELS[plan]} · ${planPriceLabel(org.plan, org.subscription_term, org.legacy_price_plan)} ${PLAN_VAT_NOTE}` },
          { label: "Perioadă", value: `${subscriptionTermLabel(org.subscription_term)} · ${summary.label}` },
          ...line("Valabilitate", summary.detail),
          ...(counts.agents === null ? [] : [{ label: "Locuri folosite", value: planSeatsUsedLabel(org.plan, counts.agents, planAgentLimit(org.plan)) }]),
        ],
      },
      {
        title: "Date firmă",
        lines: [
          ...line("Denumire legală", org.legal_name),
          ...companyIdLines(org),
          ...line("Sediul social", shownSeat(org)),
          ...line("Reg. Com.", org.trade_registry_number),
          ...line("Reprezentant", representative ? `${representative}${clean(org.legal_representative_title) ? ` (${clean(org.legal_representative_title)})` : ""}` : null),
          ...line("Email", org.email),
          ...line("Telefon", org.phone),
          ...line("Adresa biroului", office),
          ...line("Înscrisă", day(org.created_at)),
        ],
      },
    ],
    note: kind === "archived" ? AGENCY_ARCHIVED_NOTE : kind === "expired" ? AGENCY_EXPIRED_NOTE : null,
    plans: changeable
      ? PLAN_KEYS.map((key) => {
          const refusal = key === plan ? null : planTermRefusal(key, org.subscription_term);
          return {
            value: key as string,
            label: PLAN_LABELS[key],
            detail: `${planAgentLimitLabel(key)} · ${planPriceLabel(key, org.subscription_term, org.legacy_price_plan)}`,
            current: key === plan,
            refusal: refusal ? `${refusal} Schimbă întâi termenul.` : null,
            ask:
              key === plan || refusal
                ? null
                : ask(
                    `Schimbi planul ${named} din ${PLAN_LABELS[plan]} în ${PLAN_LABELS[key]}?`,
                    legacy ? `Agenția are preț păstrat pe planul ${PLAN_LABELS[plan]}. La schimbarea planului trece definitiv pe prețurile noi, chiar dacă revine.` : `Limita devine: ${planAgentLimitLabel(key)}.`,
                    "Schimbă planul",
                    "Se schimbă…",
                  ),
          };
        })
      : [],
    terms: changeable
      ? SUBSCRIPTION_TERMS.map((term) => ({
          value: term as string,
          label: SUBSCRIPTION_TERM_LABELS[term],
          ask: ask(`Prelungești abonamentul ${named} cu termenul „${SUBSCRIPTION_TERM_LABELS[term]}”?`, "Perioada începe azi și înlocuiește termenul de acum. Data de expirare o calculează platforma.", "Prelungește", "Se prelungește…"),
        }))
      : [],
    block: (kind === "active" || kind === "trial") && !sandbox ? ask(`Blochezi agenția „${org.name}”?`, "Toți utilizatorii agenției pierd accesul în platformă până la deblocare.", "Blochează agenția", "Se blochează…") : null,
    unblock: kind === "blocked" && !sandbox ? ask(`Deblochezi agenția „${org.name}”?`, "Utilizatorii agenției primesc din nou acces în platformă.", "Deblochează agenția", "Se deblochează…") : null,
  };
}

export function isPlanKey(value: unknown): value is PlanKey {
  return (PLAN_KEYS as readonly string[]).includes(String(value));
}
export function isSubscriptionTerm(value: unknown): value is SubscriptionTerm {
  return (SUBSCRIPTION_TERMS as readonly string[]).includes(String(value));
}

/* --------------------------------- Utilizatori --------------------------------- */

export const USERS_EMPTY = { title: "Niciun utilizator găsit", description: "Schimbă textul căutat." };
export const USER_GONE = "Utilizatorul nu a fost găsit.";
export const USER_DEACTIVATED = "Contul a fost dezactivat.";
export const USER_REACTIVATED = "Contul a fost reactivat.";

const userRole = (u: Pick<PlatformUser, "roles">) => (u.roles.length ? u.roles.map((r) => roleLabels[r] ?? r).join(", ") : "Fără rol");
const userAgency = (u: Pick<PlatformUser, "organization_name">) => clean(u.organization_name) ?? "Fără agenție";

/** Căutarea de pe site: nume, email, agenție sau rol, fără diferență de litere mari și diacritice. */
export function filterUsers<T extends Pick<PlatformUser, "full_name" | "email" | "organization_name" | "roles">>(users: readonly T[], search: string | null | undefined): T[] {
  const term = plain((search ?? "").trim());
  if (!term) return [...users];
  return users.filter((u) => plain(`${u.full_name} ${u.email ?? ""} ${userAgency(u)} ${userRole(u)}`).includes(term));
}

/** Un utilizator pe telefon. Fără parole și fără schimbare de rol; propriul cont nu se poate dezactiva. */
export function toMobileUser(u: PlatformUser, actorId: string) {
  const agency = userAgency(u);
  const named = `contul „${u.full_name}” (${agency})`;
  const last = dayTime(u.last_sign_in_at);
  return {
    id: u.id,
    name: u.full_name,
    email: clean(u.email),
    role: userRole(u),
    agency,
    lastSignIn: last ? `Ultima intrare: ${last}` : "Nu a intrat niciodată",
    state: (u.is_active ? { label: "Activ", tone: "good" } : { label: "Inactiv", tone: "quiet" }) as Badge,
    toggle:
      u.id === actorId && u.is_active
        ? null
        : u.is_active
          ? { active: false, label: "Dezactivează", ask: ask(`Dezactivezi ${named}?`, "Utilizatorul nu mai poate intra în cont până la reactivare.", "Dezactivează contul", "Se dezactivează…") }
          : { active: true, label: "Reactivează", ask: ask(`Reactivezi ${named}?`, "Utilizatorul poate intra din nou în cont.", "Reactivează contul", "Se reactivează…") },
  };
}

export function userAlready(u: Pick<PlatformUser, "full_name" | "is_active">): string {
  return `Contul „${u.full_name}” era deja ${u.is_active ? "activ" : "dezactivat"}. ${NOTHING_CHANGED}`;
}

/* ----------------------------------- Tichete ----------------------------------- */

export const TICKET_FILTERS = [
  { value: "open", label: "Deschise" },
  { value: "resolved", label: "Rezolvate" },
] as const;
export type TicketFilter = (typeof TICKET_FILTERS)[number]["value"];
export const TICKETS_EMPTY: Record<TicketFilter, { title: string; description: string }> = {
  open: { title: "Niciun tichet deschis", description: "Tichetele noi ale agențiilor apar aici, cu ultimul mesaj primul." },
  resolved: { title: "Niciun tichet rezolvat", description: "Tichetele rezolvate și cele închise apar aici." },
};
export const PLATFORM_TICKET_REPLIED = "Răspuns trimis.";
export const PLATFORM_TICKET_CLOSED_NOTE = "Tichetul este închis. Schimbă-i starea ca să poți răspunde.";
export const PLATFORM_REPLY_SHORT = `Răspunsul trebuie să aibă cel puțin ${SUPPORT_LIMITS.replyMin} caractere.`;
export const PLATFORM_REPLY_LONG = `Răspunsul poate avea cel mult ${SUPPORT_LIMITS.bodyMax} de caractere.`;

const ticketAgency = (t: Pick<SupportTicketRow, "organizationName">) => clean(t.organizationName) ?? "Fără agenție";

/** Un tichet nerezolvat la care suportul nu a răspuns încă ultimul: rândul pe care administratorul îl caută. */
const ticketWaiting = (t: Pick<SupportTicketRow, "status" | "lastReplyByStaff">) => !t.lastReplyByStaff && (t.status === "open" || t.status === "in_progress");

export function toMobilePlatformTicketRow(t: SupportTicketRow) {
  return { ...toTicketRow(t), agency: ticketAgency(t), waiting: ticketWaiting(t) };
}

const STATUS_ORDER: SupportStatus[] = ["open", "in_progress", "resolved", "closed"];

/** Firul unui tichet pentru administrator: aceleași mesaje ca la utilizator (fără notițele interne), cu stările în care poate fi trecut. */
export function toMobilePlatformTicket(t: SupportTicketDetail) {
  const base = toMobileTicket(t);
  return {
    ...base,
    agency: ticketAgency(t),
    waiting: ticketWaiting(t),
    closedNote: t.canReply ? null : PLATFORM_TICKET_CLOSED_NOTE,
    replyMin: SUPPORT_LIMITS.replyMin,
    replyMax: SUPPORT_LIMITS.bodyMax,
    statuses: STATUS_ORDER.map((status) => ({
      value: status as string,
      label: SUPPORT_STATUS_LABELS[status],
      current: status === t.status,
      ask: status === t.status ? null : ask(`Treci tichetul „${t.subject}” (${ticketAgency(t)}) în starea „${SUPPORT_STATUS_LABELS[status]}”?`, "Utilizatorul primește o notificare despre schimbare.", "Schimbă starea", "Se schimbă…"),
    })),
  };
}

export function ticketStatusSaved(status: SupportStatus): string {
  return `Tichetul este acum „${SUPPORT_STATUS_LABELS[status]}”.`;
}
export function ticketStatusAlready(status: SupportStatus): string {
  return `Tichetul era deja „${SUPPORT_STATUS_LABELS[status]}”. ${NOTHING_CHANGED}`;
}
export function isSupportStatus(value: unknown): value is SupportStatus {
  return STATUS_ORDER.includes(value as SupportStatus);
}

/* ------------------------------ Activări portaluri ------------------------------ */

export const PORTAL_FILTERS = [
  { value: "pending", label: "În așteptare" },
  { value: "all", label: "Toate" },
] as const;
export type PortalFilter = (typeof PORTAL_FILTERS)[number]["value"];
export const PORTALS_EMPTY: Record<PortalFilter, { title: string; description: string }> = {
  pending: { title: "Nicio cerere în așteptare", description: "Cererile de activare trimise de agenții apar aici." },
  all: { title: "Nicio cerere de activare", description: "Nicio agenție nu a cerut încă activarea unui portal." },
};
export const PORTAL_REASON_MAX = 500;
export const PORTAL_ACTIVATED = "Portalul a fost activat pentru agenție.";
export const PORTAL_KEY_REQUESTED = "Cererea a fost aprobată, iar portalul a primit cererea de cheie.";
export const PORTAL_KEY_NOT_SENT = "Cererea a fost aprobată, dar cererea de cheie nu a ajuns la portal. Retrimite-o de pe site.";
export const PORTAL_REJECTED = "Cererea a fost respinsă.";
export const PORTAL_SITE_ONLY = "Activarea acestui portal cere date de conectare, care se introduc numai pe site.";

/**
 * Cum se aprobă o cerere pe telefon. `site`: activarea cere date de conectare (câmpuri de configurare sau contul agenției
 * la portal), deci se face numai pe site. `key`: aprobarea trimite portalului cererea de cheie. `direct`: portalul nu
 * cere nicio dată și devine activ la aprobare.
 */
export function portalApproval(portalId: string): "site" | "key" | "direct" {
  if (isKeyRequestPortal(portalId)) return "key";
  const definition = getPortalDefinition(portalId);
  if (!definition || definition.activation === "oauth" || definition.configuration_schema.fields.length > 0) return "site";
  return "direct";
}

const PORTAL_STATUS: Record<PortalActivationRequestRow["status"], Badge> = {
  pending: { label: "În așteptare", tone: "waiting" },
  approved: { label: "Aprobată", tone: "good" },
  rejected: { label: "Respinsă", tone: "bad" },
};

export function toMobilePortalRequest(r: PortalActivationRequestRow, base: string) {
  const pending = r.status === "pending";
  const how = portalApproval(r.portalId);
  const status = PORTAL_STATUS[r.status] ?? { label: r.status, tone: "quiet" as Tone };
  const named = `${r.portalName} pentru „${r.organizationName}”`;
  const reason = clean(r.rejectionReason);
  return {
    id: r.id,
    agencyName: r.organizationName,
    portalName: r.portalName,
    requested: `Cerută de ${clean(r.requestedByName) ?? "administratorul agenției"} pe ${dayTime(r.requestedAt) ?? "–"}`,
    note: clean(r.note),
    pending,
    state: status,
    resolved: pending ? null : `${status.label}${day(r.resolvedAt) ? ` pe ${day(r.resolvedAt)}` : ""}.${reason ? ` Motiv: ${reason}` : ""}`,
    approve:
      pending && how !== "site"
        ? ask(`Activezi ${named}?`, how === "key" ? "Portalul primește pe email cererea de cheie pentru această agenție. Cheia se introduce apoi pe site." : "Portalul devine activ pentru agenție imediat.", how === "key" ? "Aprobă cererea" : "Activează portalul", "Se aprobă…")
        : null,
    reject: pending
      ? { ...ask(`Respingi cererea de activare ${named}?`, null, "Respinge cererea", "Se respinge…"), reasonLabel: "Motivul respingerii (opțional)", reasonRequired: false, reasonMax: PORTAL_REASON_MAX }
      : null,
    site: pending && how === "site" ? { label: "Deschide activarea pe site", note: PORTAL_SITE_ONLY, url: phonePageUrl(base, `/superadmin/portals?org=${r.organizationId}`) } : null,
  };
}

export function portalAlready(status: PortalActivationRequestRow["status"]): string {
  return `Cererea a fost deja ${status === "approved" ? "aprobată" : status === "rejected" ? "respinsă" : "rezolvată"}. ${NOTHING_CHANGED}`;
}

/* ---------------------------------- Statistici ---------------------------------- */

export const STATS_PARTIAL = "O parte din cifre nu a putut fi citită. Trage în jos ca să reîncerci.";
const number = (value: number) => new Intl.NumberFormat("ro-RO").format(value);

type OverviewRow = Pick<AgencyOverviewRow, "status" | "archivedAt" | "isTrial" | "subscriptionTerm" | "subscriptionExpiresAt" | "subscriptionGraceUntil">;

/**
 * Cifrele din „Stare agenții” și din „Dashboard global”, cu numele de pe site. O parte care nu a putut fi citită (`null`)
 * arată „–” la fiecare cifră a ei, niciodată un zero inventat.
 */
export function toMobileStats(parts: { agencies: readonly OverviewRow[] | null; week: SuperadminWeek | null; counts: TodoCounts | null }, now: number = Date.now()) {
  const states = agencyStateTotals(parts.agencies ?? [], now);
  const week = parts.week;
  return {
    sections: [
      { title: "Stare agenții", figures: states.map((s) => ({ label: s.label, value: parts.agencies ? number(s.value) : "–", hint: null as string | null })) },
      {
        title: "Ultimele 7 zile",
        figures: [
          { label: "Agenții active", value: week ? number(week.activeAgencies) : "–", hint: week ? `${number(week.paidAgencies)} plătite · ${number(week.trialAgencies)} în trial` : null },
          { label: "Utilizatori activi", value: week ? `${number(week.activeUsers)} din ${number(week.totalUsers)}` : "–", hint: week ? "autentificați în ultimele 7 zile" : null },
          { label: "Proprietăți noi", value: week ? number(week.newProperties) : "–", hint: week ? weekDelta(week.newProperties, week.newPropertiesPrev).label : null },
        ],
      },
      {
        title: "De rezolvat",
        figures: (Object.keys(COUNT_LABELS) as (keyof TodoCounts)[]).map((key) => ({ label: COUNT_LABELS[key], value: parts.counts ? number(parts.counts[key]) : "–", hint: null as string | null })),
      },
    ],
    partial: parts.agencies && parts.week && parts.counts ? null : STATS_PARTIAL,
  };
}
