/**
 * GB1 — conectarea profilului Google al agenției: părți pure (fără rețea, fără bază de date), testabile.
 * Client OAuth propriu, separat de „Intră cu Google”. Nu conține niciun secret; cheile se primesc ca parametri, pe server.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getCrmUrl } from "@/lib/host";
import type { GoogleBusinessErrorCode, GoogleBusinessProfile } from "./messages";

export const GOOGLE_BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";
export const GOOGLE_BUSINESS_CALLBACK_PATH = "/api/public/google-business/oauth/callback";
export const GOOGLE_BUSINESS_STATE_TTL_MS = 10 * 60 * 1000;
export const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_OAUTH_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const GOOGLE_ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
export const GOOGLE_BUSINESS_INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";

/** Adresa exactă de redirecționare de pus în Google Cloud (domeniul CRM, fix). */
export function googleBusinessRedirectUri(): string {
  return getCrmUrl(GOOGLE_BUSINESS_CALLBACK_PATH);
}

export class GoogleBusinessError extends Error {
  constructor(public code: GoogleBusinessErrorCode) {
    super(code);
  }
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const stateKey = (secret: string) => `${secret}:google-business-state`;

export type GoogleBusinessState = { organizationId: string; userId: string; exp: number };

export function signGoogleBusinessState(input: { organizationId: string; userId: string }, secret: string, now = Date.now()): string {
  const payload = b64u(JSON.stringify({ o: input.organizationId, u: input.userId, exp: now + GOOGLE_BUSINESS_STATE_TTL_MS, n: randomBytes(8).toString("hex") }));
  return `${payload}.${createHmac("sha256", stateKey(secret)).update(payload).digest("base64url")}`;
}

export function verifyGoogleBusinessState(state: string | null | undefined, secret: string, now = Date.now()): GoogleBusinessState | null {
  if (!state || !secret) return null;
  const [payload, sig, extra] = state.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = createHmac("sha256", stateKey(secret)).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { o?: unknown; u?: unknown; exp?: unknown };
    if (typeof p.o !== "string" || typeof p.u !== "string" || typeof p.exp !== "number" || p.exp < now) return null;
    return { organizationId: p.o, userId: p.u, exp: p.exp };
  } catch {
    return null;
  }
}

/** Un singur drept (`business.manage`), acces offline, consimțământ cerut de fiecare dată ca Google să dea tokenul de reînnoire. */
export function buildGoogleBusinessOAuthUrl(clientId: string, state: string): string {
  const u = new URL(GOOGLE_OAUTH_AUTH_URL);
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", googleBusinessRedirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_BUSINESS_SCOPE);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent select_account");
  u.searchParams.set("include_granted_scopes", "false");
  u.searchParams.set("state", state);
  return u.toString();
}

export type GoogleAddress = { addressLines?: string[]; locality?: string; administrativeArea?: string } | null | undefined;

/** „Strada Exemplului 10, București”: rândurile adresei, apoi localitatea (sau județul, când localitatea lipsește). */
export function formatGoogleAddress(address: GoogleAddress): string {
  if (!address) return "";
  const parts = [...(address.addressLines ?? []), address.locality || address.administrativeArea || ""];
  return parts.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean).join(", ");
}

export type GoogleLocation = { name?: string; title?: string; storefrontAddress?: GoogleAddress; phoneNumbers?: { primaryPhone?: string } | null };
export type GoogleProfileFull = GoogleBusinessProfile & { phone: string | null };

/** `accounts/123` + `locations/456` → profilul arătat la alegere; fără identificator nu intră în listă. */
export function toGoogleProfile(accountName: string, location: GoogleLocation): GoogleProfileFull | null {
  const accountId = accountName.replace(/^accounts\//, "");
  const locationId = (location.name ?? "").replace(/^(accounts\/[^/]+\/)?locations\//, "");
  if (!accountId || !locationId) return null;
  return {
    accountId,
    locationId,
    name: (location.title ?? "").trim() || "Profil fără nume",
    address: formatGoogleAddress(location.storefrontAddress),
    phone: location.phoneNumbers?.primaryPhone?.trim() || null,
  };
}

/** Doar administratorul propriei agenții; agentul și rolurile din altă agenție nu trec. */
export function canManageGoogleProfile(roles: { role: string; organization_id: string | null }[], organizationId: string | null | undefined): boolean {
  return !!organizationId && roles.some((r) => r.role === "agency_admin" && r.organization_id === organizationId);
}

/** Deconectare: revocă la Google (fără garanție), apoi șterge tokenurile local, orice ar răspunde Google. */
export async function disconnectGoogleOrg(deps: {
  loadToken: () => Promise<string | null>;
  revoke: (token: string) => Promise<void>;
  clearTokens: () => Promise<void>;
}): Promise<{ revoked: boolean }> {
  let revoked = false;
  try {
    const token = await deps.loadToken();
    if (token) {
      await deps.revoke(token);
      revoked = true;
    }
  } catch {
    revoked = false;
  }
  await deps.clearTokens();
  return { revoked };
}
