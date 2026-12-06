// Texte pentru conectarea WhatsApp Business (sigure pentru browser).
export const WHATSAPP_NOT_CONFIGURED_MESSAGE = "Integrarea WhatsApp nu este încă configurată";

export const WHATSAPP_ERROR_MESSAGES = {
  config: WHATSAPP_NOT_CONFIGURED_MESSAGE,
  no_org: "Contul tău nu aparține unei agenții.",
  exchange_failed: "Conectarea la WhatsApp a eșuat. Încearcă din nou.",
  phone_mismatch: "Numărul ales nu a putut fi confirmat în contul WhatsApp Business. Încearcă din nou.",
  phone_taken: "Acest număr de WhatsApp este deja conectat de alt utilizator Habitoo.",
  subscribe_failed: "Numărul a fost conectat, dar primirea mesajelor nu a putut fi activată. Încearcă din nou.",
  no_phone: "Conectarea s-a încheiat fără un număr de telefon. Reia conectarea și alege numărul.",
  cancelled: "Conectarea WhatsApp a fost întreruptă.",
  sdk: "Fereastra de conectare Facebook nu a putut fi încărcată. Verifică blocarea reclamelor și încearcă din nou.",
} as const;

export type WhatsappErrorCode = keyof typeof WHATSAPP_ERROR_MESSAGES;

export type WhatsappConnectionView = {
  status: "connected" | "disconnected" | "error";
  displayPhoneNumber: string | null;
  displayName: string | null;
  connectedAt: string | null;
  lastError: string | null;
};

export type WhatsappOverview = {
  configured: boolean;
  appId: string | null;
  configId: string | null;
  graphVersion: string;
  connection: WhatsappConnectionView | null;
};

/** Locul cardului „WhatsApp Business”: Setări → Integrări. Toate linkurile spre card pornesc de aici. */
export const WHATSAPP_SETTINGS_TAB = "integrations";
export const WHATSAPP_CARD_ANCHOR = "whatsapp-business";

/** Sugestia de pe Acasă. */
export const WHATSAPP_PROMPT_TEXT = "Conectează WhatsApp Business și primește mesajele clienților direct în Habitoo";
export const WHATSAPP_PROMPT_ACTION_KEY = "whatsapp:connect";
export const WHATSAPP_PROMPT_SNOOZE_DAYS = 30;

/** Sugestia apare doar când integrarea e configurată, agentul nu e conectat și nu a ales „Nu acum” în ultimele 30 de zile. */
export function shouldShowWhatsappPrompt(input: {
  configured: boolean;
  connected: boolean;
  snoozedUntil: string | null;
  now: Date;
}): boolean {
  if (!input.configured || input.connected) return false;
  if (!input.snoozedUntil) return true;
  const until = Date.parse(input.snoozedUntil);
  return !Number.isFinite(until) || until <= input.now.getTime();
}

export function whatsappPromptSnoozeUntil(now: Date): string {
  return new Date(now.getTime() + WHATSAPP_PROMPT_SNOOZE_DAYS * 86_400_000).toISOString();
}
