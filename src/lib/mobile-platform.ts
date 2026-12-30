// Administratorul de platformă în aplicația de telefon: ce arată fiecare cerere și ce întreabă fiecare buton.
// Reguli pure, construite din modulele paginilor SuperAdmin de pe site; telefonul afișează doar aceste texte.
import { COMPANY_STATUS_LABEL } from "@/lib/company-lookup";
import { CIF_LABEL, printedCui, vatLines } from "@/lib/company-vat";
import { safeInternalPath } from "@/lib/host";
import { phonePageUrl } from "@/lib/mobile-links";
import { PLAN_LABELS, keepsLegacyPrice, normalizePlan, planLabel, planPriceLabel } from "@/lib/plans";
import { FISCALLY_INACTIVE_LABEL, isFiscallyInactive, registrationAnafLine, type RequestAnafFields } from "@/lib/registration-request-anaf";
import type { RegistrationRequestDetails } from "@/lib/registration-request-details.functions";
import { SUBSCRIPTION_TERM_LABELS } from "@/lib/subscription";
import { defaultSubscriptionDates, paidTermLabel, type PaidTerm } from "@/lib/subscription-requests";

export const PLATFORM_ONLY = "Acces rezervat administratorului platformei.";
export const PLATFORM_REQUEST_GONE = "Cererea nu a fost găsită.";
export const PLATFORM_REASON_MAX = 1000;

type Tone = "waiting" | "good" | "bad" | "quiet";

const DAY = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeZone: "Europe/Bucharest" });
const DAY_TIME = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Bucharest" });
/** O dată a calendarului („2026-12-29”) rămâne ziua ei, oricare ar fi fusul. */
const DATE_ONLY = new Intl.DateTimeFormat("ro-RO", { dateStyle: "medium", timeZone: "UTC" });

function when(value: string | null | undefined, format: Intl.DateTimeFormat): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : format.format(date);
}
const day = (value: string | null | undefined) => when(value, /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? DATE_ONLY : DAY);
const dayTime = (value: string | null | undefined) => when(value, DAY_TIME);
const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
};

/**
 * Ce află telefonul despre rol, odată cu profilul. `superadmin` este răspunsul `is_superadmin()` din baza de date pentru
 * sesiunea celui care cere: doar un „da” curat face un administrator de platformă; eroarea sau lipsa înseamnă „nu”.
 */
export function profileRole(superadmin: unknown, organizationId: string | null | undefined): { isPlatformAdmin: boolean; hasAgency: boolean } {
  return { isPlatformAdmin: superadmin === true, hasAgency: Boolean(organizationId) };
}

/** Paginile SuperAdmin de pe site, deschise în browser de pe telefon. */
export const PLATFORM_WEB_PATHS = { agencies: "/superadmin/agencies", users: "/superadmin/users", tickets: "/superadmin/support", portals: "/superadmin/portals", stats: "/superadmin/statistici", web: "/superadmin" } as const;

export function platformLinks(base: string): Record<keyof typeof PLATFORM_WEB_PATHS, string> {
  const out = {} as Record<keyof typeof PLATFORM_WEB_PATHS, string>;
  for (const key of Object.keys(PLATFORM_WEB_PATHS) as (keyof typeof PLATFORM_WEB_PATHS)[]) out[key] = phonePageUrl(base, PLATFORM_WEB_PATHS[key]);
  return out;
}

/** O cifră citită sau `null`: telefonul arată „–”, niciodată un zero inventat. */
export function platformFigure(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

/* ------------------------------ Cereri de înscriere ------------------------------ */

export type RegistrationListRow = RequestAnafFields & {
  id: string;
  agency_name: string;
  legal_name: string;
  cui: string;
  trade_registry_number: string;
  full_name: string;
  created_at: string;
};

export const REGISTRATIONS_EMPTY = { title: "Nicio cerere de înscriere", description: "Cererile noi ale agențiilor apar aici, cele mai noi primele." };

/** Un rând din listă: aceleași rânduri ca în cardul cererii de pe site. */
export function toMobileRegistrationRow(row: RegistrationListRow) {
  return {
    id: row.id,
    agencyName: row.agency_name,
    company: `${row.legal_name} · ${CIF_LABEL} ${row.cui} · Reg. Com. ${row.trade_registry_number}`,
    contact: row.full_name,
    requested: `Cerută pe ${day(row.created_at) ?? "–"}`,
    anaf: registrationAnafLine(row),
    anafWarning: isFiscallyInactive(row),
  };
}

const REQUEST_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "În așteptare", tone: "waiting" },
  approved: { label: "Aprobată", tone: "good" },
  rejected: { label: "Respinsă", tone: "bad" },
};
const ORG_STATUS: Record<string, string> = { active: "Activă", trial: "În probă", suspended: "Suspendată", pending_approval: "În așteptare", cancelled: "Anulată" };

