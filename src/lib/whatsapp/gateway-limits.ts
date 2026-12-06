// Conexiunea WhatsApp prin cod QR: limitele de ritm și textele pentru agent (sigure pentru browser).
// Limitele se schimbă doar aici; baza de date le primește la fiecare trimitere.
export const WHATSAPP_GATEWAY_LIMITS = {
  /** Pauza minimă între două mesaje trimise din Habitoo. */
  minIntervalSeconds: 5,
  /** Mesaje trimise din Habitoo într-o oră. */
  maxPerHour: 30,
  /** Conversații noi în 24 de ore: numere cu care agentul nu a schimbat niciodată vreun mesaj. */
  maxNewConversationsPerDay: 20,
} as const;

export type WhatsappGatewayRateRule = "interval" | "hour" | "new_conversations";

export const WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE = "WhatsApp nu este conectat. Reconectează din Setări → Integrări.";
export const WHATSAPP_GATEWAY_TEMPLATES_MESSAGE = "Șabloanele sunt disponibile doar pentru conectarea oficială (Meta).";
export const WHATSAPP_GATEWAY_TIMEOUT_MESSAGE = "Nu știm sigur dacă mesajul a plecat. Verifică pe telefon înainte de a retrimite.";
export const WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE = "Mesajul nu a putut fi trimis. Încearcă din nou.";

/** „de” între număr și substantiv când ultimele două cifre sunt 00 sau 20–99. */
function count(n: number, one: string, many: string): string {
  if (n === 1) return `${one}`;
  const last = n % 100;
  return `${n} ${last === 0 || last >= 20 ? "de " : ""}${many}`;
}

/** Timpul rămas, rotunjit în sus la unitatea potrivită. */
export function formatWhatsappWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return count(s, "o secundă", "secunde");
  if (s < 3600) return count(Math.ceil(s / 60), "un minut", "minute");
  return count(Math.ceil(s / 3600), "o oră", "ore");
}

export function whatsappGatewayRateMessage(rule: WhatsappGatewayRateRule, waitSeconds: number): string {
  const wait = formatWhatsappWait(waitSeconds);
  const l = WHATSAPP_GATEWAY_LIMITS;
  if (rule === "interval") return `Trimiți prea repede. Mai așteaptă ${wait} înainte de următorul mesaj.`;
  if (rule === "hour") return `Ai atins limita de ${l.maxPerHour} de mesaje pe oră. Poți trimite din nou peste ${wait}.`;
  return `Ai atins limita de ${l.maxNewConversationsPerDay} de conversații noi pe zi. Poți scrie unui număr nou peste ${wait}.`;
}

/** Eroarea unui mesaj eșuat prin gateway (`status_errors = {error, detail}`), fără detaliile tehnice. */
export function whatsappGatewayFailureMessage(errors: unknown): string | null {
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return null;
  const code = (errors as Record<string, unknown>)["error"];
  if (typeof code !== "string") return null;
  return code === "timeout" ? WHATSAPP_GATEWAY_TIMEOUT_MESSAGE : WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE;
}
