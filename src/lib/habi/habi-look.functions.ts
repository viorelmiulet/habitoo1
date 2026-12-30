import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkHabiName, HABI_COLOR_KEYS, HABI_FACE_KEYS, HABI_MODEL_KEYS, type HabiColor, type HabiFace, type HabiModel } from "./habi-look";
import { saveHabiChoice } from "./habi-look.server";

const oneOf = <T extends string>(keys: readonly T[]) => z.custom<T>((value) => typeof value === "string" && (keys as readonly string[]).includes(value), "Valoare necunoscută.");

/** Numele: lipsă = rămâne cel salvat, `null` = „Habi”, altfel un nume care trece regulile, tăiat la capete. */
export const habiNameSchema = z
  .string()
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value === null) return value;
    const check = checkHabiName(value);
    if (check.ok) return check.name;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.error });
    return z.NEVER;
  });

/** Numai valori din listă; `.strict()` respinge orice alt câmp, inclusiv un alt utilizator. */
export const habiSaveSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("look"),
    look: z.object({ m: oneOf<HabiModel>(HABI_MODEL_KEYS), c: oneOf<HabiColor>(HABI_COLOR_KEYS), f: oneOf<HabiFace>(HABI_FACE_KEYS) }).strict(),
    first: z.boolean(),
    name: habiNameSchema,
  }).strict(),
  z.object({ kind: z.literal("standard"), name: habiNameSchema }).strict(),
  z.object({ kind: z.literal("later") }).strict(),
]);

/** Salvează alegerea utilizatorului conectat; utilizatorul vine din sesiune, niciodată din cerere. */
export const saveMyHabiLook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => habiSaveSchema.parse(data))
  .handler(async ({ data, context }) => saveHabiChoice(context.supabase, context.userId, data));
