/**
 * WhatsApp prin gateway propriu (WhatsApp Web, cod QR) — părți pure, testabile:
 * verificarea semnăturii și transformarea fiecărui eveniment într-o scriere.
 * Nu citește secrete; cheia se primește ca parametru doar pe server.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { toE164 } from "./core";

export const GATEWAY_MAX_AGE_MS = 5 * 60 * 1000;
export const GATEWAY_LOGGED_OUT_MESSAGE = "Telefonul a fost deconectat sau numărul a fost restricționat";
export const GATEWAY_RISK_MESSAGE = "Risc ridicat de blocare — redu numărul de mesaje";

/** Momentul din antet sau din eveniment: secunde, milisecunde sau dată ISO. */
export function gatewayTime(value: unknown): number | null {
  if (typeof value === "number" || (typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim()))) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
  }
  if (typeof value === "string" && value.trim()) {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/**
 * `x-habitoo-signature` = "sha256=" + hex(HMAC_SHA256(secret, `${timestamp}.${corp brut}`)).
 * Momentul din antet trebuie să fie în ultimele 5 minute; comparare în timp constant.
 */
export function verifyGatewaySignature(
  rawBody: string,
  timestampHeader: string | null | undefined,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!secret || !timestampHeader || !signatureHeader) return false;
  const at = gatewayTime(timestampHeader);
  if (at === null || Math.abs(nowMs - at) > GATEWAY_MAX_AGE_MS) return false;
  const m = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!m) return false;
  const expected = createHmac("sha256", secret).update(`${timestampHeader}.${rawBody}`, "utf8").digest();
  const given = Buffer.from(m[1]!, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const gatewayEventSchema = z.object({
  event: z.string().min(1).max(64),
  sessionId: z.string().min(1).max(128),
  data: z.record(z.unknown()).nullish(),
  ts: z.union([z.number(), z.string().max(64)]).nullish(),
});
export type GatewayEvent = z.infer<typeof gatewayEventSchema>;

export type GatewayAction =
  | { kind: "connection"; patch: Record<string, string | null> }
  | {
      kind: "rpc";
      name: "whatsapp_gateway_store_message" | "whatsapp_gateway_mark_sent" | "whatsapp_gateway_mark_failed" | "whatsapp_gateway_apply_status";
      args: Record<string, unknown>;
    };

const str = (v: unknown, max = 4000): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const iso = (v: unknown): string | null => {
  const t = gatewayTime(v);
  return t === null ? null : new Date(t).toISOString();
};

/** Ce se scrie pentru un eveniment. `null` = eveniment ignorat (necunoscut sau incomplet). */
export function mapGatewayEvent(ev: GatewayEvent, nowIso: string = new Date().toISOString()): GatewayAction | null {
  const data = ev.data ?? {};
  const at = iso(data["timestamp"]) ?? iso(ev.ts) ?? nowIso;
  const conn = (patch: Record<string, string | null>): GatewayAction => ({ kind: "connection", patch: { ...patch, updated_at: nowIso } });

  switch (ev.event) {
    case "session.qr":
      // Codul QR nu se salvează niciodată.
      return conn({ status: "pending_qr" });
    case "session.connected":
      return conn({
        status: "connected",
        display_phone_number: toE164(data["phone"]) ?? str(data["phone"], 32),
        display_name: str(data["name"], 200),
        connected_at: nowIso,
        disconnected_at: null,
        last_error: null,
        last_error_at: null,
      });
    case "session.disconnected":
      return data["final"] === true ? conn({ status: "disconnected", disconnected_at: nowIso }) : conn({ status: "reconnecting" });
    case "session.logged_out":
      return conn({ status: "logged_out", disconnected_at: nowIso, last_error: GATEWAY_LOGGED_OUT_MESSAGE, last_error_at: nowIso });
    case "session.qr_expired":
      return conn({ status: "disconnected" });
    case "session.risk":
      return data["risk"] === "high" || data["risk"] === "critical" ? conn({ last_error: GATEWAY_RISK_MESSAGE, last_error_at: nowIso }) : null;

    case "message.received": {
      const id = str(data["messageId"], 200) ?? str(data["id"], 200);
      if (!id) return null;
      return {
        kind: "rpc",
        name: "whatsapp_gateway_store_message",
        args: {
          _session_id: ev.sessionId,
          _wa_message_id: id,
          _from_me: data["fromMe"] === true,
          _customer_phone: toE164(data["phone"]),
          _customer_name: str(data["pushName"], 200),
          _message_type: str(data["type"], 64),
          _body: str(data["text"], 20000),
          _payload: data,
          _wa_timestamp: iso(data["timestamp"]),
        },
      };
    }
    case "message.sent": {
      const clientId = str(data["clientMessageId"], 200);
      const id = str(data["messageId"], 200);
      if (!clientId || !id) return null;
      return { kind: "rpc", name: "whatsapp_gateway_mark_sent", args: { _session_id: ev.sessionId, _client_message_id: clientId, _wa_message_id: id, _at: at } };
    }
    case "message.failed": {
      const clientId = str(data["clientMessageId"], 200);
      if (!clientId) return null;
      return {
        kind: "rpc",
        name: "whatsapp_gateway_mark_failed",
        args: {
          _session_id: ev.sessionId,
          _client_message_id: clientId,
          _at: at,
          _errors: { error: str(data["error"], 500), detail: str(data["detail"], 2000) },
        },
      };
    }
    case "message.status": {
      const id = str(data["messageId"], 200);
      const status = str(data["status"], 32);
      if (!id || (status !== "delivered" && status !== "read")) return null;
      return { kind: "rpc", name: "whatsapp_gateway_apply_status", args: { _session_id: ev.sessionId, _wa_message_id: id, _status: status, _at: at } };
    }
    default:
      return null;
  }
}
