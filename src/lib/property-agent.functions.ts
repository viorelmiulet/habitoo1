/**
 * Mutarea anunțurilor către alt agent responsabil. Permisă doar managerului
 * agenției (agency_admin) și superadminului; rolul se verifică pe server.
 *
 * Perechile publicate activ se actualizează în coada existentă după mutare.
 * Declanșatorul de locuri din baza de date nu este ocolit.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };
const buildPorts = async (context: Ctx) => (await import("@/lib/property-agent.server")).buildReassignPorts(context);

export const reassignProperties = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        propertyIds: z.array(z.string().uuid()).min(1).max(100),
        toUserId: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { reassignPropertiesCore } = await import("@/lib/property-reassign.server");
    return reassignPropertiesCore(await buildPorts(context as Ctx), data);
  });

/** Anunțurile nesterse ale unui utilizator (pentru „Mută toate anunțurile”). */
export const listUserPropertyIds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { requireReassignAdmin } = await import("@/lib/property-reassign.server");
    const ports = await buildPorts(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: profile } = await admin
      .from("profiles")
      .select("organization_id")
      .eq("id", data.userId)
      .maybeSingle();
    if (!profile?.organization_id) throw new Error("Utilizatorul nu face parte din agenție.");
    await requireReassignAdmin(ports, profile.organization_id);
    const { data: rows, error } = await admin
      .from("properties")
      .select("id")
      .eq("organization_id", profile.organization_id)
      .eq("assigned_to", data.userId)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    return { ids: ((rows ?? []) as { id: string }[]).map((r) => r.id) };
  });

/** Compatibilitate: mutarea unui singur anunț, cu aceleași reguli. */
export const reassignPropertyAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ propertyId: z.string().uuid(), agentId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { reassignPropertiesCore } = await import("@/lib/property-reassign.server");
    const res = await reassignPropertiesCore(await buildPorts(context as Ctx), {
      propertyIds: [data.propertyId],
      toUserId: data.agentId,
    });
    if (res.blocked.length > 0) {
      return { ok: false as const, code: "SLOT_LIMIT", message: res.blocked[0]?.message ?? "Mutarea este blocată." };
    }
    return { ok: true as const, agentId: data.agentId };
  });
