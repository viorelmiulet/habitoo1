/**
 * WhatsApp Business — trimiterea mesajelor și șabloanele (Cloud API), cu tokenul conexiunii agentului.
 * Conexiunea se caută mereu după `userId`: un agent nu poate folosi conexiunea altuia.
 * Tokenurile și textele de eroare ale Meta nu ajung în browser și nu se loghează.
 */
import { decryptPortalCredential } from "@/lib/portals/crypto.server";
import { META_GRAPH_BASE } from "@/lib/meta/constants";
import { sendGatewayText, type GatewaySendDeps } from "./gateway-send.server";
import { WHATSAPP_GATEWAY_TEMPLATES_MESSAGE, whatsappGatewayFailureMessage } from "./gateway-limits";
import { parseMetaError, whatsappMetaErrorMessage, whatsappStatusErrorMessage, type MetaErrorInfo } from "./meta-errors";
import {
  WHATSAPP_NOT_CONNECTED_MESSAGE,
  WHATSAPP_NO_PHONE_MESSAGE,
  WHATSAPP_TEMPLATE_NOT_APPROVED_MESSAGE,
  WHATSAPP_WINDOW_EXPIRED_MESSAGE,
  buildTemplateCreateBody,
  buildTemplateMessageBody,
  buildTextMessageBody,
  isWithinWhatsappWindow,
  normalizeWhatsappPhone,
  renderTemplateBody,
  templateTexts,
  templateVariables,
  type WhatsappChatMessage,
  type WhatsappConversationView,
  type WhatsappTarget,
  type WhatsappTemplateInput,
  type WhatsappTemplateView,
} from "./templates";

type Fetch = typeof fetch;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type WhatsappSendErrorKind = "not_connected" | "no_phone" | "window_expired" | "template_not_approved" | "variables" | "meta" | "network" | "save" | "rate_limited" | "gateway" | "templates_unavailable" | "review_demo";

/** Eroare cu mesaj în română, sigur de arătat agentului. */
export class WhatsappSendError extends Error {
  constructor(public kind: WhatsappSendErrorKind, message: string, public meta: MetaErrorInfo | null = null) {
    super(message);
  }
}

/** IP4: agenția demonstrativă nu trimite mesaje WhatsApp către clienți; apelanții o verifică înaintea oricărei trimiteri. */
export async function assertWhatsappSendAllowed(userId: string): Promise<void> {
  const { assertReviewDemoAllowsUser } = await import("@/lib/review-demo.server");
  try {
    await assertReviewDemoAllowsUser(userId, "message");
  } catch (problem) {
    throw new WhatsappSendError("review_demo", problem instanceof Error ? problem.message : "Mesajul nu a putut fi trimis.");
  }
}

export type MessagingDeps = { fetch?: Fetch; decrypt?: (enc: string) => string | null; now?: () => number } & GatewaySendDeps;

type OwnRoute = { provider: "cloud_api" | "web_gateway"; status: string | null; sessionId: string | null };

/** Metoda de conectare a agentului: decide pe ce rută pleacă mesajul. Fără rând = ruta oficială, care raportează „neconectat”. */
async function ownRoute(db: Db, userId: string): Promise<OwnRoute> {
  const { data: row } = await db.from("whatsapp_connections").select("provider, status, gateway_session_id").eq("user_id", userId).maybeSingle();
  if (row?.provider !== "web_gateway") return { provider: "cloud_api", status: row?.status ?? null, sessionId: null };
  return { provider: "web_gateway", status: row.status ?? null, sessionId: row.gateway_session_id ?? null };
}

type Connection = { id: string; organization_id: string; waba_id: string; phone_number_id: string; token: string };

/** Conexiunea activă a agentului, cu tokenul decriptat. Aruncă „neconectat” dacă nu există. */
export async function loadOwnConnection(db: Db, userId: string, deps: MessagingDeps = {}): Promise<Connection> {
  const { data: row } = await db
    .from("whatsapp_connections")
    .select("id, organization_id, waba_id, phone_number_id, business_token_enc, status")
    .eq("user_id", userId)
    .eq("status", "connected")
    .maybeSingle();
  let token: string | null = null;
  try {
    token = row?.business_token_enc ? (deps.decrypt ?? decryptPortalCredential)(row.business_token_enc) : null;
  } catch {
    token = null;
  }
  if (!row || !row.waba_id || !row.phone_number_id || !token) throw new WhatsappSendError("not_connected", WHATSAPP_NOT_CONNECTED_MESSAGE);
  return { id: row.id, organization_id: row.organization_id, waba_id: row.waba_id, phone_number_id: row.phone_number_id, token };
}

