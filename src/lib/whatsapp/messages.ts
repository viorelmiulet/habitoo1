// Texte pentru conectarea WhatsApp Business (sigure pentru browser).
export const WHATSAPP_NOT_CONFIGURED_MESSAGE = "Integrarea WhatsApp nu este încă configurată";

/**
 * Conectarea oficială (Meta) e ascunsă până la finalizarea integrării. Cât e `false`: cardul arată doar
 * conectarea rapidă cu cod QR și serverul refuză pornirea unei conexiuni Meta noi. Conexiunile oficiale
 * deja active rămân vizibile și funcționale (mesaje, șabloane, deconectare).
 */
export const WHATSAPP_OFFICIAL_ENABLED: boolean = false;

export const WHATSAPP_ERROR_MESSAGES = {
  official_disabled: "Conectarea oficială (Meta) nu este disponibilă momentan. Folosește conectarea rapidă cu cod QR.",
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

export type WhatsappProvider = "cloud_api" | "web_gateway";

export type WhatsappConnectionView = {
  provider: WhatsappProvider;
  status: "connected" | "disconnected" | "error" | "pending_qr" | "reconnecting" | "logged_out";
  displayPhoneNumber: string | null;
  displayName: string | null;
  connectedAt: string | null;
  lastError: string | null;
};

export type WhatsappOverview = {
  configured: boolean;
  /** Conectarea rapidă (gateway propriu, cod QR) are secretele puse. */
  gatewayConfigured: boolean;
  appId: string | null;
  configId: string | null;
  graphVersion: string;
  connection: WhatsappConnectionView | null;
};

/** Locul conectării: pagina „WhatsApp”. Toate linkurile spre conectare pornesc de aici. */
export const WHATSAPP_CONNECT_PATH = "/app/whatsapp" as const;
/** Ancora vechiului card din Setări → Integrări; linkurile vechi cu ea ajung în pagina WhatsApp. */
export const WHATSAPP_CARD_ANCHOR = "whatsapp-business";
export function isLegacyWhatsappSettingsLink(hash: string | null | undefined): boolean {
  return (hash ?? "").replace(/^#/, "") === WHATSAPP_CARD_ANCHOR;
}

/** Sugestia de pe Acasă. */
export const WHATSAPP_PROMPT_TEXT = "Conectează WhatsApp și primește mesajele clienților direct în Habitoo";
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

// ── Conectarea rapidă cu cod QR (gateway propriu, WhatsApp Web) ──
export const WHATSAPP_GATEWAY_QR_STEPS = "Deschide WhatsApp pe telefon → Dispozitive asociate → Asociază un dispozitiv → scanează codul";
export const WHATSAPP_GATEWAY_CODE_STEPS = "Dispozitive asociate → Asociază un dispozitiv → Asociază cu numărul de telefon";
export const WHATSAPP_GATEWAY_REPLACE_TEXT = "Conexiunea oficială va fi înlocuită";

export const WHATSAPP_GATEWAY_ERRORS = {
  config: WHATSAPP_NOT_CONFIGURED_MESSAGE,
  no_org: WHATSAPP_ERROR_MESSAGES.no_org,
  phone: "Numărul de telefon nu este valid.",
  start: "Codul nu a putut fi generat. Încearcă din nou.",
  save: "Conexiunea nu a putut fi salvată. Încearcă din nou.",
  disconnect: "Deconectarea nu a reușit. Încearcă din nou.",
} as const;
export type WhatsappGatewayErrorCode = keyof typeof WHATSAPP_GATEWAY_ERRORS;

/** Starea citită direct de la gateway. Codul QR vine doar de aici și nu se salvează nicăieri. */
export type WhatsappGatewayStatus = {
  /** Starea gateway-ului (`connecting`, `qr`, `connected`, `qr_expired`…), `none` fără conexiune, `unavailable` dacă nu răspunde. */
  status: string;
  qr: string | null;
  pairingCode: string | null;
  phone: string | null;
  risk: string | null;
};

/** Cât timp starea e una dintre acestea, cardul întreabă gateway-ul la 3 secunde. */
export const WHATSAPP_GATEWAY_POLL_MS = 3000;
export function shouldPollWhatsappGateway(status: string | null | undefined): boolean {
  return status === "connecting" || status === "qr";
}
