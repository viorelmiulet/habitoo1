/**
 * Cheia de reluare a unui pas eșuat din „Completează cu AI”: rezultatele pașilor reușiți, semnate pe server.
 * Agentul o trimite înapoi ca să reia numai pasul eșuat, fără alte credite; nu poate fi modificată, expiră în
 * 15 minute și aparține unui singur utilizator. Nu conține poze.
 */
import type { AutofillStepOutputs } from "./autofill.server";
import { AUTOFILL_STEPS, type AutofillStepId } from "./steps";

export const AUTOFILL_RESUME_TTL_MS = 15 * 60_000;
/** De câte ori poate fi reluată o completare fără alte credite. */
export const AUTOFILL_RESUME_MAX_RETRIES = 3;

export type AutofillResume = { v: 1; user: string; nonce: string; exp: number; failed: AutofillStepId[]; done: AutofillStepOutputs };

const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function b64text(text: string): string {
  const bytes = encoder.encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function textOf(value: string): string {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}
async function mac(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(`habitoo-autofill-resume:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
}

export async function signAutofillResume(secret: string, resume: AutofillResume): Promise<string> {
  const body = b64text(JSON.stringify(resume));
  return `${body}.${await mac(secret, body)}`;
}

/** Cheia validă a acestui utilizator sau null (modificată, expirată, a altcuiva). */
export async function readAutofillResume(secret: string, token: string, userId: string, now = Date.now()): Promise<AutofillResume | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = await mac(secret, body);
  if (expected.length !== signature.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const parsed = JSON.parse(textOf(body)) as AutofillResume;
    if (parsed.v !== 1 || parsed.user !== userId || typeof parsed.exp !== "number" || parsed.exp < now || typeof parsed.nonce !== "string") return null;
    if (!Array.isArray(parsed.failed) || !parsed.failed.every((s) => (AUTOFILL_STEPS as readonly string[]).includes(s))) return null;
    return parsed;
  } catch {
    return null;
  }
}
