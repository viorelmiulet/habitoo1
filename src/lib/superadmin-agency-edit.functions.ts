// Editarea datelor unei agenții de către superadmin, cu audit per câmp.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertNoActiveImpersonation } from "@/lib/impersonation.functions";
import { agencyDetailsSchema } from "@/lib/agency-details";

const inputSchema = z.object({
  organizationId: z.string().uuid(),
  details: agencyDetailsSchema,
  logo: z
    .object({ mimeType: z.string(), base64: z.string().max(3_000_000) })
    .nullable()
    .optional(),
  removeLogo: z.boolean().optional(),
});

type Ctx = {
  supabase: { rpc: (fn: "is_superadmin") => PromiseLike<{ data: boolean | null; error: unknown }> };
  userId: string;
};

export const saveAgencyDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as unknown as Ctx;
    const { data: isSuper, error: roleError } = await supabase.rpc("is_superadmin");
    if (roleError || isSuper !== true) {
      throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
    }
    await assertNoActiveImpersonation(userId);

    const { saveAgencyDetailsCore } = await import("@/lib/superadmin-agency-admin.server");
    return saveAgencyDetailsCore(userId, data);
  });
