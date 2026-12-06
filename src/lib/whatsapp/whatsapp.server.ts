/**
 * WhatsApp Business (Cloud API, Embedded Signup cu coexistență): schimbul de cod,
 * salvarea criptată a conexiunii, abonarea la webhook-uri, deconectarea și
 * procesarea notificărilor. Tokenurile nu părăsesc serverul și nu se loghează.
 */
import { encryptPortalCredential, decryptPortalCredential } from "@/lib/portals/crypto.server";
import { WHATSAPP_APP_ID } from "./signup";
import { META_GRAPH_BASE } from "@/lib/meta/constants";
import { bodySha256, parseWhatsappWebhook, verifyHubSignature } from "./core";
import { WHATSAPP_OFFICIAL_ENABLED, type WhatsappErrorCode } from "./messages";

type Fetch = typeof fetch;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export class WhatsappError extends Error {
  constructor(public code: WhatsappErrorCode) {
    super(code);
  }
}

export type WhatsappConfig = { appId: string; appSecret: string; configId: string; verifyToken: string };

/** `null` când lipsește oricare secret: integrarea se arată „neconfigurată”, fără eroare. */
export function whatsappConfig(env: Record<string, string | undefined> = process.env): WhatsappConfig | null {
  // WhatsApp's signup configuration belongs to this app, not a shared Meta override.
  const appId = WHATSAPP_APP_ID;
  const appSecret = env["META_APP_SECRET"]?.trim();
  const configId = env["WHATSAPP_ES_CONFIG_ID"]?.trim();
  const verifyToken = env["WHATSAPP_WEBHOOK_VERIFY_TOKEN"]?.trim();
  if (!appId || !appSecret || !configId || !verifyToken) return null;
  return { appId, appSecret, configId, verifyToken };
}

async function graph<T>(f: Fetch, path: string, init: { method?: string; token?: string; params?: Record<string, string> }): Promise<T | null> {
  const u = new URL(`${META_GRAPH_BASE}${path}`);
  for (const [k, v] of Object.entries(init.params ?? {})) u.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: "application/json" };
  if (init.token) headers["authorization"] = `Bearer ${init.token}`;
  const res = await f(u.toString(), { method: init.method ?? "GET", headers });
  if (!res.ok) {
    // Doar statusul: corpul poate conține identificatori sau fragmente de token.
    console.warn("[whatsapp] graph call failed", { path: path.replace(/\d{5,}/g, ":id"), status: res.status });
    return null;
  }
  return (await res.json()) as T;
}

export type ConnectInput = { userId: string; organizationId: string; code: string; wabaId: string; phoneNumberId: string };

/**
 * Finalizează Embedded Signup: cod → token de business, confirmă că numărul aparține
 * WABA-ului accesibil cu acel token, salvează conexiunea criptat și abonează aplicația.
 */
