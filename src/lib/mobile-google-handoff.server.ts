/**
 * Predarea sesiunii de la pagina de intrare către telefon. Sesiunea stă criptată cel mult două minute și
 * dispare la prima ridicare; serverul nu creează sesiuni, doar o duce pe cea primită de pagină.
 * Nimic de aici nu scrie tokenuri, coduri sau secrete în jurnal.
 */
import {
  HANDOFF_EXPIRED,
  HANDOFF_LOCKED,
  HANDOFF_REFUSED,
  HANDOFF_TTL_SECONDS,
  HANDOFF_WRONG_CODE,
  NO_ATTEMPT,
  SHORT_CODE_ALPHABET,
  handoffStepLine,
  type HandoffDetail,
  type HandoffStep,
  SHORT_CODE_LENGTH,
  HANDOFF_ERROR_CODES,
  HANDOFF_PAGE_STEPS,
  handoffErrorCode,
  isAttemptId,
  isHandoffChallenge,
  isHandoffSecret,
  isPageStep,
  isLinkCode,
  normalizeShortCode,
} from "./mobile-google-handoff";

const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sha256Hex(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

/**
 * Identificatorul din jurnal al unei încercări: 8 caractere din amprenta cererii telefonului. Cererea este
 * amprenta unui secret aleator, deci și identificatorul este aleator; din el nu se poate afla nici cererea,
 * nici secretul, și nu spune nimic despre cont. Pagina și telefonul ajung la același identificator fără ca
 * vreunul să-l trimită celuilalt.
 */
export async function handoffAttemptId(challenge: string): Promise<string> {
  return (await sha256Hex(`habitoo-handoff-attempt:${challenge}`)).slice(0, 8);
}

export type HandoffLog = (attempt: string, step: HandoffStep, detail?: HandoffDetail) => void;

/** Scrie un pas în jurnalul serverului: identificatorul încercării, pasul și, la refuz, un cod din listă. */
export const logHandoffStep: HandoffLog = (attempt, step, detail) => {
  console.log(handoffStepLine(attempt, step, detail));
};

/** Amprenta codului scurt, legată de cererea lui: același cod la altă cerere dă altă amprentă. */
export const shortCodeHash = (challenge: string, code: string) => sha256Hex(`${challenge}:${code}`);

async function aesKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", encoder.encode(`habitoo-mobile-handoff:${secret}`));
  return crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** AES-256-GCM; cererea (amprenta secretului) este legată de text, deci un rând mutat la altă cerere nu se deschide. */
export async function sealSession(secret: string, challenge: string, session: { accessToken: string; refreshToken: string }): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(challenge) },
    await aesKey(secret),
    encoder.encode(JSON.stringify([session.accessToken, session.refreshToken])),
  );
  return `${b64(iv)}.${b64(new Uint8Array(sealed))}`;
}

export async function openSession(secret: string, challenge: string, cipher: string): Promise<{ accessToken: string; refreshToken: string } | null> {
  try {
    const [iv, body] = cipher.split(".");
    if (!iv || !body) return null;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: encoder.encode(challenge) }, await aesKey(secret), unb64(body));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(plain));
    if (!Array.isArray(parsed) || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") return null;
    return { accessToken: parsed[0], refreshToken: parsed[1] };
  } catch {
    return null;
  }
}

export function newLinkCode(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export function newShortCode(): string {
  const limit = 256 - (256 % SHORT_CODE_ALPHABET.length);
  let code = "";
  while (code.length < SHORT_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < limit && code.length < SHORT_CODE_LENGTH) code += SHORT_CODE_ALPHABET[byte % SHORT_CODE_ALPHABET.length];
    }
  }
  return code;
}

export type HandoffRedeemRow = { status: "ok"; cipher: string } | { status: "missing" | "locked" | "wrong" };

export type HandoffStore = {
  deposit(row: { challenge: string; linkHash: string; shortHash: string; cipher: string; userId: string; ttlSeconds: number }): Promise<void>;
  redeem(input: { challenge: string; codeHash: string; short: boolean }): Promise<HandoffRedeemRow>;
};

