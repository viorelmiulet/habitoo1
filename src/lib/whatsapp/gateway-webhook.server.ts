/**
 * Webhook-ul gateway-ului WhatsApp propriu: semnătură → conexiunea după `gateway_session_id` → scriere.
 * Nimic nu atinge baza de date înainte ca semnătura să fie verificată; codul QR nu se salvează.
 */
import { gatewayEventSchema, mapGatewayEvent, verifyGatewaySignature } from "./gateway-events";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const MAX_BODY_BYTES = 1024 * 1024;

const json = (body: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export type GatewayWebhookDeps = { secret: string | null; getDb: () => Promise<Db>; now?: () => number };

export async function handleGatewayWebhookPost(request: Request, deps: GatewayWebhookDeps): Promise<Response> {
  if (!deps.secret) return json({ ok: false, error: "not_configured" }, 503);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);
  const nowMs = deps.now?.() ?? Date.now();
  if (!verifyGatewaySignature(raw, request.headers.get("x-habitoo-timestamp"), request.headers.get("x-habitoo-signature"), deps.secret, nowMs)) {
    return json({ ok: false, error: "invalid_signature" }, 401);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }
  const ev = gatewayEventSchema.safeParse(parsed);
  if (!ev.success) return json({ ok: false, error: "invalid_body" }, 400);

  const action = mapGatewayEvent(ev.data, new Date(nowMs).toISOString());
  if (!action) return json({ ok: true, ignored: true }, 200);

  const db = await deps.getDb();
  const found = await db
    .from("whatsapp_connections")
    .select("id")
    .eq("gateway_session_id", ev.data.sessionId)
    .eq("provider", "web_gateway")
    .maybeSingle();
  if (found.error) {
    console.error("[whatsapp:gateway] connection lookup failed", { code: found.error.code ?? null });
    return json({ ok: false, error: "temporary_failure" }, 500);
  }
  // Sesiune necunoscută: confirmată și ignorată.
  if (!found.data) return json({ ok: true, ignored: true }, 200);

  const { error } =
    action.kind === "connection"
      ? await db.from("whatsapp_connections").update(action.patch).eq("id", found.data.id)
      : await db.rpc(action.name, action.args);
  if (error) {
    console.error("[whatsapp:gateway] event write failed", { event: ev.data.event, code: error.code ?? null });
    return json({ ok: false, error: "temporary_failure" }, 500);
  }
  return json({ ok: true }, 200);
}
