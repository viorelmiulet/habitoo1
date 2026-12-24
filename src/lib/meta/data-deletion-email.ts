/** Emailul către platformă pentru o cerere de ștergere a datelor venită de la Meta. Reguli pure; fără date personale. */
import type { PlatformRequestEmailData } from "../platform-request-email";
import { romaniaDateTime } from "../registration-request-email";

export const META_DELETION_EMAIL_ACTION = "meta.data_deletion_email";
export const metaDeletionStatusUrl = (code: string) => `https://www.habitoo.ro/stergere-date?cod=${code}`;

/** „1 conexiune ștearsă”, „3 conexiuni șterse”, „24 de conexiuni șterse”, „nicio conexiune găsită”. */
export function deletedConnectionsLabel(count: number) {
  if (count <= 0) return "nicio conexiune găsită";
  if (count === 1) return "1 conexiune ștearsă";
  const tail = count % 100;
  return `${count} ${tail === 0 || tail >= 20 ? "de " : ""}conexiuni șterse`;
}

/**
 * Codul de confirmare (24 de cifre hexazecimale), completat cu zerouri până la forma unui UUID: cererea nu are
 * alt identificator, iar dovada din `audit_logs` cere unul. Aceeași cerere dă mereu aceeași valoare.
 */
export function metaDeletionAuditId(code: string) {
  const hex = code.toLowerCase().replace(/[^0-9a-f]/g, "").padEnd(32, "0").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Primește doar codul, numărul de conexiuni, numele agențiilor, starea și ora: identificatorul Meta nu ajunge aici. */
export function metaDataDeletionEmail(request: { code: string; deletedConnections: number; agencies: string[]; status: string; receivedAt: string }): {
  data: PlatformRequestEmailData;
  idempotencyKey: string;
} {
  const agencies = Array.from(new Set(request.agencies.map((name) => name.trim()).filter(Boolean)));
  return {
    data: {
      subject: `Ștergere de date cerută prin Meta: ${deletedConnectionsLabel(request.deletedConnections)}`,
      heading: "Cerere de ștergere a datelor prin Meta",
      rows: [
        { label: "Cod de confirmare", value: request.code },
        { label: "Agenții afectate", value: agencies.length > 0 ? agencies.join(", ") : "niciuna" },
        { label: "Stare", value: request.status === "completed" ? "Finalizată" : "În lucru" },
        { label: "Primită la", value: romaniaDateTime(request.receivedAt) },
      ],
      actionLabel: "Vezi starea cererii",
      actionUrl: metaDeletionStatusUrl(request.code),
    },
    idempotencyKey: `meta-data-deletion-${request.code}`,
  };
}
