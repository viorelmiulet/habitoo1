// Ștergerea unui anunț de către cel conectat: aceeași legare pentru funcția site-ului și pentru aplicația de telefon.
import { deletePropertyCore } from "@/lib/property-delete.functions";

type RpcClient = Parameters<typeof deletePropertyCore>[0];

export async function deletePropertyForUser(ctx: { userId: string; supabase: RpcClient }, propertyId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { enqueueStatusWithdrawals } = await import("@/lib/portals/status-withdraw.server");
  const { logOperation } = await import("@/lib/portals.functions");
  const { clearProperstarCache } = await import("@/lib/portals/properstar/cache");
  const out = await deletePropertyCore(
    ctx.supabase,
    supabaseAdmin as never,
    { propertyId, actorId: ctx.userId },
    { enqueue: enqueueStatusWithdrawals, logOperation: async (i) => void (await logOperation(i)) },
  );
  clearProperstarCache(out.organizationId);
  return out;
}
