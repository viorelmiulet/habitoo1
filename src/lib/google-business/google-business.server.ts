/**
 * GB1 — conexiunea Google a agenției pe server: schimb de cod, citirea profilurilor administrate, salvare criptată,
 * alegerea profilului și deconectare. Tokenurile nu părăsesc serverul, nu intră în răspunsuri și nu se scriu în jurnale.
 * Toate funcțiile primesc baza, `fetch` și cheile ca dependențe, ca testele să nu atingă Google.
 */
import { encryptPortalCredential, decryptPortalCredential } from "@/lib/portals/crypto.server";
import {
  GOOGLE_ACCOUNTS_URL,
  GOOGLE_BUSINESS_INFO_BASE,
  GOOGLE_BUSINESS_SCOPE,
  GOOGLE_OAUTH_REVOKE_URL,
  GOOGLE_OAUTH_TOKEN_URL,
  GoogleBusinessError,
  buildGoogleBusinessOAuthUrl,
  canManageGoogleProfile,
  disconnectGoogleOrg,
  googleBusinessRedirectUri,
  signGoogleBusinessState,
  toGoogleProfile,
  verifyGoogleBusinessState,
  type GoogleLocation,
  type GoogleProfileFull,
} from "./core";
import {
  GOOGLE_POSTS_SETTING_KEY,
  googlePostsAllowed,
  parseGooglePostsSetting,
  type GoogleBusinessErrorCode,
  type GoogleBusinessOverview,
  type GoogleBusinessProfile,
  type GoogleBusinessStatus,
  type GooglePostsSetting,
} from "./messages";

type Fetch = typeof fetch;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type GoogleBusinessDeps = {
  db: Db;
  fetch: Fetch;
  env: { clientId?: string | undefined; clientSecret?: string | undefined };
  now?: () => number;
  /** Regula agenției demonstrative (aceeași ca la Facebook); aruncă propoziția de refuz. */
  assertDemoAllows?: (organizationId: string) => Promise<void>;
};

const TABLE = "google_business_connections";
const MAX_ACCOUNT_PAGES = 10;
const MAX_LOCATION_PAGES = 20;
const MAX_PROFILES = 1000;

type Secrets = { clientId: string; clientSecret: string };
export function googleBusinessSecrets(env: GoogleBusinessDeps["env"]): Secrets | null {
  return env.clientId && env.clientSecret ? { clientId: env.clientId, clientSecret: env.clientSecret } : null;
}

export async function loadGooglePostsSetting(db: Db): Promise<GooglePostsSetting> {
  const { data, error } = await db.from("platform_settings").select("value").eq("key", GOOGLE_POSTS_SETTING_KEY).maybeSingle();
  // O citire eșuată lasă funcția oprită.
  return parseGooglePostsSetting(error ? null : data?.value);
}

async function actor(db: Db, userId: string): Promise<{ organizationId: string | null; admin: boolean }> {
  const [{ data: profile }, { data: roles }] = await Promise.all([
    db.from("profiles").select("organization_id").eq("id", userId).maybeSingle(),
    db.from("user_roles").select("role, organization_id").eq("user_id", userId),
  ]);
  const organizationId = (profile?.organization_id as string | null | undefined) ?? null;
  return { organizationId, admin: canManageGoogleProfile((roles ?? []) as { role: string; organization_id: string | null }[], organizationId) };
}

/** Pornită pentru agenție numai cu ambele secrete și cu acordul din SuperAdmin. */
export async function googleBusinessAvailable(deps: GoogleBusinessDeps, organizationId: string | null): Promise<boolean> {
  if (!organizationId || !googleBusinessSecrets(deps.env)) return false;
  return googlePostsAllowed(await loadGooglePostsSetting(deps.db), organizationId);
}

/** Refuză când funcția e oprită, când apelantul nu e administratorul agenției sau când agenția e demonstrativă. */
async function guard(deps: GoogleBusinessDeps, userId: string, demo = true): Promise<{ organizationId: string; secrets: Secrets }> {
  const who = await actor(deps.db, userId);
  const secrets = googleBusinessSecrets(deps.env);
  if (!secrets || !(await googleBusinessAvailable(deps, who.organizationId))) throw new GoogleBusinessError("disabled");
  if (!who.admin || !who.organizationId) throw new GoogleBusinessError("forbidden");
  if (demo) await deps.assertDemoAllows?.(who.organizationId);
  return { organizationId: who.organizationId, secrets };
}

