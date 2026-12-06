/**
 * Trimiterea unui mesaj text prin gateway-ul propriu (conexiune `web_gateway`). Doar server.
 * Fără fereastra de 24 de ore și fără token Meta; ritmul e verificat în baza de date, odată cu
 * înscrierea mesajului „în curs de trimitere”. Apelul către gateway nu se reîncearcă niciodată.
 */
import { sendText, type GatewayDeps } from "./gateway.server";
import {
  WHATSAPP_GATEWAY_LIMITS,
  WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE,
  WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE,
  WHATSAPP_GATEWAY_TIMEOUT_MESSAGE,
  whatsappGatewayRateMessage,
  type WhatsappGatewayRateRule,
} from "./gateway-limits";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type GatewaySendFailure = { kind: "not_connected" | "rate_limited" | "gateway" | "save"; message: string };
export type GatewaySendResult = { ok: true; id: string | null; clientMessageId: string } | ({ ok: false } & GatewaySendFailure);

export type GatewaySendDeps = { gateway?: GatewayDeps; newId?: () => string; now?: () => number };

const RULES: readonly WhatsappGatewayRateRule[] = ["interval", "hour", "new_conversations"];

/** `phone` este deja în format E.164 (cu „+”); gateway-ul îl primește fără „+”. */
export async function sendGatewayText(
  db: Db,
  input: { userId: string; status: string | null; sessionId: string | null; phone: string; text: string },
  deps: GatewaySendDeps = {},
): Promise<GatewaySendResult> {
  const notConnected = { ok: false as const, kind: "not_connected" as const, message: WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE };
  if (input.status !== "connected" || !input.sessionId) return notConnected;

  const clientMessageId = (deps.newId ?? (() => crypto.randomUUID()))();
  const { data, error } = await db.rpc("whatsapp_gateway_queue_text", {
    _user: input.userId,
    _client_message_id: clientMessageId,
    _customer_phone: input.phone,
    _body: input.text,
    _min_interval_seconds: WHATSAPP_GATEWAY_LIMITS.minIntervalSeconds,
    _max_per_hour: WHATSAPP_GATEWAY_LIMITS.maxPerHour,
    _max_new_per_day: WHATSAPP_GATEWAY_LIMITS.maxNewConversationsPerDay,
  });
  const out = (data ?? {}) as { result?: string; rule?: string; wait_seconds?: number; id?: string; session_id?: string };
  if (error || !out.result) {
    console.error("[whatsapp:gateway] queue failed", { code: error?.code ?? null });
    return { ok: false, kind: "save", message: WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE };
  }
  if (out.result === "not_connected") return notConnected;
  if (out.result === "rate") {
    const rule = RULES.find((r) => r === out.rule) ?? "interval";
    return { ok: false, kind: "rate_limited", message: whatsappGatewayRateMessage(rule, Number(out.wait_seconds ?? 1)) };
  }

  const sessionId = out.session_id ?? input.sessionId;
  const res = await sendText(sessionId, input.phone.replace(/^\+/, ""), input.text, clientMessageId, deps.gateway ?? {});
  if (res.ok) return { ok: true, id: out.id ?? null, clientMessageId }; // rămâne „pending” până la message.sent / message.failed

  // Doar tipul eșecului: fără adresa gateway-ului, fără corpul răspunsului.
  const failed = await db.rpc("whatsapp_gateway_mark_failed", {
    _session_id: sessionId,
    _client_message_id: clientMessageId,
    _at: new Date((deps.now ?? Date.now)()).toISOString(),
    _errors: { error: res.error, detail: res.status == null ? null : `http_${res.status}` },
  });
  if (failed?.error) console.error("[whatsapp:gateway] mark failed failed", { code: failed.error.code ?? null });
  return { ok: false, kind: "gateway", message: res.error === "timeout" ? WHATSAPP_GATEWAY_TIMEOUT_MESSAGE : WHATSAPP_GATEWAY_SEND_FAILED_MESSAGE };
}
