// Șabloane și conversații WhatsApp — părți pure, sigure pentru browser.
import { z } from "zod";

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WHATSAPP_WINDOW_EXPIRED_MESSAGE = "Fereastra de 24 de ore a expirat. Trimite un șablon aprobat.";
export const WHATSAPP_NOT_CONNECTED_MESSAGE = "Conectează WhatsApp în Setări → Integrări";
export const WHATSAPP_NO_PHONE_MESSAGE = "Adaugă un număr de telefon valid pentru a trimite mesaje WhatsApp.";
export const WHATSAPP_TEMPLATE_NOT_APPROVED_MESSAGE = "Șablonul nu este aprobat încă. Pot fi trimise doar șabloanele aprobate.";
export const WHATSAPP_MAX_TEXT = 4096;

/** Fereastra de 24 de ore se numără de la ultimul mesaj al clientului. */
export function isWithinWhatsappWindow(lastInboundAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!lastInboundAt) return false;
  const t = Date.parse(lastInboundAt);
  return Number.isFinite(t) && now - t < WHATSAPP_WINDOW_MS && now >= t - 5 * 60 * 1000;
}

/** Număr introdus de agent → E.164 (`+40…`). Numerele românești fără prefix primesc +40. */
export function normalizeWhatsappPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const plus = raw.trim().startsWith("+");
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  if (!plus) {
    if (d.startsWith("00")) d = d.slice(2);
    else if (/^0[237]\d{8}$/.test(d)) d = `40${d.slice(1)}`;
    else if (/^[237]\d{8}$/.test(d)) d = `40${d}`;
  }
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}

export const WHATSAPP_TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING"] as const;
export type WhatsappTemplateCategory = (typeof WHATSAPP_TEMPLATE_CATEGORIES)[number];
export const WHATSAPP_TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
  UTILITY: "Utility",
  MARKETING: "Marketing",
  AUTHENTICATION: "Authentication",
};
export const WHATSAPP_TEMPLATE_LANGUAGE = "ro";
export const WHATSAPP_LANGUAGE_LABELS: Record<string, string> = { ro: "Română", en: "Engleză", en_US: "Engleză (SUA)", en_GB: "Engleză (UK)" };

export const WHATSAPP_TEMPLATE_STATUS_LABELS: Record<string, string> = {
  approved: "Aprobat",
  pending: "În analiză",
  in_appeal: "În analiză",
  rejected: "Respins",
  paused: "Pus pe pauză",
  disabled: "Dezactivat",
  flagged: "Semnalat",
  reinstated: "Aprobat",
  archived: "Arhivat",
};
export const whatsappTemplateStatusLabel = (s: string) => WHATSAPP_TEMPLATE_STATUS_LABELS[s.toLowerCase()] ?? s;

const REJECT_REASONS: Record<string, string> = {
  ABUSIVE_CONTENT: "Conținut abuziv",
  INVALID_FORMAT: "Format invalid (variabile sau exemple greșite)",
  PROMOTIONAL: "Conținut promoțional într-un șablon care nu e de marketing",
  TAG_CONTENT_MISMATCH: "Categoria aleasă nu corespunde conținutului",
  SCAM: "Conținut considerat înșelător",
  INCORRECT_CATEGORY: "Categorie greșită",
};
export function whatsappRejectReasonLabel(reason: string | null | undefined): string | null {
  if (!reason || reason === "NONE") return null;
  return REJECT_REASONS[reason] ?? reason;
}