/** Starea firmei la ANAF, spusă o dată, sus: ce a găsit ultima verificare salvată. */
export function registrationAnaf(company: RegistrationRequestDetails["company"]): { label: string; detail: string | null; tone: Tone } {
  const status = company.companyStatus;
  const verified = day(company.companyVerifiedAt);
  if (!status || !verified) return { label: "Neverificată la ANAF", detail: null, tone: "quiet" };
  const name = (COMPANY_STATUS_LABEL as Record<string, string>)[status] ?? status;
  const since = status === "inactiva" && company.companyStatusSince ? ` din ${day(company.companyStatusSince)}` : "";
  return {
    label: status === "inactiva" ? `${FISCALLY_INACTIVE_LABEL}${since}` : `${name} la ANAF`,
    detail: `Verificată la ${verified}`,
    tone: status === "activa" ? "good" : status === "inactiva" ? "waiting" : "bad",
  };
}

/** Cine a rezolvat cererea, când și cu ce motiv; `null` cât e în așteptare. */
export function registrationResolved(request: Pick<RegistrationRequestDetails["request"], "status" | "reviewedByName" | "reviewedAt" | "rejectionReason">): string | null {
  if (request.status === "pending") return null;
  const word = REQUEST_STATUS[request.status]?.label ?? "Rezolvată";
  const by = clean(request.reviewedByName);
  const at = day(request.reviewedAt);
  const reason = request.status === "rejected" ? clean(request.rejectionReason) : null;
  return `${word}${by ? ` de ${by}` : ""}${at ? ` pe ${at}` : ""}.${reason ? ` Motiv: ${reason}` : ""}`;
}

function lines(rows: [string, string | null | undefined][]): { label: string; value: string }[] {
  return rows.flatMap(([label, value]) => {
    const text = clean(value);
    return text ? [{ label, value: text }] : [];
  });
}

/** Fișa unei cereri: câmpurile detaliilor de pe site, fără cele goale, și întrebările celor două butoane. */
export function toMobileRegistration(details: RegistrationRequestDetails) {
  const { request: r, company: c, organization: o, contact } = details;
  const status = REQUEST_STATUS[r.status] ?? { label: r.status, tone: "quiet" as Tone };
  const pending = r.status === "pending";
  const anaf = registrationAnaf(c);
  const term = SUBSCRIPTION_TERM_LABELS[r.requestedTerm as keyof typeof SUBSCRIPTION_TERM_LABELS] ?? r.requestedTerm;
  const sections = [
    {
      title: "Cerere",
      lines: lines([
        ["Persoană de contact", r.fullName],
        ["Email", r.email],
        ["Telefon", r.phone],
        ["Plan cerut", PLAN_LABELS[normalizePlan(r.requestedPlan)]],
        ["Termen cerut", term],
        ["Data cererii", day(r.createdAt)],
      ]),
    },
    {
      title: "Firmă",
      lines: lines([
        ["Denumire legală", c.legalName],
        [CIF_LABEL, printedCui(c.cui, c.vatPayer)],
        ...vatLines({ cui: c.cui, company_vat_payer: c.vatPayer }).map((line) => [line.label, line.value] as [string, string]),
        ["Nr. Registrul Comerțului", c.tradeRegistryNumber],
        ["Sediul social", c.fullSeat],
      ]),
    },
    ...(o
      ? [
          {
            title: "Agenția creată",
            lines: lines([
              ["Nume", o.name],
              ["Stare", ORG_STATUS[o.status] ?? o.status],
              ["Plan", PLAN_LABELS[normalizePlan(o.plan)]],
              ["Perioadă de probă", o.isTrial ? "Da" : "Nu"],
              ["Expirare abonament", day(o.subscriptionExpiresAt)],
              ["Utilizatori", String(o.userCount)],
              ["Proprietăți", String(o.propertyCount)],
            ]),
          },
        ]
      : []),
    {
      title: "Cont",
      lines: lines([
        ["Email de logare", contact.loginEmail],
        ["Metodă de înregistrare", contact.provider === "google" ? "Google" : contact.provider === "email" ? "Email și parolă" : null],
      ]),
    },
  ].filter((section) => section.lines.length > 0);
  return {
    id: r.id,
    agencyName: r.agencyName,
    statusLabel: status.label,
    statusTone: status.tone,
    resolved: registrationResolved(r),
    anaf,
    contact: { name: r.fullName, phone: clean(r.phone), email: clean(r.email) ?? clean(contact.loginEmail) },
    sections,
    approve: pending
      ? {
          question: `Aprobi cererea agenției „${r.agencyName}”?`,
          warning: c.companyStatus === "inactiva" ? "Firma apare inactivă fiscal la ANAF. Agenția se creează, iar solicitantul primește emailul de confirmare." : "Agenția se creează, iar solicitantul primește emailul de confirmare.",
          confirm: "Aprobă cererea",
          busy: "Se aprobă…",
        }
      : null,
    reject: pending
      ? { question: `Respingi cererea agenției „${r.agencyName}”?`, warning: null, confirm: "Respinge cererea", busy: "Se respinge…", reasonLabel: "Motivul respingerii (opțional)", reasonRequired: false, reasonMax: PLATFORM_REASON_MAX }
      : null,
  };
}

