/**
 * HB3 — alegerea lui Habi între server și aplicația de telefon. Reguli pure, aceeași listă ca pe web
 * (`src/lib/habi/habi-look.ts`); salvarea trece prin `saveHabiChoice`, ca pe site.
 */
import { checkHabiName, type HabiChoice, type HabiSaveInput, parseHabiLook } from "@/lib/habi/habi-look";

export type MobileHabiOut = { m: string; c: string; f: string; asked: boolean; name: string };

export function mobileHabi(choice: HabiChoice): MobileHabiOut {
  return { m: choice.look.m, c: choice.look.c, f: choice.look.f, asked: choice.asked, name: choice.name };
}

export type MobileHabiSaveResult = { ok: true; save: HabiSaveInput } | { ok: false; error: string };
export const MOBILE_HABI_LOOK_ERROR = "Alege un model, o culoare și o față din listă.";

/**
 * Cererea telefonului → ce salvează site-ul. O alegere fără toate cele trei valori din listă sau un nume
 * care nu trece regulile este refuzată cu mesajul ei. Fără `name` în cerere (aplicația instalată azi),
 * numele salvat rămâne neschimbat, și la „standard”.
 */
export function mobileHabiSave(input: { kind: "look" | "standard" | "later"; m?: unknown; c?: unknown; f?: unknown; first?: boolean | undefined; name?: string | null | undefined }): MobileHabiSaveResult {
  if (input.kind === "later") return { ok: true, save: { kind: "later" } };
  let named: { name?: string | null } = {};
  if (input.name === null) named = { name: null };
  else if (input.name !== undefined) {
    const check = checkHabiName(input.name);
    if (!check.ok) return { ok: false, error: check.error };
    named = { name: check.name };
  }
  if (input.kind === "standard") return { ok: true, save: { kind: "standard", ...named } };
  const look = parseHabiLook(input);
  return look ? { ok: true, save: { kind: "look", look, first: input.first === true, ...named } } : { ok: false, error: MOBILE_HABI_LOOK_ERROR };
}
