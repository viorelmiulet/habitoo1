import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Emailul către platformă după o cerere de înscriere. Nu primește nimic din browser: cererea este citită pe server,
 * după utilizatorul sesiunii. Nu aruncă: cererea e deja trimisă când se ajunge aici.
 */
export const notifyRegistrationRequestEmail = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  try {
    const { notifyRegistrationRequest } = await import("./registration-request-email.server");
    const evidence = await notifyRegistrationRequest(context.supabase, context.userId);
    return { status: evidence?.status ?? ("none" as const) };
  } catch {
    console.error("[registration-request] Email notification failed");
    return { status: "failed" as const };
  }
});
