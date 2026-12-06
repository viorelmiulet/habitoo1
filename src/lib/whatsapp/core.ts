/**
 * WhatsApp Business — părți pure (fără rețea, fără DB), testabile.
 * Nu conține niciun secret; cheile se primesc ca parametri doar pe server.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Verifică `X-Hub-Signature-256` (HMAC-SHA256 cu App Secret peste corpul brut). */
export function verifyHubSignature(rawBody: string, header: string | null | undefined, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const m = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!m) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  return safeEqual(Buffer.from(m[1]!, "hex"), expected);
}

/** Verificarea GET a webhook-ului: întoarce `hub.challenge` doar cu tokenul corect. */
export function verifyWebhookChallenge(params: URLSearchParams, verifyToken: string | null | undefined): string | null {
  if (!verifyToken) return null;
  if (params.get("hub.mode") !== "subscribe") return null;
  const given = params.get("hub.verify_token") ?? "";
  const challenge = params.get("hub.challenge");
  if (!challenge) return null;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(verifyToken).digest();
  return safeEqual(a, b) ? challenge : null;
}

export function bodySha256(rawBody: string): string {
  return createHash("sha256").update(rawBody, "utf8").digest("hex");
}

/** Numărul WhatsApp (`wa_id`, doar cifre) în format E.164. */
export function toE164(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const digits = String(value).replace(/\D/g, "").replace(/^00/, "");
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

export type WhatsappMessageItem = {
  kind: "message";
  phoneNumberId: string;
  waMessageId: string;
  /** inbound = primit de la client; outbound = ecou din aplicația de pe telefon. */
  direction: "inbound" | "outbound";
  customerPhone: string | null;
  customerName: string | null;
  messageType: string | null;
  body: string | null;
  timestamp: string | null;
  raw: Record<string, unknown>;
};

export type WhatsappStatusItem = {
  kind: "status";
  phoneNumberId: string;
  waMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  recipientPhone: string | null;
  timestamp: string | null;
  errors: unknown[] | null;
};

/** Meta a aprobat, respins sau schimbat starea unui șablon (`message_template_status_update`). */
export type WhatsappTemplateStatusItem = {
  kind: "template_status";
  wabaId: string;
  templateId: string | null;
  name: string | null;
  language: string | null;
  event: string;
  reason: string | null;
};

export type WhatsappItem = WhatsappMessageItem | WhatsappStatusItem | WhatsappTemplateStatusItem;

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function isoFromSeconds(v: unknown): string | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString();
}

function messageText(m: Rec): string | null {
  const type = str(m["type"]);
  const text = rec(m["text"]);
  if (text && str(text["body"])) return str(text["body"]);
  if (type) {
    const media = rec(m[type]);
    if (media && str(media["caption"])) return str(media["caption"]);
  }
  const button = rec(m["button"]);
  if (button && str(button["text"])) return str(button["text"]);
  const interactive = rec(m["interactive"]);
  if (interactive) {
    const reply = rec(interactive["button_reply"]) ?? rec(interactive["list_reply"]);
    if (reply && str(reply["title"])) return str(reply["title"]);
  }
  return null;
}

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

/** Extrage mesajele primite, ecourile și stările dintr-o notificare Meta. Restul se ignoră. */
export function parseWhatsappWebhook(payload: unknown): WhatsappItem[] {
  const root = rec(payload);
  if (!root || root["object"] !== "whatsapp_business_account") return [];
  const out: WhatsappItem[] = [];
  for (const e of arr(root["entry"])) {
    for (const c of arr(rec(e)?.["changes"])) {
      const change = rec(c);
      const value = rec(change?.["value"]);
      if (change && value && change["field"] === "message_template_status_update") {
        const wabaId = str(rec(e)?.["id"]);
        const event = str(value["event"]);
        const tid = value["message_template_id"];
        if (wabaId && event) {
          out.push({
            kind: "template_status",
            wabaId,
            templateId: typeof tid === "number" || typeof tid === "string" ? String(tid) : null,
            name: str(value["message_template_name"]),
            language: str(value["message_template_language"]),
            event,
            reason: str(value["reason"]),
          });
        }
        continue;
      }
      const phoneNumberId = str(rec(value?.["metadata"])?.["phone_number_id"]);
      if (!change || !value || !phoneNumberId) continue;
      const field = change["field"];

      if (field === "messages") {
        const names = new Map<string, string>();
        for (const ct of arr(value["contacts"])) {
          const r = rec(ct);
          const waId = str(r?.["wa_id"]);
          const name = str(rec(r?.["profile"])?.["name"]);
          if (waId && name) names.set(waId, name);
        }
        for (const raw of arr(value["messages"])) {
          const m = rec(raw);
          const id = str(m?.["id"]);
          if (!m || !id) continue;
          const from = str(m["from"]);
          out.push({
            kind: "message",
            phoneNumberId,
            waMessageId: id,
            direction: "inbound",
            customerPhone: toE164(from),
            customerName: from ? (names.get(from) ?? null) : null,
            messageType: str(m["type"]),
            body: messageText(m),
            timestamp: isoFromSeconds(m["timestamp"]),
            raw: m,
          });
        }
        for (const raw of arr(value["statuses"])) {
          const s = rec(raw);
          const id = str(s?.["id"]);
          const status = str(s?.["status"]);
          if (!s || !id || !status || !STATUSES.has(status)) continue;
          const errors = arr(s["errors"]);
          out.push({
            kind: "status",
            phoneNumberId,
            waMessageId: id,
            status: status as WhatsappStatusItem["status"],
            recipientPhone: toE164(s["recipient_id"]),
            timestamp: isoFromSeconds(s["timestamp"]),
            errors: errors.length ? errors : null,
          });
        }
      } else if (field === "smb_message_echoes") {
        for (const raw of arr(value["message_echoes"])) {
          const m = rec(raw);
          const id = str(m?.["id"]);
          if (!m || !id) continue;
          out.push({
            kind: "message",
            phoneNumberId,
            waMessageId: id,
            direction: "outbound",
            customerPhone: toE164(m["to"]),
            customerName: null,
            messageType: str(m["type"]),
            body: messageText(m),
            timestamp: isoFromSeconds(m["timestamp"]),
            raw: m,
          });
        }
      }
    }
  }
  return out;
}