type Row = {
  status: GoogleBusinessStatus;
  refresh_token_enc: string | null;
  account_id: string | null;
  location_id: string | null;
  location_name: string | null;
  location_address: string | null;
};
async function loadRow(db: Db, organizationId: string): Promise<Row | null> {
  const { data } = await db
    .from(TABLE)
    .select("status, refresh_token_enc, account_id, location_id, location_name, location_address")
    .eq("organization_id", organizationId)
    .maybeSingle();
  return (data as Row | null) ?? null;
}

export async function googleBusinessOverview(deps: GoogleBusinessDeps, userId: string): Promise<GoogleBusinessOverview> {
  const who = await actor(deps.db, userId);
  if (!(await googleBusinessAvailable(deps, who.organizationId))) return { available: false };
  if (!who.admin || !who.organizationId) throw new GoogleBusinessError("forbidden");
  const row = await loadRow(deps.db, who.organizationId);
  if (!row) return { available: true, status: "none", profile: null, locationId: null };
  const connected = row.status === "connected" && !!row.location_id;
  return {
    available: true,
    status: row.status,
    profile: connected ? { name: row.location_name ?? "", address: row.location_address ?? "" } : null,
    locationId: connected ? row.location_id : null,
  };
}

export async function startGoogleBusiness(deps: GoogleBusinessDeps, userId: string): Promise<{ url: string }> {
  const { organizationId, secrets } = await guard(deps, userId);
  const state = signGoogleBusinessState({ organizationId, userId }, secrets.clientSecret, deps.now?.() ?? Date.now());
  return { url: buildGoogleBusinessOAuthUrl(secrets.clientId, state) };
}

async function tokenRequest(deps: GoogleBusinessDeps, secrets: Secrets, params: Record<string, string>) {
  const res = await deps.fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: secrets.clientId, client_secret: secrets.clientSecret, ...params }).toString(),
  });
  let body: { access_token?: string; refresh_token?: string; scope?: string; error?: string } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    body = {};
  }
  return { ok: res.ok, status: res.status, body };
}

export async function exchangeGoogleCode(deps: GoogleBusinessDeps, secrets: Secrets, code: string): Promise<{ accessToken: string; refreshToken: string }> {
  const r = await tokenRequest(deps, secrets, { grant_type: "authorization_code", code, redirect_uri: googleBusinessRedirectUri() });
  if (!r.ok || !r.body.access_token) throw new GoogleBusinessError("exchange_failed");
  // Fără token de reînnoire sau fără dreptul cerut, conexiunea nu ar putea fi folosită: o tratăm ca refuz.
  if (!r.body.refresh_token || !(r.body.scope ?? "").split(/\s+/).includes(GOOGLE_BUSINESS_SCOPE)) throw new GoogleBusinessError("denied");
  return { accessToken: r.body.access_token, refreshToken: r.body.refresh_token };
}

/** Token de acces proaspăt; `invalid_grant` înseamnă acces retras sau expirat la Google. */
export async function refreshGoogleAccess(deps: GoogleBusinessDeps, secrets: Secrets, refreshToken: string): Promise<string> {
  const r = await tokenRequest(deps, secrets, { grant_type: "refresh_token", refresh_token: refreshToken });
  if (r.body.error === "invalid_grant" || r.status === 401) throw new GoogleBusinessError("expired");
  if (!r.ok || !r.body.access_token) throw new GoogleBusinessError("exchange_failed");
  return r.body.access_token;
}

