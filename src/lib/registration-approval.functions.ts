// Aprobarea unei cereri de înscriere agenție.
// Rulează pe server: RPC-ul tranzacțional creează organizația/profilul/rolul,
// apoi trimitem automat emailul de confirmare către solicitant.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ApproveRegistrationResult = {
  ok: true;
  organizationId: string | null;
  emailSent: boolean;
};

export const approveRegistrationRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }): Promise<ApproveRegistrationResult> => {
    const { approveRegistrationCore } = await import("@/lib/registration-approval.server");
    return approveRegistrationCore(context as never, data);
  });
