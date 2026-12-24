/**
 * „Cerere către platformă”: emailul care anunță căsuța platformei că o cerere așteaptă în SuperAdmin.
 * Reguli pure, comune tuturor felurilor de cereri (înscriere, activare de portal, suport); fără bază de date.
 */
export interface PlatformRequestRow {
  label: string;
  value: string;
}
export interface PlatformRequestEmailData {
  subject: string;
  heading: string;
  rows: PlatformRequestRow[];
  /** Text liber al solicitantului, afișat sub rânduri. */
  note?: string;
  actionLabel: string;
  actionUrl: string;
  /** O propoziție afișată sub buton. */
  actionNote?: string;
}
export interface PlatformEmailDelivery {
  to: string;
  /** Din id-ul evenimentului, niciodată dintr-o adresă sau un nume. */
  idempotencyKey: string;
  replyTo?: string;
}
export interface PlatformEmailEvidence {
  status: "sent" | "failed" | "suppressed";
  sentAt: string | null;
  to: string;
  subject: string;
}

export function platformRequestText(data: PlatformRequestEmailData) {
  const rows = data.rows.map((row) => `${row.label}: ${row.value}`).join("\n");
  return `${data.subject}\n\n${rows}\n${data.note ? `\n${data.note}\n` : ""}\n${data.actionLabel}: ${data.actionUrl}${data.actionNote ? `\n\n${data.actionNote}` : ""}`;
}

/** O adresă la care se poate răspunde; altfel emailul pleacă fără `replyTo`. */
export function replyAddress(email: string | null | undefined): string | null {
  const value = email?.trim() ?? "";
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value) ? value : null;
}

/**
 * Trimite o singură dată și înregistrează rezultatul. Nu aruncă niciodată: o trimitere eșuată sau o dovadă
 * care nu s-a putut scrie nu strică cererea celui care a făcut-o.
 */
export async function sendPlatformRequestEmail(
  data: PlatformRequestEmailData,
  delivery: PlatformEmailDelivery,
  deps: {
    send: (data: PlatformRequestEmailData, delivery: PlatformEmailDelivery) => Promise<{ sent: boolean }>;
    save: (evidence: PlatformEmailEvidence) => Promise<void>;
    now: () => string;
  },
): Promise<PlatformEmailEvidence> {
  let status: PlatformEmailEvidence["status"];
  try {
    status = (await deps.send(data, delivery)).sent ? "sent" : "suppressed";
  } catch {
    status = "failed";
  }
  const evidence: PlatformEmailEvidence = { status, sentAt: status === "sent" ? deps.now() : null, to: delivery.to, subject: data.subject };
  try {
    await deps.save(evidence);
  } catch {
    console.error("[platform-request] Email outcome could not be recorded");
  }
  return evidence;
}
