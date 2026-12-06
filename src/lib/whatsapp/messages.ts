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
