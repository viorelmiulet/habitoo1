// Pagina „WhatsApp” (inbox-ul agentului) — părți pure, sigure pentru browser.
import { WHATSAPP_SENT_STATUS_LABELS } from "./templates";

export const WHATSAPP_INBOX_PATH = "/app/whatsapp";
export const WHATSAPP_INBOX_NOT_CONNECTED_TITLE = "WhatsApp nu este conectat";
export const WHATSAPP_INBOX_NOT_CONNECTED_TEXT = "Conectează-ți numărul ca să primești și să trimiți mesaje WhatsApp direct din Habitoo.";

export type WhatsappInboxConversation = {
  phone: string;
  lastAt: string;
  unread: number;
  /** Numele afișat: contact din CRM, apoi lead, apoi numele primit de la WhatsApp, apoi numărul. */
  name: string;
  nameSource: "contact" | "lead" | "whatsapp" | "phone";
  waName: string | null;
  contactId: string | null;
  leadId: string | null;
  last: { direction: "inbound" | "outbound"; text: string; status: string };
};

export type WhatsappInboxView = {
  userId: string;
  connected: boolean;
  provider: "cloud_api" | "web_gateway" | null;
  conversations: WhatsappInboxConversation[];
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Un rând din `whatsapp_inbox()` → conversația din listă. */
export function mapInboxRow(r: Record<string, unknown>): WhatsappInboxConversation {
  const phone = String(r["phone"] ?? "");
  const contactId = str(r["contact_id"]);
  const leadId = str(r["lead_id"]);
  const contactName = contactId ? str(r["contact_name"]) : null;
  const leadName = leadId ? str(r["lead_name"]) : null;
  const waName = str(r["wa_name"]);
  const [name, nameSource] = contactName
    ? ([contactName, "contact"] as const)
    : leadName
      ? ([leadName, "lead"] as const)
      : waName
        ? ([waName, "whatsapp"] as const)
        : ([phone, "phone"] as const);
  const template = str(r["last_template"]);
  const type = str(r["last_type"]);
  const text = str(r["last_body"]) ?? (template ? `Șablon · ${template}` : type ? `[${type}]` : "[mesaj]");
  return {
    phone,
    lastAt: String(r["last_at"] ?? ""),
    unread: Number(r["unread"] ?? 0) || 0,
    name,
    nameSource,
    waName,
    contactId,
    leadId,
    last: { direction: r["last_direction"] === "outbound" ? "outbound" : "inbound", text, status: String(r["last_status"] ?? "") },
  };
}

/** Starea ultimului mesaj trimis, ca în conversație. `null` când ultimul mesaj e al clientului. */
export function whatsappInboxStatusLabel(c: WhatsappInboxConversation, viaGateway: boolean): string | null {
  if (c.last.direction !== "outbound") return null;
  if (viaGateway && c.last.status === "failed") return "Eșuat";
  return WHATSAPP_SENT_STATUS_LABELS[c.last.status] ?? "Trimis";
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Căutare după nume (fără diacritice) sau după cifrele numărului. */
export function filterWhatsappInbox(list: WhatsappInboxConversation[], query: string): WhatsappInboxConversation[] {
  const q = fold(query.trim());
  if (!q) return list;
  const digits = q.replace(/\D/g, "");
  return list.filter(
    (c) => fold(c.name).includes(q) || (c.waName ? fold(c.waName).includes(q) : false) || (digits.length >= 2 && c.phone.replace(/\D/g, "").includes(digits)),
  );
}

export type WhatsappCreatePrefill = { telefon?: string; nume?: string };

/** Numărul și numele trimise către formularele existente „Contact nou” / „Lead nou”. */
export function whatsappCreatePrefill(c: { phone: string; waName?: string | null }): { new: true } & WhatsappCreatePrefill {
  const nume = c.waName?.trim();
  return { new: true, telefon: c.phone, ...(nume ? { nume } : {}) };
}

/** Citește precompletarea din adresa paginii de contacte sau lead-uri. */
export function readCreatePrefill(search: Record<string, unknown>): WhatsappCreatePrefill {
  const out: WhatsappCreatePrefill = {};
  const telefon = search["telefon"];
  const nume = search["nume"];
  if (typeof telefon === "string" && /^\+?[0-9 ]{6,20}$/.test(telefon.trim())) out.telefon = telefon.trim();
  // TanStack citește un număr fără „+” ca number.
  else if (typeof telefon === "number" && Number.isSafeInteger(telefon) && telefon > 0) out.telefon = String(telefon);
  if (typeof nume === "string" && nume.trim()) out.nume = nume.trim().slice(0, 120);
  return out;
}

/** „Viorel Popescu” → prenume „Viorel”, nume „Popescu”. */
export function splitContactName(full: string | null | undefined): { first: string; last: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

const DAY = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" });

/** Azi: ora; altfel: data. */
export function formatInboxTime(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const day = DAY.format(t);
  return day === DAY.format(now) ? TIME.format(t) : day.slice(0, 5);
}