async function googleGet<T>(f: Fetch, url: URL, accessToken: string): Promise<T> {
  const res = await f(url.toString(), { headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" } });
  if (res.status === 401) throw new GoogleBusinessError("expired");
  if (!res.ok) throw new GoogleBusinessError("exchange_failed");
  return (await res.json()) as T;
}

/** Conturile și profilurile administrate de contul conectat, cu paginare la ambele niveluri. */
export async function loadGoogleProfiles(f: Fetch, accessToken: string): Promise<GoogleProfileFull[]> {
  const accounts: string[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_ACCOUNT_PAGES; page++) {
    const u = new URL(GOOGLE_ACCOUNTS_URL);
    u.searchParams.set("pageSize", "20");
    if (token) u.searchParams.set("pageToken", token);
    const res = await googleGet<{ accounts?: { name?: string }[]; nextPageToken?: string }>(f, u, accessToken);
    for (const a of res.accounts ?? []) if (a.name) accounts.push(a.name);
    token = res.nextPageToken || undefined;
    if (!token) break;
  }
  const seen = new Set<string>();
  const out: GoogleProfileFull[] = [];
  let pages = 0;
  for (const account of accounts) {
    let next: string | undefined;
    do {
      if (pages++ >= MAX_LOCATION_PAGES || out.length >= MAX_PROFILES) return out;
      const u = new URL(`${GOOGLE_BUSINESS_INFO_BASE}/${account}/locations`);
      u.searchParams.set("readMask", "name,title,storefrontAddress,phoneNumbers");
      u.searchParams.set("pageSize", "100");
      if (next) u.searchParams.set("pageToken", next);
      const res = await googleGet<{ locations?: GoogleLocation[]; nextPageToken?: string }>(f, u, accessToken);
      for (const location of res.locations ?? []) {
        const profile = toGoogleProfile(account, location);
        if (!profile || seen.has(profile.locationId)) continue;
        seen.add(profile.locationId);
        out.push(profile);
      }
      next = res.nextPageToken || undefined;
    } while (next);
  }
  return out;
}

async function revokeGoogle(f: Fetch, token: string): Promise<void> {
  const res = await f(GOOGLE_OAUTH_REVOKE_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }).toString(),
  });
  if (!res.ok) throw new Error("revoke_failed");
}

async function writeRow(db: Db, organizationId: string, patch: Record<string, unknown>): Promise<void> {
  const now = new Date().toISOString();
  const { data: existing } = await db.from(TABLE).select("id").eq("organization_id", organizationId).maybeSingle();
  const { error } = existing
    ? await db.from(TABLE).update({ ...patch, updated_at: now }).eq("organization_id", organizationId)
    : await db.from(TABLE).insert({ organization_id: organizationId, ...patch, updated_at: now });
  if (error) throw new GoogleBusinessError("exchange_failed");
}

const EMPTY_PROFILE = { account_id: null, location_id: null, location_name: null, location_address: null, location_phone: null };

async function audit(db: Db, organizationId: string, actorId: string, action: string, details?: Record<string, unknown>) {
  try {
    await db.from("audit_logs").insert({ organization_id: organizationId, actor_id: actorId, action, entity: "google_business_connection", entity_id: null, new_values: details ?? null });
  } catch {
    /* jurnalul nu oprește acțiunea */
  }
}

export type GoogleCallbackResult = { ok: true } | { ok: false; error: GoogleBusinessErrorCode | "demo" };

/** Întoarcerea de la Google. Fără `state` semnat, neexpirat și al unui administrator încă în aceeași agenție nu se schimbă nimic. */
export async function handleGoogleBusinessCallback(
  deps: GoogleBusinessDeps,
  input: { state: string | null; code: string | null; error: string | null },
): Promise<GoogleCallbackResult> {
  const secrets = googleBusinessSecrets(deps.env);
  if (!secrets) return { ok: false, error: "disabled" };
  const state = verifyGoogleBusinessState(input.state, secrets.clientSecret, deps.now?.() ?? Date.now());
  if (!state) return { ok: false, error: "invalid_state" };
  const who = await actor(deps.db, state.userId);
  if (!who.admin || who.organizationId !== state.organizationId) return { ok: false, error: "invalid_state" };
  if (!(await googleBusinessAvailable(deps, state.organizationId))) return { ok: false, error: "disabled" };
  try {
    await deps.assertDemoAllows?.(state.organizationId);
  } catch {
    return { ok: false, error: "demo" };
  }
  if (input.error || !input.code) return { ok: false, error: "denied" };
  try {
    const tokens = await exchangeGoogleCode(deps, secrets, input.code);
    const profiles = await loadGoogleProfiles(deps.fetch, tokens.accessToken);
    if (profiles.length === 0) {
      // Nimic de ales: accesul abia primit se retrage și nu se păstrează nimic.
      await revokeGoogle(deps.fetch, tokens.refreshToken).catch(() => undefined);
      return { ok: false, error: "no_profiles" };
    }
    await writeRow(deps.db, state.organizationId, {
      status: "pending",
      refresh_token_enc: encryptPortalCredential(tokens.refreshToken),
      connected_by: state.userId,
      connected_at: new Date().toISOString(),
      disconnected_at: null,
      ...EMPTY_PROFILE,
    });
    await audit(deps.db, state.organizationId, state.userId, "google_business.authorized", { profiles: profiles.length });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof GoogleBusinessError ? e.code : "exchange_failed" };
  }
}