async function graphCall<T>(
  deps: MessagingDeps,
  token: string,
  method: "GET" | "POST" | "DELETE",
  path: string,
  opts: { body?: unknown; params?: Record<string, string> } = {},
): Promise<T> {
  const u = new URL(`${META_GRAPH_BASE}${path}`);
  for (const [k, v] of Object.entries(opts.params ?? {})) u.searchParams.set(k, v);
  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(u.toString(), {
      method,
      headers: { accept: "application/json", authorization: `Bearer ${token}`, ...(opts.body ? { "content-type": "application/json" } : {}) },
      ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new WhatsappSendError("network", "WhatsApp nu a răspuns. Verifică conexiunea și încearcă din nou.");
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    const meta = parseMetaError(json);
    // Doar coduri: corpul poate conține identificatori sau fragmente de token.
    console.warn("[whatsapp] graph call failed", { path: path.replace(/\d{5,}/g, ":id"), status: res.status, code: meta.code, subcode: meta.subcode });
    throw new WhatsappSendError("meta", whatsappMetaErrorMessage(meta.code == null ? { code: res.status, subcode: null } : meta), meta);
  }
  return json as T;
}

async function lastInboundAt(db: Db, connectionId: string, phone: string): Promise<string | null> {
  const { data } = await db
    .from("whatsapp_messages")
    .select("wa_timestamp, created_at")
    .eq("connection_id", connectionId)
    .eq("customer_phone", phone)
    .eq("direction", "inbound")
    .order("wa_timestamp", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return data ? (data.wa_timestamp ?? data.created_at ?? null) : null;
}

async function recordOutbound(
  db: Db,
  userId: string,
  res: { messages?: { id?: string }[] } | null,
  row: { phone: string; type: string; body: string; templateName: string | null; payload: unknown },
): Promise<{ id: string | null; waMessageId: string }> {
  const waMessageId = res?.messages?.[0]?.id;
  if (!waMessageId) throw new WhatsappSendError("meta", "WhatsApp nu a confirmat trimiterea mesajului. Verifică în aplicația de pe telefon înainte de a retrimite.");
  const { data, error } = await db.rpc("whatsapp_record_outbound", {
    _user: userId,
    _wa_message_id: waMessageId,
    _customer_phone: row.phone,
    _message_type: row.type,
    _body: row.body,
    _template_name: row.templateName,
    _payload: row.payload,
  });
  if (error) {
    console.error("[whatsapp] outbound save failed", { code: error.code ?? null });
    throw new WhatsappSendError("save", "Mesajul a fost trimis, dar nu a putut fi salvat în conversație. Nu îl retrimite.");
  }
  return { id: (data as string | null) ?? null, waMessageId };
}

/**
 * Mesaj text liber. Conexiune oficială: doar în fereastra de 24 de ore de la ultimul mesaj al clientului.
 * Conexiune prin cod QR: fără fereastră, cu limitarea ritmului; mesajul rămâne „pending” până la confirmare.
 */
export async function sendWhatsappText(
  db: Db,
  input: { userId: string; phone: string | null; text: string },
  deps: MessagingDeps = {},
): Promise<{ id: string | null; waMessageId: string }> {
  const route = await ownRoute(db, input.userId);
  if (route.provider === "web_gateway") {
    const to = normalizeWhatsappPhone(input.phone);
    if (!to) throw new WhatsappSendError("no_phone", WHATSAPP_NO_PHONE_MESSAGE);
    const out = await sendGatewayText(db, { userId: input.userId, status: route.status, sessionId: route.sessionId, phone: to, text: input.text }, deps);
    if (!out.ok) throw new WhatsappSendError(out.kind, out.message);
    return { id: out.id, waMessageId: out.clientMessageId };
  }
  const conn = await loadOwnConnection(db, input.userId, deps);
  const phone = normalizeWhatsappPhone(input.phone);
  if (!phone) throw new WhatsappSendError("no_phone", WHATSAPP_NO_PHONE_MESSAGE);
  const last = await lastInboundAt(db, conn.id, phone);
  if (!isWithinWhatsappWindow(last, (deps.now ?? Date.now)())) throw new WhatsappSendError("window_expired", WHATSAPP_WINDOW_EXPIRED_MESSAGE);
  const body = buildTextMessageBody(phone, input.text);
  const res = await graphCall<{ messages?: { id?: string }[] }>(deps, conn.token, "POST", `/${conn.phone_number_id}/messages`, { body });
  return recordOutbound(db, input.userId, res, { phone, type: "text", body: input.text, templateName: null, payload: body });
}

/** Șablon aprobat al agentului: se poate trimite și în afara ferestrei de 24 de ore. */
export async function sendWhatsappTemplate(
  db: Db,
  input: { userId: string; phone: string | null; templateId: string; variables: string[] },
  deps: MessagingDeps = {},
) {
  if ((await ownRoute(db, input.userId)).provider === "web_gateway") {
    throw new WhatsappSendError("templates_unavailable", WHATSAPP_GATEWAY_TEMPLATES_MESSAGE);
  }
  const conn = await loadOwnConnection(db, input.userId, deps);
  const phone = normalizeWhatsappPhone(input.phone);
  if (!phone) throw new WhatsappSendError("no_phone", WHATSAPP_NO_PHONE_MESSAGE);
  const { data: t } = await db
    .from("whatsapp_templates")
    .select("id, name, language, status, body_text, footer_text, variable_count")
    .eq("id", input.templateId)
    .eq("connection_id", conn.id)
    .maybeSingle();
  if (!t || String(t.status).toLowerCase() !== "approved") throw new WhatsappSendError("template_not_approved", WHATSAPP_TEMPLATE_NOT_APPROVED_MESSAGE);
  const values = input.variables.map((v) => v.trim());
  if (values.length !== (t.variable_count ?? 0) || values.some((v) => !v)) {
    throw new WhatsappSendError("variables", "Completează toate variabilele șablonului.");
  }
  const body = buildTemplateMessageBody(phone, t.name, t.language, values);
  const res = await graphCall<{ messages?: { id?: string }[] }>(deps, conn.token, "POST", `/${conn.phone_number_id}/messages`, { body });
  const text = [renderTemplateBody(t.body_text ?? "", values), t.footer_text].filter(Boolean).join("\n\n");
  return recordOutbound(db, input.userId, res, { phone, type: "template", body: text || t.name, templateName: t.name, payload: body });
}

// ───────────────────────── Șabloane ─────────────────────────

const TEMPLATE_COLS = "id, name, category, language, status, rejected_reason, body_text, footer_text, variable_count";

function toView(r: Record<string, unknown>): WhatsappTemplateView {
  return {
    id: String(r["id"]),
    name: String(r["name"]),
    category: String(r["category"]),
    language: String(r["language"]),
    status: String(r["status"]).toLowerCase(),
    rejectedReason: (r["rejected_reason"] as string | null) ?? null,
    body: (r["body_text"] as string | null) ?? null,
    footer: (r["footer_text"] as string | null) ?? null,
    variableCount: Number(r["variable_count"] ?? 0),
  };
}

type MetaTemplate = { id?: string; name?: string; language?: string; category?: string; status?: string; rejected_reason?: string; components?: unknown };

function templateRow(conn: Connection, userId: string, t: MetaTemplate, now: string) {
  const { body, footer } = templateTexts(t.components);
  const reason = t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null;
  return {
    connection_id: conn.id,
    organization_id: conn.organization_id,
    user_id: userId,
    waba_id: conn.waba_id,
    meta_template_id: t.id ?? null,
    name: t.name!,
    language: t.language ?? "ro",
    category: (t.category ?? "UTILITY").toUpperCase(),
    status: (t.status ?? "PENDING").toLowerCase(),
    rejected_reason: reason,
    body_text: body,
    footer_text: footer,
    variable_count: body ? templateVariables(body).length : 0,
    components: t.components ?? null,
    updated_at: now,
  };
}

async function readTemplates(db: Db, connectionId: string): Promise<WhatsappTemplateView[]> {
  const { data } = await db.from("whatsapp_templates").select(TEMPLATE_COLS).eq("connection_id", connectionId).order("name", { ascending: true });
  return ((data ?? []) as Record<string, unknown>[]).map(toView);
}

/** Aduce șabloanele WABA-ului de la Meta în copia locală și întoarce lista. La eroare Meta întoarce copia existentă. */
export async function syncWhatsappTemplates(db: Db, userId: string, deps: MessagingDeps = {}): Promise<{ templates: WhatsappTemplateView[]; syncError: string | null }> {
  const conn = await loadOwnConnection(db, userId, deps);
  let syncError: string | null = null;
  try {
    const all: MetaTemplate[] = [];
    let after: string | null = null;
    let complete = false;
    for (let page = 0; page < 5; page++) {
      const res: { data?: MetaTemplate[]; paging?: { cursors?: { after?: string }; next?: string } } = await graphCall(deps, conn.token, "GET", `/${conn.waba_id}/message_templates`, {
        params: { fields: "id,name,language,category,status,rejected_reason,components", limit: "100", ...(after ? { after } : {}) },
      });
      all.push(...(res.data ?? []));
      after = res.paging?.next ? (res.paging.cursors?.after ?? null) : null;
      if (!after) {
        complete = true;
        break;
      }
    }
    const now = new Date().toISOString();
    const rows = all.filter((t) => t.name).map((t) => templateRow(conn, userId, t, now));
    if (rows.length) {
      const { error } = await db.from("whatsapp_templates").upsert(rows, { onConflict: "connection_id,name,language" });
      if (error) throw new WhatsappSendError("save", "Șabloanele nu au putut fi actualizate.");
    }
    if (complete) {
      // Șabloanele șterse direct în Meta dispar și din listă.
      const keep = new Set(rows.map((r) => `${r.name}|${r.language}`));
      const { data: local } = await db.from("whatsapp_templates").select("id, name, language").eq("connection_id", conn.id);
      const gone = ((local ?? []) as { id: string; name: string; language: string }[]).filter((r) => !keep.has(`${r.name}|${r.language}`)).map((r) => r.id);
      if (gone.length) await db.from("whatsapp_templates").delete().in("id", gone);
    }
  } catch (e) {
    if (!(e instanceof WhatsappSendError)) throw e;
    syncError = e.message;
  }
  return { templates: await readTemplates(db, conn.id), syncError };
}

export async function createWhatsappTemplate(db: Db, userId: string, input: WhatsappTemplateInput, deps: MessagingDeps = {}): Promise<WhatsappTemplateView> {
  const conn = await loadOwnConnection(db, userId, deps);
  const body = buildTemplateCreateBody(input);
  const res = await graphCall<{ id?: string; status?: string; category?: string }>(deps, conn.token, "POST", `/${conn.waba_id}/message_templates`, { body });
  const row = templateRow(
    conn,
    userId,
    { id: res?.id, name: input.name, language: body["language"] as string, category: res?.category ?? input.category, status: res?.status ?? "PENDING", components: body["components"] },
    new Date().toISOString(),
  );
  const { data, error } = await db.from("whatsapp_templates").upsert(row, { onConflict: "connection_id,name,language" }).select(TEMPLATE_COLS).single();
  if (error || !data) throw new WhatsappSendError("save", "Șablonul a fost trimis la Meta, dar nu a putut fi salvat. Reîncarcă pagina.");
  return toView(data);
}

export async function deleteWhatsappTemplate(db: Db, userId: string, templateId: string, deps: MessagingDeps = {}): Promise<void> {
  const conn = await loadOwnConnection(db, userId, deps);
  const { data: t } = await db.from("whatsapp_templates").select("id, name, meta_template_id").eq("id", templateId).eq("connection_id", conn.id).maybeSingle();
  if (!t) return;
  await graphCall(deps, conn.token, "DELETE", `/${conn.waba_id}/message_templates`, {
    params: { name: t.name, ...(t.meta_template_id ? { hsm_id: t.meta_template_id } : {}) },
  });
  await db.from("whatsapp_templates").delete().eq("id", t.id);
}

// ───────────────────────── Conversația ─────────────────────────

/** Numerele clientului din fișă, citite cu drepturile agentului (RLS). `null` = fișa nu e accesibilă. */
export async function resolveTargetPhones(userDb: Db, target: WhatsappTarget): Promise<{ contactId: string | null; phones: string[] } | null> {
  if ("phone" in target) {
    const p = normalizeWhatsappPhone(target.phone);
    return { contactId: null, phones: p ? [p] : [] };
  }
  let contactId: string | null = "contactId" in target ? target.contactId : null;
  const raw: (string | null)[] = [];
  if ("leadId" in target) {
    const { data: lead } = await userDb.from("leads").select("id, phone, contact_id").eq("id", target.leadId).maybeSingle();
    if (!lead) return null;
    contactId = lead.contact_id ?? null;
    raw.push(lead.phone);
  }
  if (contactId) {
    const { data: c } = await userDb.from("contacts").select("id, phone, whatsapp").eq("id", contactId).maybeSingle();
    if (!c && "contactId" in target) return null;
    if (c) raw.unshift(c.whatsapp, c.phone);
    else contactId = null;
  }
  const phones: string[] = [];
  for (const r of raw) {
    const p = normalizeWhatsappPhone(r);
    if (p && !phones.includes(p)) phones.push(p);
  }
  return { contactId, phones };
}

const MESSAGE_COLS = "id, direction, origin, body, message_type, template_name, status, status_errors, wa_timestamp, sent_at, created_at, customer_phone, read_by_agent_at";

/** Conversația agentului cu clientul din fișă. Citită cu drepturile agentului: vede doar mesajele lui. */
export async function loadWhatsappConversation(userDb: Db, userId: string, target: WhatsappTarget): Promise<WhatsappConversationView> {
  const { data: conn } = await userDb.from("whatsapp_connections").select("provider, status").eq("user_id", userId).maybeSingle();
  const provider = conn ? (conn.provider === "web_gateway" ? ("web_gateway" as const) : ("cloud_api" as const)) : null;
  const resolved = await resolveTargetPhones(userDb, target);
  const empty: WhatsappConversationView = { userId, provider, connected: conn?.status === "connected", phone: null, lastInboundAt: null, messages: [] };
  if (!resolved) return empty;
  const filters = [
    ...(resolved.contactId ? [`contact_id.eq.${resolved.contactId}`] : []),
    ...(resolved.phones.length ? [`customer_phone.in.(${resolved.phones.map((p) => `"${p}"`).join(",")})`] : []),
  ];
  if (!filters.length) return empty;
  const { data, error } = await userDb
    .from("whatsapp_messages")
    .select(MESSAGE_COLS)
    .eq("user_id", userId)
    // „pending” ca origine = doar starea a sosit, fără conținut. Mesajele scrise în Habitoo și încă
    // neconfirmate au originea „app” și starea „pending”, deci rămân în conversație.
    .neq("origin", "pending")
    .or(filters.join(","))
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throw new Error("Conversația WhatsApp nu a putut fi încărcată.");
  const rows = (data ?? []) as Record<string, unknown>[];
  const at = (r: Record<string, unknown>) => String(r["wa_timestamp"] ?? r["sent_at"] ?? r["created_at"]);
  const messages: WhatsappChatMessage[] = rows
    .map((r) => ({
      id: String(r["id"]),
      direction: r["direction"] as "inbound" | "outbound",
      origin: String(r["origin"]),
      body: (r["body"] as string | null) ?? null,
      messageType: (r["message_type"] as string | null) ?? null,
      templateName: (r["template_name"] as string | null) ?? null,
      status: String(r["status"]),
      at: at(r),
      error: r["status"] === "failed" ? (whatsappStatusErrorMessage(r["status_errors"]) ?? whatsappGatewayFailureMessage(r["status_errors"])) : null,
    }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // Se răspunde pe numărul de pe care a scris ultima dată clientul; altfel pe numărul din fișă.
  const lastInbound = rows.find((r) => r["direction"] === "inbound" && r["customer_phone"]);
  const lastAny = rows.find((r) => r["customer_phone"]);
  const phone = (lastInbound?.["customer_phone"] as string | undefined) ?? resolved.phones[0] ?? (lastAny?.["customer_phone"] as string | undefined) ?? null;
  const inboundOnPhone = rows.filter((r) => r["direction"] === "inbound" && r["customer_phone"] === phone).map(at).sort().pop() ?? null;
  const unread = rows.filter((r) => r["direction"] === "inbound" && !r["read_by_agent_at"]).length;
  return { ...empty, phone, lastInboundAt: inboundOnPhone, unread, messages };
}