export async function connectWhatsapp(
  db: Db,
  input: ConnectInput,
  cfg: WhatsappConfig,
  f: Fetch = fetch,
  enc: (s: string) => string = encryptPortalCredential,
): Promise<{ displayPhoneNumber: string | null; displayName: string | null }> {
  const tok = await graph<{ access_token?: string }>(f, "/oauth/access_token", {
    params: { client_id: cfg.appId, client_secret: cfg.appSecret, code: input.code },
  });
  const token = tok?.access_token;
  if (!token) throw new WhatsappError("exchange_failed");

  // ID-urile vin din browser: le credem doar dacă tokenul obținut chiar vede acest număr în acest WABA.
  const phones = await graph<{ data?: { id?: string; display_phone_number?: string; verified_name?: string }[] }>(
    f,
    `/${input.wabaId}/phone_numbers`,
    { token, params: { fields: "id,display_phone_number,verified_name", limit: "100" } },
  );
  const phone = phones?.data?.find((p) => p.id === input.phoneNumberId);
  if (!phone) throw new WhatsappError("phone_mismatch");

  const { data: taken } = await db
    .from("whatsapp_connections")
    .select("user_id")
    .eq("phone_number_id", input.phoneNumberId)
    .neq("status", "disconnected")
    .neq("user_id", input.userId)
    .maybeSingle();
  if (taken) throw new WhatsappError("phone_taken");

  const now = new Date().toISOString();
  const { error } = await db.from("whatsapp_connections").upsert(
    {
      user_id: input.userId,
      organization_id: input.organizationId,
      waba_id: input.wabaId,
      phone_number_id: input.phoneNumberId,
      display_phone_number: phone.display_phone_number ?? null,
      display_name: phone.verified_name ?? null,
      business_token_enc: enc(token),
      status: "connected",
      connected_at: now,
      disconnected_at: null,
      last_error: null,
      last_error_at: null,
      updated_at: now,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new WhatsappError(error.code === "23505" ? "phone_taken" : "exchange_failed");

  const sub = await graph<{ success?: boolean }>(f, `/${input.wabaId}/subscribed_apps`, { method: "POST", token });
  if (!sub?.success) {
    await db
      .from("whatsapp_connections")
      .update({ status: "error", last_error: "subscribe_failed", last_error_at: now, updated_at: now })
      .eq("user_id", input.userId);
    throw new WhatsappError("subscribe_failed");
  }
  return { displayPhoneNumber: phone.display_phone_number ?? null, displayName: phone.verified_name ?? null };
}

/**
 * Pornirea unei conexiuni oficiale noi din Embedded Signup. Refuzată înainte de orice apel sau scriere
 * cât conectarea oficială e ascunsă; conexiunile existente nu trec pe aici.
 */
export async function startOfficialConnection(
  db: Db,
  input: ConnectInput,
  cfg: WhatsappConfig,
  opts: { enabled?: boolean; fetch?: Fetch; encrypt?: (s: string) => string } = {},
) {
  if (!(opts.enabled ?? WHATSAPP_OFFICIAL_ENABLED)) throw new WhatsappError("official_disabled");
  return connectWhatsapp(db, input, cfg, opts.fetch, opts.encrypt);
}

/** Șterge tokenul și oprește notificările pentru WABA, dacă nu-l mai folosește alt agent. */
export async function disconnectWhatsapp(db: Db, userId: string, f: Fetch = fetch): Promise<boolean> {
  const { data: row } = await db
    .from("whatsapp_connections")
    .select("id, waba_id, business_token_enc, status")
    .eq("user_id", userId)
    .maybeSingle();
  if (!row) return false;
  if (row.waba_id && row.business_token_enc) {
    const { data: others } = await db
      .from("whatsapp_connections")
      .select("id")
      .eq("waba_id", row.waba_id)
      .eq("status", "connected")
      .neq("id", row.id)
      .limit(1);
    if (!others?.length) {
      try {
        const token = decryptPortalCredential(row.business_token_enc);
        if (token) await graph(f, `/${row.waba_id}/subscribed_apps`, { method: "DELETE", token });
      } catch {
        /* best-effort: conexiunea se închide oricum local */
      }
    }
  }
  const now = new Date().toISOString();
  await db
    .from("whatsapp_connections")
    .update({ business_token_enc: null, status: "disconnected", disconnected_at: now, last_error: null, last_error_at: null, updated_at: now })
    .eq("id", row.id);
  return true;
}

export async function whatsappAudit(db: Db, organizationId: string | null, actorId: string | null, action: string, details?: Record<string, unknown>) {
  try {
    await db.from("audit_logs").insert({
      organization_id: organizationId,
      actor_id: actorId,
      action,
      entity: "whatsapp_connection",
      entity_id: null,
      new_values: details ?? null,
    });
  } catch {
    /* best-effort */
  }
}

// ───────────────────────── Webhook ─────────────────────────

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_ATTEMPTS = 8;
const RETRY_AFTER_MS = 60_000;

type InboxEvent = { id: string; payload: unknown; attempts: number };

/** Procesează o notificare salvată. Idempotent: RPC-urile ignoră reluările. */
export async function processWhatsappEvent(db: Db, event: InboxEvent): Promise<boolean> {
  const now = new Date().toISOString();
  try {
    for (const item of parseWhatsappWebhook(event.payload)) {
      const { error } =
        item.kind === "template_status"
          ? await db.rpc("whatsapp_apply_template_status", {
              _waba_id: item.wabaId,
              _template_id: item.templateId,
              _name: item.name,
              _language: item.language,
              _event: item.event,
              _reason: item.reason,
            })
          : item.kind === "message"
          ? await db.rpc("whatsapp_store_message", {
              _phone_number_id: item.phoneNumberId,
              _wa_message_id: item.waMessageId,
              _direction: item.direction,
              _customer_phone: item.customerPhone,
              _customer_name: item.customerName,
              _message_type: item.messageType,
              _body: item.body,
              _payload: item.raw,
              _wa_timestamp: item.timestamp,
            })
          : await db.rpc("whatsapp_apply_status", {
              _phone_number_id: item.phoneNumberId,
              _wa_message_id: item.waMessageId,
              _status: item.status,
              _at: item.timestamp ?? now,
              _recipient_phone: item.recipientPhone,
              _errors: item.errors,
            });
      if (error) throw new Error(`rpc_${error.code ?? "failed"}`);
    }
    const { error } = await db
      .from("whatsapp_webhook_events")
      .update({ processed_at: now, last_attempt_at: now, attempts: event.attempts + 1, processing_error: null })
      .eq("id", event.id);
    if (error) throw new Error(`mark_${error.code ?? "failed"}`);
    return true;
  } catch (e) {
    await db
      .from("whatsapp_webhook_events")
      .update({ attempts: event.attempts + 1, last_attempt_at: now, processing_error: e instanceof Error ? e.message.slice(0, 200) : "error" })
      .eq("id", event.id);
    return false;
  }
}

/** Reia notificările neterminate, cele mai puțin încercate întâi, ca una blocată să nu le țină pe loc pe celelalte. */
export async function processPendingWhatsappEvents(db: Db, limit = 10): Promise<number> {
  const cutoff = new Date(Date.now() - RETRY_AFTER_MS).toISOString();
  const { data } = await db
    .from("whatsapp_webhook_events")
    .select("id, payload, attempts")
    .is("processed_at", null)
    .lt("attempts", MAX_ATTEMPTS)
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${cutoff}`)
    .order("attempts", { ascending: true })
    .order("received_at", { ascending: true })
    .limit(limit);
  let done = 0;
  for (const ev of (data ?? []) as InboxEvent[]) if (await processWhatsappEvent(db, ev)) done++;
  return done;
}

const json = (body: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export type WebhookDeps = {
  appSecret: string | null;
  getDb: () => Promise<Db>;
  /** Pornește lucrul după trimiterea răspunsului. */
  after: (task: () => Promise<unknown>) => void;
};

/**
 * POST de la Meta: semnătură → salvare durabilă → 200; procesarea rulează după răspuns.
 * Nimic nu atinge baza de date înainte ca semnătura să fie verificată.
 */
export async function handleWhatsappWebhookPost(request: Request, deps: WebhookDeps): Promise<Response> {
  if (!deps.appSecret) return json({ ok: false, error: "not_configured" }, 503);
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);
  if (!verifyHubSignature(raw, request.headers.get("x-hub-signature-256"), deps.appSecret)) {
    return json({ ok: false, error: "invalid_signature" }, 401);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid_body" }, 400);
  }
  // Aplicația Meta e comună cu Facebook: alte obiecte se confirmă fără a fi stocate.
  if ((payload as { object?: unknown } | null)?.object !== "whatsapp_business_account") return json({ ok: true, ignored: true }, 200);

  const db = await deps.getDb();
  const sha = bodySha256(raw);
  let event: InboxEvent | null = null;
  const ins = await db.from("whatsapp_webhook_events").insert({ body_sha256: sha, payload }).select("id, payload, attempts").single();
  if (ins.error?.code === "23505") {
    // Reluare de la Meta: aceeași notificare, același rând.
    const { data: existing, error } = await db
      .from("whatsapp_webhook_events")
      .select("id, payload, attempts, processed_at")
      .eq("body_sha256", sha)
      .maybeSingle();
    if (error || !existing) return json({ ok: false, error: "temporary_failure" }, 500);
    if (!existing.processed_at) event = existing as InboxEvent;
  } else if (ins.error || !ins.data) {
    console.error("[whatsapp:webhook] inbox write failed", { code: ins.error?.code ?? null });
    return json({ ok: false, error: "temporary_failure" }, 500);
  } else {
    event = ins.data as InboxEvent;
  }

  deps.after(async () => {
    if (event) await processWhatsappEvent(db, event);
    await processPendingWhatsappEvents(db);
  });
  return json({ ok: true }, 200);
}