/** Profilurile contului conectat, citite acum de la Google. Un acces expirat marchează conexiunea și șterge tokenul. */
async function connectedProfiles(deps: GoogleBusinessDeps, organizationId: string, secrets: Secrets): Promise<GoogleProfileFull[]> {
  const row = await loadRow(deps.db, organizationId);
  if (!row || (row.status !== "pending" && row.status !== "connected") || !row.refresh_token_enc) {
    throw new GoogleBusinessError(row?.status === "expired" ? "expired" : "not_connected");
  }
  try {
    const refreshToken = decryptPortalCredential(row.refresh_token_enc);
    if (!refreshToken) throw new GoogleBusinessError("expired");
    return await loadGoogleProfiles(deps.fetch, await refreshGoogleAccess(deps, secrets, refreshToken));
  } catch (e) {
    if (e instanceof GoogleBusinessError && e.code === "expired") {
      await writeRow(deps.db, organizationId, { status: "expired", refresh_token_enc: null });
    }
    throw e instanceof GoogleBusinessError ? e : new GoogleBusinessError("exchange_failed");
  }
}

const publicProfile = (p: GoogleProfileFull): GoogleBusinessProfile => ({ accountId: p.accountId, locationId: p.locationId, name: p.name, address: p.address });

export async function listGoogleBusinessProfiles(deps: GoogleBusinessDeps, userId: string): Promise<{ profiles: GoogleBusinessProfile[] }> {
  const { organizationId, secrets } = await guard(deps, userId);
  return { profiles: (await connectedProfiles(deps, organizationId, secrets)).map(publicProfile) };
}

/** Alegerea se verifică pe server față de lista citită acum de la Google: un profil străin este refuzat. */
export async function chooseGoogleBusinessProfile(
  deps: GoogleBusinessDeps,
  userId: string,
  choice: { accountId: string; locationId: string },
): Promise<{ ok: true; profile: { name: string; address: string } }> {
  const { organizationId, secrets } = await guard(deps, userId);
  const profiles = await connectedProfiles(deps, organizationId, secrets);
  const profile = profiles.find((p) => p.accountId === choice.accountId && p.locationId === choice.locationId);
  if (!profile) throw new GoogleBusinessError(profiles.length === 0 ? "no_profiles" : "foreign_profile");
  await writeRow(deps.db, organizationId, {
    status: "connected",
    account_id: profile.accountId,
    location_id: profile.locationId,
    location_name: profile.name,
    location_address: profile.address,
    location_phone: profile.phone,
  });
  await audit(deps.db, organizationId, userId, "google_business.profile_chosen", { location_id: profile.locationId });
  return { ok: true, profile: { name: profile.name, address: profile.address } };
}

/** Revocă la Google și șterge tokenul și profilul din bază, chiar dacă revocarea eșuează. Merge și la agenția demonstrativă. */
export async function disconnectGoogleBusiness(deps: GoogleBusinessDeps, userId: string): Promise<{ ok: true }> {
  const { organizationId } = await guard(deps, userId, false);
  const result = await disconnectGoogleOrg({
    loadToken: async () => decryptPortalCredential((await loadRow(deps.db, organizationId))?.refresh_token_enc ?? null),
    revoke: (token) => revokeGoogle(deps.fetch, token),
    clearTokens: async () => {
      const { data: existing } = await deps.db.from(TABLE).select("id").eq("organization_id", organizationId).maybeSingle();
      if (!existing) return;
      await writeRow(deps.db, organizationId, { status: "disconnected", refresh_token_enc: null, disconnected_at: new Date().toISOString(), ...EMPTY_PROFILE });
    },
  });
  await audit(deps.db, organizationId, userId, "google_business.disconnected", { revoked: result.revoked });
  return { ok: true };
}

/** Salvează comutatorul „Postări pe Google”, cu jurnalul lui; cel care cheamă a verificat rolul de superadmin. */
export async function saveGooglePostsSettingCore(userId: string, data: { mode: GooglePostsSetting["mode"]; organizationIds: string[] }): Promise<GooglePostsSetting> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const value: GooglePostsSetting = { mode: data.mode, organizationIds: [...new Set(data.organizationIds)] };
  const { error } = await db.from("platform_settings").upsert({ key: GOOGLE_POSTS_SETTING_KEY, value: value as never, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw new Error("Setarea „Postări pe Google” nu a putut fi salvată.");
  await db.from("audit_logs").insert({ organization_id: null, actor_id: userId, action: "platform.settings_updated", entity: "platform_settings", new_values: { key: GOOGLE_POSTS_SETTING_KEY, mode: value.mode, organizations: value.organizationIds.length } });
  return value;
}