export const REGISTRATION_APPROVED = "Cererea a fost aprobată. Agenția a fost creată, iar solicitantul a primit emailul de confirmare.";
export const REGISTRATION_APPROVED_NO_EMAIL = "Cererea a fost aprobată. Agenția a fost creată, dar emailul de confirmare nu a putut fi trimis.";
export const REGISTRATION_REJECTED = "Cererea a fost respinsă.";

/** Ce aude cel care apasă pe o cerere rezolvată între timp: de cine și când, fără să se schimbe nimic. */
export function registrationAlready(request: Pick<RegistrationRequestDetails["request"], "status" | "reviewedByName" | "reviewedAt">): string {
  const word = request.status === "approved" ? "aprobată" : request.status === "rejected" ? "respinsă" : "rezolvată";
  const by = clean(request.reviewedByName);
  const at = day(request.reviewedAt);
  return `Cererea a fost deja ${word}${by ? ` de ${by}` : ""}${at ? ` pe ${at}` : ""}. Nu s-a schimbat nimic acum.`;
}

/* ------------------------------ Cereri de abonament ------------------------------ */

export type SubscriptionListRow = {
  id: string;
  plan: string;
  term: string;
  status: string;
  note: string | null;
  requested_at: string;
  reviewed_at?: string | null;
  rejection_reason: string | null;
  organizationName: string;
  legacyPricePlan: string | null;
  requestedByName: string;
  organizations?: { plan?: string | null; subscription_expires_at?: string | null } | null;
};

const SUBSCRIPTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "În așteptare", tone: "waiting" },
  approved: { label: "Activat", tone: "good" },
  rejected: { label: "Respins", tone: "bad" },
  cancelled: { label: "Anulat", tone: "quiet" },
};

export const SUBSCRIPTIONS_EMPTY = { title: "Nicio cerere în așteptare", description: "Cererile de abonament ale agențiilor apar aici când sunt trimise." };
export const SUBSCRIPTIONS_EMPTY_ALL = { title: "Nicio cerere de abonament", description: "Nicio agenție nu a trimis încă o cerere." };
/** Câte cereri rezolvate rămân în lista de pe telefon, pe lângă toate cele în așteptare. */
export const SUBSCRIPTIONS_RESOLVED_SHOWN = 50;

/** Perioada propusă la activare: aceeași pe care fereastra de pe site o completează singură (de azi, pe termenul cerut). */
export function subscriptionWindow(term: string, today?: string): { starts: string; expires: string; startDay: string; expiryDay: string } {
  const dates = defaultSubscriptionDates((term === "12m" ? "12m" : "30d") as PaidTerm, today);
  return { starts: `${dates.start}T00:00:00.000Z`, expires: `${dates.expires}T23:59:59.999Z`, startDay: day(dates.start) ?? dates.start, expiryDay: day(dates.expires) ?? dates.expires };
}

