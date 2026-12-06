/**
 * Conectarea agentului prin gateway-ul propriu (WhatsApp Web, cod QR). Doar server.
 * Toate operațiile caută rândul după `userId`-ul apelantului; codul QR și codul de
 * asociere trec doar prin răspuns, fără să fie salvate sau logate.
 */
import { deleteSession, gatewayConfig, getSession, startSession, type GatewayDeps } from "./gateway.server";
import type { WhatsappGatewayErrorCode, WhatsappGatewayStatus } from "./messages";
import { normalizeWhatsappPhone } from "./templates";
import { disconnectWhatsapp } from "./whatsapp.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export class GatewayConnectError extends Error {
  constructor(public code: WhatsappGatewayErrorCode) {
    super(code);
  }
}

export type GatewayConnectDeps = GatewayDeps & { newId?: () => string; now?: () => Date };

const COLUMNS = "id, provider, status, gateway_session_id, display_phone_number";

/**
 * Creează sau înlocuiește conexiunea agentului cu una `web_gateway` în starea `pending_qr`
 * (id-ul sesiunii = id-ul rândului), apoi pornește sesiunea. O conexiune oficială existentă
 * este închisă întâi; rândul se păstrează, ca istoricul mesajelor să rămână legat de el.
 */
export async function connectGateway(
  db: Db,
  input: { userId: string; organizationId: string; pairingPhone?: string },
  deps: GatewayConnectDeps = {},
): Promise<{ status: "pending_qr"; replacedOfficial: boolean }> {
  if (!gatewayConfig(deps.env)) throw new GatewayConnectError("config");
  let pairing: string | undefined;
  if (input.pairingPhone !== undefined) {
    const phone = normalizeWhatsappPhone(input.pairingPhone);
    if (!phone) throw new GatewayConnectError("phone");
    pairing = phone.slice(1);
  }

  const { data: row } = await db.from("whatsapp_connections").select(COLUMNS).eq("user_id", input.userId).maybeSingle();
  const replacedOfficial = !!row && row.provider !== "web_gateway" && row.status !== "disconnected";
  // Oprește notificările Meta și șterge tokenul înainte ca rândul să-și schimbe metoda.
  if (row && row.provider !== "web_gateway") await disconnectWhatsapp(db, input.userId, deps.fetch ?? fetch);

  const id: string = row?.id ?? (deps.newId ?? (() => crypto.randomUUID()))();
  const now = (deps.now?.() ?? new Date()).toISOString();
  const fields = {
    provider: "web_gateway",
    gateway_session_id: id,
    status: "pending_qr",
    waba_id: null,
    phone_number_id: null,
    business_token_enc: null,
    display_phone_number: null,
    display_name: null,
    connected_at: null,
    disconnected_at: null,
    last_error: null,
    last_error_at: null,
    updated_at: now,
  };
  const { error } = row
    ? await db.from("whatsapp_connections").update(fields).eq("id", id).eq("user_id", input.userId)
    : await db.from("whatsapp_connections").insert({ id, user_id: input.userId, organization_id: input.organizationId, ...fields });
  if (error) throw new GatewayConnectError("save");

  const res = await startSession(id, deps, pairing);
  if (!res.ok) {
    await db
      .from("whatsapp_connections")
      .update({ status: "disconnected", disconnected_at: now, updated_at: now })
      .eq("id", id)
      .eq("user_id", input.userId);
    throw new GatewayConnectError(res.error === "not_configured" ? "config" : "start");
  }
  return { status: "pending_qr", replacedOfficial };
}

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const EMPTY = { qr: null, pairingCode: null, phone: null, risk: null };

/** Starea sesiunii, citită de la gateway. Codul QR e acceptat doar ca imagine `data:`. */
export async function gatewayStatus(db: Db, userId: string, deps: GatewayConnectDeps = {}): Promise<WhatsappGatewayStatus> {
  const { data: row } = await db.from("whatsapp_connections").select(COLUMNS).eq("user_id", userId).maybeSingle();
  if (!row || row.provider !== "web_gateway" || !row.gateway_session_id) return { status: "none", ...EMPTY };
  const res = await getSession(row.gateway_session_id, deps);
  if (!res.ok) return { status: res.status === 404 ? "disconnected" : "unavailable", ...EMPTY };
  const d = res.data ?? {};
  const status = text(d["status"], 40) ?? "unavailable";
  const qr = typeof d["qr"] === "string" && d["qr"].startsWith("data:image/") ? d["qr"] : null;
  const phone = text(d["phone"], 30);
  // Evenimentul `session.connected` face același lucru; aici doar nu lăsăm cardul în urmă dacă întârzie.
  if (status === "connected" && row.status !== "connected") {
    const now = (deps.now?.() ?? new Date()).toISOString();
    await db
      .from("whatsapp_connections")
      .update({
        status: "connected",
        connected_at: now,
        disconnected_at: null,
        updated_at: now,
        ...(phone ? { display_phone_number: phone } : {}),
      })
      .eq("id", row.id)
      .eq("user_id", userId);
  }
  return { status, qr, pairingCode: text(d["pairingCode"], 20), phone, risk: text(d["risk"], 20) };
}

/** Șterge sesiunea din gateway, apoi închide conexiunea local. `false` dacă agentul nu are conexiune prin gateway. */
export async function disconnectGateway(db: Db, userId: string, deps: GatewayConnectDeps = {}): Promise<boolean> {
  const { data: row } = await db.from("whatsapp_connections").select(COLUMNS).eq("user_id", userId).maybeSingle();
  if (!row || row.provider !== "web_gateway") return false;
  if (row.gateway_session_id) {
    const res = await deleteSession(row.gateway_session_id, deps);
    // O sesiune rămasă pornită ar continua să primească mesaje: nu închidem local dacă ștergerea a eșuat.
    if (!res.ok && res.status !== 404) throw new GatewayConnectError(res.error === "not_configured" ? "config" : "disconnect");
  }
  const now = (deps.now?.() ?? new Date()).toISOString();
  const { error } = await db
    .from("whatsapp_connections")
    .update({ status: "disconnected", disconnected_at: now, updated_at: now })
    .eq("id", row.id)
    .eq("user_id", userId);
  if (error) throw new GatewayConnectError("disconnect");
  return true;
}