export type HandoffDeps = {
  /** Cheia de criptare a serverului (MOBILE_HANDOFF_KEY). */
  key: string;
  store: HandoffStore;
  /** Cine este proprietarul sesiunii primite; null când tokenul nu este al unei sesiuni valabile. */
  verify(accessToken: string): Promise<{ userId: string; email: string | null } | null>;
  /** Jurnalul pașilor; fără el nu se scrie nimic. */
  log?: HandoffLog;
};

export type HandoffDeposit =
  | { ok: true; email: string | null; linkCode: string; shortCode: string; seconds: number }
  | { ok: false; status: 400 | 401 };

/** Pagina predă sesiunea abia primită. Răspunsul poartă codurile, niciodată sesiunea. */
export async function depositHandoff(deps: HandoffDeps, input: { challenge: unknown; accessToken: unknown; refreshToken: unknown }): Promise<HandoffDeposit> {
  const { challenge, accessToken, refreshToken } = input;
  if (!isHandoffChallenge(challenge)) {
    deps.log?.(NO_ATTEMPT, "refused", "bad_request");
    return { ok: false, status: 400 };
  }
  const attempt = await handoffAttemptId(challenge);
  const refuse = (status: 400 | 401): HandoffDeposit => {
    deps.log?.(attempt, "refused", status === 401 ? "bad_session" : "bad_request");
    return { ok: false, status };
  };
  if (typeof accessToken !== "string" || accessToken.split(".").length !== 3 || accessToken.length > 8000) return refuse(401);
  if (typeof refreshToken !== "string" || refreshToken.length < 4 || refreshToken.length > 2000) return refuse(400);
  const owner = await deps.verify(accessToken);
  if (!owner) return refuse(401);
  const linkCode = newLinkCode();
  const shortCode = newShortCode();
  await deps.store.deposit({
    challenge,
    linkHash: await sha256Hex(linkCode),
    shortHash: await shortCodeHash(challenge, shortCode),
    cipher: await sealSession(deps.key, challenge, { accessToken, refreshToken }),
    userId: owner.userId,
    ttlSeconds: HANDOFF_TTL_SECONDS,
  });
  deps.log?.(attempt, "deposited");
  return { ok: true, email: owner.email, linkCode, shortCode, seconds: HANDOFF_TTL_SECONDS };
}

export type HandoffRedeem = { accessToken: string | null; refreshToken: string | null; message: string | null; canRetry: boolean };
const refusal = (message: string, canRetry: boolean): HandoffRedeem => ({ accessToken: null, refreshToken: null, message, canRetry });

/** Telefonul ridică sesiunea cu secretul lui și cu un cod: cel din link sau cel scurt, scris de agent. */
export async function redeemHandoff(deps: Pick<HandoffDeps, "key" | "store" | "log">, input: { secret: string; code: string }): Promise<HandoffRedeem> {
  if (!isHandoffSecret(input.secret)) {
    deps.log?.(NO_ATTEMPT, "refused", "bad_secret");
    return refusal(HANDOFF_REFUSED, false);
  }
  const challenge = await sha256Hex(input.secret);
  const attempt = await handoffAttemptId(challenge);
  const linkCode = isLinkCode(input.code) ? input.code : null;
  const shortCode = linkCode ? null : normalizeShortCode(input.code);
  if (!linkCode && !shortCode) {
    deps.log?.(attempt, "refused", "bad_code");
    return refusal(HANDOFF_WRONG_CODE, true);
  }
  const row = await deps.store.redeem(
    linkCode ? { challenge, codeHash: await sha256Hex(linkCode), short: false } : { challenge, codeHash: await shortCodeHash(challenge, shortCode ?? ""), short: true },
  );
  if (row.status !== "ok") {
    deps.log?.(attempt, "refused", row.status);
    if (row.status === "missing") return refusal(HANDOFF_EXPIRED, false);
    if (row.status === "locked") return refusal(HANDOFF_LOCKED, false);
    // Un cod din link care nu se potrivește vine de la alt telefon sau de la altă cerere: nu are rost reîncercat.
    return linkCode ? refusal(HANDOFF_REFUSED, false) : refusal(HANDOFF_WRONG_CODE, true);
  }
  const session = await openSession(deps.key, challenge, row.cipher);
  if (!session) {
    deps.log?.(attempt, "refused", "unreadable");
    return refusal(HANDOFF_REFUSED, false);
  }
  deps.log?.(attempt, linkCode ? "picked_link" : "picked_code");
  return { accessToken: session.accessToken, refreshToken: session.refreshToken, message: null, canRetry: false };
}

