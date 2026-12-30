/**
 * HB3 — alegerea lui Habi între server și aplicația de telefon. Reguli pure, aceeași listă ca pe web
 * (`src/lib/habi/habi-look.ts`); salvarea trece prin `saveHabiChoice`, ca pe site.
 */
import { type HabiChoice, type HabiSaveInput, parseHabiLook } from "@/lib/habi/habi-look";

export type MobileHabiOut = { m: string; c: string; f: string; asked: boolean };

export function mobileHabi(choice: HabiChoice): MobileHabiOut {
  return { m: choice.look.m, c: choice.look.c, f: choice.look.f, asked: choice.asked };
}

/** Cererea telefonului → ce salvează site-ul; `null` când o alegere nu are toate cele trei valori din listă. */
export function mobileHabiSave(input: { kind: "look" | "standard" | "later"; m?: unknown; c?: unknown; f?: unknown; first?: boolean | undefined }): HabiSaveInput | null {
  if (input.kind === "standard") return { kind: "standard" };
  if (input.kind === "later") return { kind: "later" };
  const look = parseHabiLook(input);
  return look ? { kind: "look", look, first: input.first === true } : null;
}
