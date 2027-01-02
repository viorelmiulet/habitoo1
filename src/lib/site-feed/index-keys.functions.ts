import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const portalSchema = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/);
export const listPortalIndexKeys = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: allowed, error } = await context.supabase.rpc("is_superadmin");
  if (error || allowed !== true) throw new Error("Acces refuzat.");
  const { listPortalIndexKeysCore } = await import("./index-keys-admin.server");
  return listPortalIndexKeysCore();
});
export const createPortalIndexKey = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ portal: portalSchema })).handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("is_superadmin");
    if (error || allowed !== true) throw new Error("Acces refuzat.");
    const { createPortalIndexKeyCore } = await import("./index-keys-admin.server");
    return createPortalIndexKeyCore(context.supabase, context.userId, data.portal);
  });
export const revokePortalIndexKey = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ portal: portalSchema, id: z.string().uuid().optional(), legacy: z.boolean().default(false) }))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("is_superadmin");
    if (error || allowed !== true) throw new Error("Acces refuzat.");
    const { revokePortalIndexKeyCore } = await import("./index-keys-admin.server");
    return revokePortalIndexKeyCore(context.supabase, context.userId, data);
  });