function handoffKey(): string {
  const key = process.env["MOBILE_HANDOFF_KEY"];
  if (!key) throw new Error("Missing MOBILE_HANDOFF_KEY");
  return key;
}

async function databaseStore(): Promise<HandoffStore> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    async deposit(row) {
      const { error } = await supabaseAdmin.rpc("mobile_handoff_deposit", {
        p_challenge: row.challenge,
        p_link_hash: row.linkHash,
        p_short_hash: row.shortHash,
        p_cipher: row.cipher,
        p_user_id: row.userId,
        p_ttl_seconds: row.ttlSeconds,
      });
      if (error) throw new Error(`mobile_handoff_deposit: ${error.code ?? "error"}`);
    },
    async redeem(input) {
      const { data, error } = await supabaseAdmin.rpc("mobile_handoff_redeem", { p_challenge: input.challenge, p_code_hash: input.codeHash, p_short: input.short });
      if (error) throw new Error(`mobile_handoff_redeem: ${error.code ?? "error"}`);
      const answer = (data ?? {}) as { status?: string; cipher?: string };
      if (answer.status === "ok" && typeof answer.cipher === "string") return { status: "ok", cipher: answer.cipher };
      return { status: answer.status === "locked" ? "locked" : answer.status === "wrong" ? "wrong" : "missing" };
    },
  };
}

/** Proprietarul unei sesiuni reale: semnătura tokenului o verifică serviciul de conturi, nu acest cod. */
async function verifySession(accessToken: string): Promise<{ userId: string; email: string | null } | null> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY");
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getClaims(accessToken);
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { userId: claims.sub, email: typeof claims["email"] === "string" ? claims["email"] : null };
}

export async function depositHandoffFromPage(input: { challenge: unknown; accessToken: unknown; refreshToken: unknown }): Promise<HandoffDeposit> {
  return depositHandoff({ key: handoffKey(), store: await databaseStore(), verify: verifySession, log: logHandoffStep }, input);
}

export async function redeemHandoffForPhone(input: { secret: string; code: string }): Promise<HandoffRedeem> {
  return redeemHandoff({ key: handoffKey(), store: await databaseStore(), log: logHandoffStep }, input);
}

export type StepInput = { attempt: string; step: (typeof HANDOFF_PAGE_STEPS)[number]; code: (typeof HANDOFF_ERROR_CODES)[number] | null };

/**
 * Citește un pas anunțat de pagină. Trec numai identificatorul de 8 caractere, un pas din lista paginii și,
 * la `return_error`, un cod din lista de erori (orice altceva devine „other”). Restul cererii este aruncat.
 */
export function readHandoffStep(text: string): StepInput | null {
  if (text.length > 200) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const { t, step, code } = parsed as { t?: unknown; step?: unknown; code?: unknown };
  if (!isAttemptId(t) || !isPageStep(step)) return null;
  return { attempt: t, step, code: step === "return_error" ? handoffErrorCode(code) : null };
}

/** Limita de cereri a jurnalului, ținută în bază: cel mult 40 de pași pe încercare și 300 pe minut în total. */
export async function handoffStepAllowed(attempt: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.rpc("mobile_handoff_step_allow", { p_attempt: attempt });
  return !error && data === true;
}

/** Pasul anunțat de pagină ajunge în jurnal numai dacă are forma cerută și limita îl lasă. */
export async function recordHandoffStep(text: string, deps: { allowed(attempt: string): Promise<boolean>; log: HandoffLog }): Promise<boolean> {
  const input = readHandoffStep(text);
  if (!input) return false;
  if (!(await deps.allowed(input.attempt).catch(() => false))) return false;
  deps.log(input.attempt, input.step, input.code ?? undefined);
  return true;
}
