// AC3 — „Proprietari noi în zona ta” pe Acasă. Citire cu drepturile utilizatorului; fără telefon sau nume.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { homeOwnersInputSchema, type HomeOwnersResult } from "./home-owners";

export const getHomeNewOwners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => homeOwnersInputSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<HomeOwnersResult> => {
    const { loadHomeOwnersForUser } = await import("./home-owners.server");
    return loadHomeOwnersForUser(context.supabase, context.userId, data.places);
  });
