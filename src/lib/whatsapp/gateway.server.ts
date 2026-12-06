/**
 * Clientul gateway-ului WhatsApp propriu (WhatsApp Web, cod QR). Doar server.
 * Fiecare cerere poartă `Authorization: Bearer WA_GATEWAY_SECRET` și `X-Relay-Key`
 * (aceeași cheie de releu ca la VDI/Imobiliare.ro). Cheile nu se loghează și nu apar în erori.
 */
export const GATEWAY_TIMEOUT_MS = 10_000;

type Fetch = typeof fetch;
type Env = Record<string, string | undefined>;

export type GatewayConfig = { url: string; secret: string; relayKey: string };

/** `null` când lipsește oricare secret: gateway-ul se arată „neconfigurat”, fără eroare. */
export function gatewayConfig(env: Env = process.env): GatewayConfig | null {
  const url = env["WA_GATEWAY_URL"]?.trim().replace(/\/+$/, "");
  const secret = env["WA_GATEWAY_SECRET"]?.trim();
  const relayKey = env["PORTAL_RELAY_KEY"]?.trim();
  if (!url || !secret || !relayKey) return null;
  return { url, secret, relayKey };
}

export type GatewayFailure = "not_configured" | "timeout" | "network" | "http";
export type GatewayResult =
  | { ok: true; status: number; data: Record<string, unknown> | null }
  | { ok: false; status: number | null; error: GatewayFailure };

export type GatewayDeps = { fetch?: Fetch; env?: Env; timeoutMs?: number };

async function call(method: "GET" | "POST" | "DELETE", path: string, body: unknown, deps: GatewayDeps): Promise<GatewayResult> {
  const cfg = gatewayConfig(deps.env);
  if (!cfg) return { ok: false, status: null, error: "not_configured" };
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${cfg.secret}`,
    "x-relay-key": cfg.relayKey,
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(`${cfg.url}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(deps.timeoutMs ?? GATEWAY_TIMEOUT_MS),
    });
  } catch (e) {
    const name = e instanceof Error ? e.name : "";
    const error: GatewayFailure = name === "TimeoutError" || name === "AbortError" ? "timeout" : "network";
    // Doar tipul eșecului: mesajul erorii poate conține adresa gateway-ului.
    console.warn("[whatsapp:gateway] request failed", { method, error });
    return { ok: false, status: null, error };
  }
  if (!res.ok) {
    console.warn("[whatsapp:gateway] request rejected", { method, status: res.status });
    return { ok: false, status: res.status, error: "http" };
  }
  let data: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = await res.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    data = null; // 202/204 fără corp
  }
  return { ok: true, status: res.status, data };
}

const session = (id: string) => `/sessions/${encodeURIComponent(id)}`;

/** `pairingPhone` (doar cifre) cere un cod de asociere în locul codului QR. */
export const startSession = (id: string, deps: GatewayDeps = {}, pairingPhone?: string) =>
  call("POST", `${session(id)}/start`, pairingPhone ? { pairingPhone } : undefined, deps);
export const getSession = (id: string, deps: GatewayDeps = {}) => call("GET", session(id), undefined, deps);
export const deleteSession = (id: string, deps: GatewayDeps = {}) => call("DELETE", session(id), undefined, deps);
/** Gateway-ul răspunde 202; confirmarea vine prin evenimentul `message.sent` sau `message.failed`. */
export const sendText = (id: string, to: string, text: string, clientMessageId: string, deps: GatewayDeps = {}) =>
  call("POST", `${session(id)}/messages`, { to, text, clientMessageId }, deps);
