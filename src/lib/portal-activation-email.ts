/** Emailurile către platformă pentru activările de portal: cerere, activare automată și activare făcută de agenție. Reguli pure. */
import type { NotifyOutcome } from "./portals/imospot-key-request";
import { replyAddress, type PlatformRequestEmailData } from "./platform-request-email";
import { romaniaDateTime } from "./registration-request-email";

export const PORTAL_REQUESTS_URL = "https://crm.habitoo.ro/superadmin/portals";
export const PORTAL_REQUEST_EMAIL_ACTION = "portal.activation_request_email";
export const PORTAL_SELF_ACTIVATION_EMAIL_ACTION = "portal.self_activation_email";

export interface PortalEmailPerson {
  name: string | null;
  email: string | null;
}
export interface PortalEmail {
  data: PlatformRequestEmailData;
  idempotencyKey: string;
  replyTo: string | null;
}

/** „Nume (email)”, doar ce există. */
export function personLine(person: PortalEmailPerson) {
  const name = person.name?.trim() ?? "";
  const email = person.email?.trim() ?? "";
  if (name && email) return `${name} (${email})`;
  return name || email || "—";
}

/** Ce s-a întâmplat cu emailul către furnizor, la o cerere aprobată automat. */
export function providerNotifyLine(outcome: NotifyOutcome | null) {
  if (!outcome) return "Eșuat";
  if (outcome.status === "sent") return "Trimis";
  if (outcome.status === "skipped") return outcome.reason === "already_sent" ? "Trimis anterior" : "Netrimis";
  if (outcome.status === "incomplete") return `Netrimis: lipsesc date ale firmei (${outcome.missing.join(", ")})`;
  if (outcome.status === "no_recipient") return "Netrimis: destinatar nesetat";
  return `Eșuat: ${outcome.error.slice(0, 200)}`;
}

export function portalActivationRequestEmail(request: {
  id: string;
  portalName: string;
  agencyName: string;
  requester: PortalEmailPerson;
  note: string | null;
  /** Portal cu cerere de cheie: cererea e aprobată la creare, iar emailul către furnizor pleacă pe loc. */
  auto: boolean;
  providerNotify: NotifyOutcome | null;
  requestedAt: string;
}): PortalEmail {
  const note = request.note?.trim() ?? "";
  return {
    data: {
      subject: `${request.auto ? "Activare automată" : "Cerere de activare"}: ${request.portalName} – ${request.agencyName}`,
      heading: request.auto ? "Portal activat automat" : "Cerere nouă de activare",
      rows: [
        { label: "Agenție", value: request.agencyName },
        { label: "Portal", value: request.portalName },
        { label: "Solicitant", value: personLine(request.requester) },
        ...(note ? [{ label: "Notă", value: note }] : []),
        { label: "Stare", value: request.auto ? "Aprobată automat" : "În așteptare" },
        ...(request.auto ? [{ label: "Email către furnizor", value: providerNotifyLine(request.providerNotify) }] : []),
        { label: "Trimisă la", value: romaniaDateTime(request.requestedAt) },
      ],
      actionLabel: "Vezi cererile",
      actionUrl: PORTAL_REQUESTS_URL,
    },
    // O cerere, un email: a doua apăsare nu creează altă cerere și nu ajunge aici.
    idempotencyKey: `portal-activation-request-${request.id}`,
    replyTo: replyAddress(request.requester.email),
  };
}

export function portalSelfActivationEmail(activation: {
  /** Conexiunea agenției cu portalul; împreună cu ora, numește această activare. */
  connectionId: string;
  portalName: string;
  agencyName: string;
  actor: PortalEmailPerson;
  at: string;
}): PortalEmail {
  return {
    data: {
      subject: `Activare făcută de agenție: ${activation.portalName} – ${activation.agencyName}`,
      heading: "Portal activat de agenție",
      rows: [
        { label: "Agenție", value: activation.agencyName },
        { label: "Portal", value: activation.portalName },
        { label: "Activat de", value: personLine(activation.actor) },
        { label: "La", value: romaniaDateTime(activation.at) },
      ],
      actionLabel: "Vezi portalurile",
      actionUrl: PORTAL_REQUESTS_URL,
    },
    // O reactivare după dezactivare este alt eveniment: ora intră în cheie.
    idempotencyKey: `portal-self-activation-${activation.connectionId}-${activation.at}`,
    replyTo: null,
  };
}
