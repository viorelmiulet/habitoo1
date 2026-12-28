// Tichetele de suport: categorii, stări, forma datelor și limitele imaginilor, fără server. Folosite de site și de telefon.
export const SUPPORT_CATEGORIES = [
  { id: "technical", label: "Problemă tehnică" },
  { id: "billing", label: "Facturare și abonament" },
  { id: "feature_request", label: "Cerere funcționalitate" },
  { id: "data_import", label: "Date, import și portaluri" },
  { id: "account_access", label: "Cont și acces" },
  { id: "other", label: "Altele" },
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["id"];
export const SUPPORT_CATEGORY_IDS = SUPPORT_CATEGORIES.map((c) => c.id) as [SupportCategory, ...SupportCategory[]];
export type SupportStatus = "open" | "in_progress" | "resolved" | "closed";

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  open: "Deschis",
  in_progress: "În lucru",
  resolved: "Rezolvat",
  closed: "Închis",
};

export const SUPPORT_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  SUPPORT_CATEGORIES.map((c) => [c.id, c.label]),
);

export const SUPPORT_LIMITS = { subjectMin: 4, subjectMax: 160, bodyMin: 10, bodyMax: 5000, replyMin: 2 } as const;

/** Imaginile unui mesaj: câte, cât de mari și unde stau (dosar privat, citit numai de server). */
export const SUPPORT_IMAGES_MAX = 4;
export const SUPPORT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SUPPORT_IMAGE_BUCKET = "crm-documents";
export const SUPPORT_IMAGE_FOLDER = "support-tickets";
export const SUPPORT_IMAGE_TOO_BIG = "Imaginea este prea mare. Alege o imagine de cel mult 5 MB.";
export const SUPPORT_IMAGE_MISSING = "O imagine nu a ajuns la server. Atașeaz-o din nou.";
export const SUPPORT_IMAGES_TOO_MANY = "Poți atașa cel mult 4 imagini la un mesaj.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Calea unei imagini: dosarul tichetului, fișierul numit după mesaj și poziție. */
export function supportImagePath(ticketId: string, messageId: string, index: number): string {
  return `${SUPPORT_IMAGE_FOLDER}/${ticketId.toLowerCase()}/${messageId.toLowerCase()}-${index}.jpg`;
}

/** Mesajul și poziția din numele unui fișier al dosarului; `null` pentru orice alt nume. */
export function supportImageOf(name: string): { messageId: string; index: number } | null {
  const match = /^(.{36})-(\d)\.jpg$/.exec(name);
  if (!match || !UUID.test(match[1] ?? "")) return null;
  const index = Number(match[2]);
  return index < SUPPORT_IMAGES_MAX ? { messageId: (match[1] ?? "").toLowerCase(), index } : null;
}

export type SupportTicketRow = {
  id: string;
  subject: string;
  category: string;
  status: SupportStatus;
  createdAt: string;
  lastMessageAt: string;
  lastReplyByStaff: boolean;
  createdByName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  messageCount: number;
};

export type SupportTicketMessage = {
  id: string;
  body: string;
  createdAt: string;
  isStaff: boolean;
  isInternalNote: boolean;
  senderName: string | null;
  mine: boolean;
  /** Imaginile atașate din aplicația de telefon, ca adrese temporare; lipsește la mesajele fără imagini. */
  images?: string[];
};

export type SupportTicketDetail = SupportTicketRow & {
  contextPath: string | null;
  messages: SupportTicketMessage[];
  canReply: boolean;
};
