// TR3 — turul cu Habi din aplicația de telefon. Fără importuri de server: schemele sunt citite și de generator.
import { z } from "zod/v4";

import { MOBILE_TOUR_PARTS } from "@/lib/mobile-habi-tour";

/**
 * Ce primește telefonul. Părțile sunt text simplu, nu o listă închisă: o parte adăugată mai târziu nu strică o
 * aplicație instalată, care ține seama numai de cele pe care le cunoaște.
 */
export const MobileHabiTour = z.object({
  offer: z.boolean(),
  done: z.array(z.string()),
});

/** Ce trimite telefonul: turul a pornit, a fost amânat sau o parte a fost văzută până la capăt. */
export const MobileHabiTourMark = z
  .object({
    mark: z.enum(["started", "later", "part"]),
    part: z.enum(MOBILE_TOUR_PARTS).optional(),
  })
  .strict();