/** Numerele variabilelor `{{n}}` din text, în ordinea apariției, fără dubluri. */
export function templateVariables(body: string): number[] {
  const out: number[] = [];
  for (const m of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
    const n = Number(m[1]);
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

export const whatsappTemplateInput = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Completează numele șablonului.")
      .max(512, "Numele este prea lung.")
      .regex(/^[a-z][a-z0-9_]*$/, "Numele poate conține doar litere mici, cifre și „_” și începe cu o literă."),
    category: z.enum(WHATSAPP_TEMPLATE_CATEGORIES),
    body: z.string().trim().min(1, "Completează corpul mesajului.").max(1024, "Corpul mesajului are maximum 1024 de caractere."),
    examples: z.array(z.string().trim().min(1, "Completează un exemplu pentru fiecare variabilă.").max(200)).max(20),
    footer: z.string().trim().max(60, "Footerul are maximum 60 de caractere.").optional(),
  })
  .superRefine((v, ctx) => {
    const vars = templateVariables(v.body);
    const expected = vars.map((_, i) => i + 1);
    if (vars.slice().sort((a, b) => a - b).join(",") !== expected.join(",")) {
      ctx.addIssue({ code: "custom", path: ["body"], message: "Variabilele trebuie numerotate în ordine: {{1}}, {{2}}, {{3}}…" });
    }
    if (v.examples.length !== vars.length) {
      ctx.addIssue({ code: "custom", path: ["examples"], message: "Completează un exemplu pentru fiecare variabilă." });
    }
    if (/^\s*\{\{\s*\d+\s*\}\}/.test(v.body) || /\{\{\s*\d+\s*\}\}\s*$/.test(v.body)) {
      ctx.addIssue({ code: "custom", path: ["body"], message: "Mesajul nu poate începe sau se termina cu o variabilă." });
    }
    if (v.footer && /\{\{/.test(v.footer)) {
      ctx.addIssue({ code: "custom", path: ["footer"], message: "Footerul nu poate conține variabile." });
    }
  });
export type WhatsappTemplateInput = z.infer<typeof whatsappTemplateInput>;

/** Corpul cererii `POST /{waba_id}/message_templates`. */
export function buildTemplateCreateBody(input: WhatsappTemplateInput): Record<string, unknown> {
  const body: Record<string, unknown> = { type: "BODY", text: input.body };
  if (input.examples.length) body["example"] = { body_text: [input.examples] };
  const components: Record<string, unknown>[] = [body];
  if (input.footer) components.push({ type: "FOOTER", text: input.footer });
  return { name: input.name, language: WHATSAPP_TEMPLATE_LANGUAGE, category: input.category, components };
}

/** Textul șablonului cu variabilele completate. */
export function renderTemplateBody(body: string, values: readonly string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n: string) => values[Number(n) - 1] ?? m);
}

/** Corpul cererii `POST /{phone_number_id}/messages` pentru un mesaj text. */
export function buildTextMessageBody(toE164: string, text: string): Record<string, unknown> {
  return { messaging_product: "whatsapp", recipient_type: "individual", to: toE164.replace(/\D/g, ""), type: "text", text: { preview_url: false, body: text } };
}

/** Corpul cererii `POST /{phone_number_id}/messages` pentru un șablon aprobat. */
export function buildTemplateMessageBody(toE164: string, name: string, language: string, values: readonly string[]): Record<string, unknown> {
  const template: Record<string, unknown> = { name, language: { code: language } };
  if (values.length) template["components"] = [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }];
  return { messaging_product: "whatsapp", recipient_type: "individual", to: toE164.replace(/\D/g, ""), type: "template", template };
}

type Rec = Record<string, unknown>;
/** Textul și footerul dintr-un șablon întors de Meta. */
export function templateTexts(components: unknown): { body: string | null; footer: string | null } {
  let body: string | null = null;
  let footer: string | null = null;
  for (const c of Array.isArray(components) ? (components as Rec[]) : []) {
    const type = typeof c?.["type"] === "string" ? (c["type"] as string).toUpperCase() : "";
    const text = typeof c?.["text"] === "string" ? (c["text"] as string) : null;
    if (type === "BODY") body = text;
    if (type === "FOOTER") footer = text;
  }
  return { body, footer };
}

export type WhatsappTemplateView = {
  id: string;
  name: string;
  category: string;
  language: string;
  status: string;
  rejectedReason: string | null;
  body: string | null;
  footer: string | null;
  variableCount: number;
};

export type WhatsappTemplatesResult = { connected: boolean; userId: string; templates: WhatsappTemplateView[]; syncError: string | null };

export type WhatsappChatMessage = {
  id: string;
  direction: "inbound" | "outbound";
  origin: string;
  body: string | null;
  messageType: string | null;
  templateName: string | null;
  status: string;
  at: string;
  error: string | null;
};

export type WhatsappConversationView = {
  userId: string;
  /** Metoda de conectare a agentului; `null` fără conexiune. Prin cod QR nu există fereastra de 24 de ore și nici șabloane. */
  provider?: "cloud_api" | "web_gateway" | null;
  connected: boolean;
  phone: string | null;
  lastInboundAt: string | null;
  /** Mesaje primite pe care agentul nu le-a deschis încă. */
  unread?: number;
  messages: WhatsappChatMessage[];
};

/** `phone`: client fără fișă identificabilă; conversația se deschide după număr. */
export type WhatsappTarget = { contactId: string } | { leadId: string } | { phone: string };

export const WHATSAPP_SENT_STATUS_LABELS: Record<string, string> = {
  pending: "Se trimite…",
  accepted: "Trimis",
  unknown: "Trimis",
  sent: "Trimis",
  delivered: "Livrat",
  read: "Citit",
  failed: "Netrimis",
};
