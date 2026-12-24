/** Emailul către platformă pentru o cerere de înscriere: conținut, `replyTo` și cheia de idempotență. Reguli pure. */
import { planLabel } from "./plans";
import { replyAddress, type PlatformRequestEmailData } from "./platform-request-email";
import { registrationAnafLine } from "./registration-request-anaf";

export interface RegistrationEmailRequest {
  id: string;
  updated_at: string;
  agency_name: string;
  legal_name: string;
  cui: string;
  trade_registry_number: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  requested_plan: string;
  requested_term: string;
  anaf_status: string | null;
  anaf_inactive_since: string | null;
  anaf_verified_at: string | null;
}

export const REGISTRATION_REQUESTS_URL = "https://crm.habitoo.ro/superadmin/agencies";
export const REGISTRATION_EMAIL_ACTION = "registration.request_email";

const ROMANIA_TIME = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** „24.12.2026, 22:14”, ora României. */
export function romaniaDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const part = Object.fromEntries(ROMANIA_TIME.formatToParts(date).map((p) => [p.type, p.value]));
  return `${part["day"]}.${part["month"]}.${part["year"]}, ${part["hour"]}:${part["minute"]}`;
}

export function registrationEmail(request: RegistrationEmailRequest): { data: PlatformRequestEmailData; idempotencyKey: string; replyTo: string | null } {
  const anaf = registrationAnafLine(request)?.replace(/^ANAF: /, "") ?? "Fără verificare salvată";
  return {
    data: {
      subject: `Cerere de înscriere: ${request.agency_name} (CUI ${request.cui})`,
      heading: "Cerere nouă de înscriere",
      rows: [
        { label: "Agenție", value: request.agency_name },
        { label: "Denumire legală", value: request.legal_name },
        { label: "CUI", value: request.cui },
        { label: "Nr. Registrul Comerțului", value: request.trade_registry_number },
        { label: "Persoană de contact", value: request.full_name },
        { label: "Telefon", value: request.phone?.trim() || "—" },
        { label: "Email", value: request.email?.trim() || "—" },
        { label: "Plan cerut și perioadă", value: `${planLabel(request.requested_plan)} · ${request.requested_term === "12m" ? "anual" : "lunar"}` },
        { label: "Stare la ANAF", value: anaf },
        { label: "Trimisă la", value: romaniaDateTime(request.updated_at) },
      ],
      actionLabel: "Vezi cererea",
      actionUrl: REGISTRATION_REQUESTS_URL,
    },
    // `updated_at` se schimbă la retrimiterea după respingere: email nou; aceeași trimitere, aceeași cheie.
    idempotencyKey: `registration-request-${request.id}-${request.updated_at}`,
    replyTo: replyAddress(request.email),
  };
}
