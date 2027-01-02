/**
 * Prelungirea automată Storia a unui anunț: citirea și salvarea suprascrierii, scoase din `portals.functions.ts`
 * ca site-ul și aplicația de telefon (MB3) să le cheme din același loc. Accesul la anunț îl verifică apelantul.
 */
import type { StoriaAutoRenewRow } from "@/lib/portals.functions";

async function loadAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function readPropertyStoriaAutoRenew(input: { organizationId: string; propertyId: string }): Promise<StoriaAutoRenewRow> {
    const admin = await loadAdmin();
    const [{ data: property }, { data: org }] = await Promise.all([
      admin
        .from("properties")
        .select("id, storia_auto_renew")
        .eq("id", input.propertyId)
        .eq("organization_id", input.organizationId)
        .maybeSingle(),
      admin
        .from("organizations")
        .select("storia_auto_republish")
        .eq("id", input.organizationId)
        .maybeSingle(),
    ]);
    if (!property) throw new Error("Proprietatea nu a fost găsită.");
    const agencyDefault = org?.storia_auto_republish === true;
    const override = (property as { storia_auto_renew: boolean | null }).storia_auto_renew ?? null;
    return { override, agencyDefault, effective: override ?? agencyDefault };
}

export async function writePropertyStoriaAutoRenew(input: { organizationId: string; propertyId: string; override: boolean | null; actorId: string; superadmin: boolean }): Promise<{ ok: true; queued: boolean }> {
    const admin = await loadAdmin();
    const { error } = await admin
      .from("properties")
      .update({ storia_auto_renew: input.override } as never)
      .eq("id", input.propertyId)
      .eq("organization_id", input.organizationId);
    if (error) throw new Error(error.message);
    const { enqueueStoriaAutoRenewUpdate } = await import("@/lib/portals/storia/auto-renew.server");
    const queued = await enqueueStoriaAutoRenewUpdate(admin, {
      organizationId: input.organizationId, propertyId: input.propertyId, actorId: input.actorId,
      superadmin: input.superadmin,
    });
    return { ok: true, queued };
}