export function toMobileSubscriptionRow(row: SubscriptionListRow, today?: string) {
  const status = SUBSCRIPTION_STATUS[row.status] ?? { label: row.status, tone: "quiet" as Tone };
  const pending = row.status === "pending";
  const asked = `${planLabel(row.plan)} · ${paidTermLabel(row.term)}`;
  const current = clean(row.organizations?.plan);
  const expires = day(row.organizations?.subscription_expires_at);
  const window = subscriptionWindow(row.term, today);
  const reason = clean(row.rejection_reason);
  return {
    id: row.id,
    agencyName: row.organizationName,
    requestedPlan: asked,
    price: `${planPriceLabel(row.plan, row.term, row.legacyPricePlan)}${keepsLegacyPrice(row.plan, row.legacyPricePlan) ? " · preț păstrat" : ""}`,
    currentPlan: current ? `${planLabel(current)}${expires ? ` · expiră pe ${expires}` : ""}` : "Necunoscut",
    requester: `${row.requestedByName} · ${dayTime(row.requested_at) ?? "–"}`,
    note: clean(row.note),
    pending,
    statusLabel: status.label,
    statusTone: status.tone,
    resolved: pending ? null : `${status.label}${day(row.reviewed_at) ? ` pe ${day(row.reviewed_at)}` : ""}.${reason ? ` Motiv: ${reason}` : ""}`,
    approve: pending
      ? {
          question: `Activezi abonamentul ${asked} pentru „${row.organizationName}”?`,
          warning: `Începe pe ${window.startDay} și expiră pe ${window.expiryDay}. Alte date se pot alege doar pe site.`,
          confirm: "Activează abonamentul",
          busy: "Se activează…",
        }
      : null,
    reject: pending
      ? { question: `Respingi cererea de abonament a agenției „${row.organizationName}”?`, warning: null, confirm: "Respinge cererea", busy: "Se respinge…", reasonLabel: "Motivul respingerii", reasonRequired: true, reasonMax: PLATFORM_REASON_MAX }
      : null,
  };
}

/** Toate cererile în așteptare, apoi cele mai noi rezolvate; ordinea primită (cele mai noi întâi) se păstrează în fiecare parte. */
export function subscriptionsForPhone<T extends { status: string }>(rows: readonly T[]): T[] {
  return [...rows.filter((row) => row.status === "pending"), ...rows.filter((row) => row.status !== "pending").slice(0, SUBSCRIPTIONS_RESOLVED_SHOWN)];
}

export const SUBSCRIPTION_REASON_NEEDED = "Completează motivul respingerii.";
export const SUBSCRIPTION_REJECTED = "Cererea a fost respinsă.";
export function subscriptionApproved(expiryDay: string): string {
  return `Abonamentul a fost activat până pe ${expiryDay}.`;
}
export function subscriptionAlready(status: string): string {
  const word = status === "approved" ? "activată" : status === "rejected" ? "respinsă" : status === "cancelled" ? "anulată de agenție" : "rezolvată";
  return `Cererea a fost deja ${word}. Nu s-a schimbat nimic acum.`;
}

/* ---------------------------------- Notificări ---------------------------------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Notificare de administrator: cererea la care duce (`id` lipsește când legătura numește doar lista). `null` pentru restul. */
export function notificationPlatform(link: string | null | undefined): { kind: "registration" | "subscription"; id: string | null } | null {
  const path = safeInternalPath(link);
  if (!path) return null;
  const [route = "", rest = ""] = path.split("?");
  const [query = ""] = rest.split("#");
  const page = (route.split("#")[0] ?? "").replace(/\/+$/, "");
  if (page === "/superadmin/cereri-abonament") {
    const id = new URLSearchParams(query).get("request");
    return { kind: "subscription", id: id && UUID.test(id) ? id.toLowerCase() : null };
  }
  if (page === "/superadmin/agencies" && route.includes("#cereri-inscriere")) return { kind: "registration", id: null };
  return null;
}
