// HB3 — alegerea lui Habi pentru aplicația de telefon. Fără importuri de server: schemele sunt citite și de generator.
import { z } from "zod/v4";

import { HABI_COLOR_KEYS, HABI_FACE_KEYS, HABI_MODEL_KEYS } from "@/lib/habi/habi-look";

/**
 * Ce primește telefonul: cele trei valori scurte și dacă utilizatorul a răspuns deja la „Alege-ți asistentul”.
 * Valorile sunt text simplu, nu o listă închisă: un model adăugat mai târziu nu strică o aplicație instalată,
 * care arată Habi standard pentru ce nu cunoaște.
 */
export const MobileHabi = z.object({
  m: z.string(),
  c: z.string(),
  f: z.string(),
  asked: z.boolean(),
});

/** Ce trimite telefonul: numai valori din listă; utilizatorul vine din sesiune, niciodată din cerere. */
export const MobileHabiSave = z
  .object({
    kind: z.enum(["look", "standard", "later"]),
    m: z.enum(HABI_MODEL_KEYS as [string, ...string[]]).optional(),
    c: z.enum(HABI_COLOR_KEYS as [string, ...string[]]).optional(),
    f: z.enum(HABI_FACE_KEYS as [string, ...string[]]).optional(),
    /** Prima alegere („Așa îl vreau”): nu suprascrie un răspuns dat între timp pe site. */
    first: z.boolean().optional(),
  })
  .strict();
