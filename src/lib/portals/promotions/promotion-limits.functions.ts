/**
 * Limitele de promovări ale agenției pe un portal (în afară de Storia;
 * Imobiliare.ro are cardul lui, pe același model): totalul agenției și
 * alocarea fiecărui agent, pe tip. Acces ca la locurile de publicare:
 * administratorul propriei agenții sau SuperAdmin pe agenția indicată.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireSlotAdminOrg } from "@/lib/portals/slots.server";
import {
  promotionLimitRemaining,
  promotionLimitTypes,
  promotionsRemainingTotal,
  validatePromotionLimits,
  type PromotionLimitsSaveResult,
  type PromotionLimitsView,
} from "./limits";

const amount = z.number().int().min(0).max(100_000).nullable();
const viewInput = z.object({ organizationId: z.string().uuid().optional(), portalKey: z.string().min(1).max(60) });
const saveInput = viewInput.extend({
  totals: z.record(z.string().max(40), amount),
  agents: z.array(z.object({ userId: z.string().uuid(), values: z.record(z.string().max(40), amount) })).max(500),
});

async function portalWithTypes(portalKey: string) {
  const { getPortalDefinition } = await import("@/lib/portals/registry");
  const definition = getPortalDefinition(portalKey);
  const types = promotionLimitTypes(definition);
  if (!definition || !types.length) throw new Error("Acest portal nu are promovări administrate din Habitoo.");
  return { definition, types };
}

async function agencyUsers(organizationId: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { readPortalRows } = await import("../paginated-read.server");
  const { data } = await readPortalRows(() => db.from("profiles").select("id, full_name, email").eq("organization_id", organizationId));
  return ((data ?? []) as { id: string; full_name: string | null; email: string | null }[])
    .map((row) => ({ userId: row.id, name: row.full_name || row.email || "Utilizator" }))
    .sort((a, b) => a.name.localeCompare(b.name, "ro"));
}

/** Contractul raportat de portal, pe tip; `null` = portalul nu raportează (sau citirea a eșuat). */
async function portalContract(organizationId: string, portalKey: string): Promise<Record<string, number | null> | null> {
  if (portalKey !== "homezz") return null;
  const { loadHomezzContractPromotions, homezzAgentDeps } = await import("@/lib/portals/homezz/agents.server");
  const contract = await loadHomezzContractPromotions(organizationId, await homezzAgentDeps());
  return contract?.length ? Object.fromEntries(contract.map((p) => [String(p.id), p.total])) : null;
}

export const getPortalPromotionLimits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => viewInput.parse(input))
  .handler(async ({ data, context }): Promise<PromotionLimitsView> => {
    const organizationId = await requireSlotAdminOrg(context as never, data.organizationId ?? null);
    const { definition, types } = await portalWithTypes(data.portalKey);
    const limits = await import("./limits.server");
    const deps = await limits.promotionLimitDeps();
    const [users, totals, rows, contract] = await Promise.all([
      agencyUsers(organizationId),
      deps.totals(organizationId, definition.id),
      deps.allocations(organizationId, definition.id),
      portalContract(organizationId, definition.id),
    ]);
    const usage = new Map<string, { byUser: Map<string, number>; total: number }>();
    for (const type of types) {
      usage.set(type.key, await limits.loadPromotionLimitUsage(deps, { organizationId, portalKey: definition.id, serviceKey: type.key, rows }));
    }
    return {
      portalKey: definition.id,
      portalName: definition.display_name,
      types: types.map((type) => ({
        ...type, total: totals.get(type.key) ?? null, contract: contract?.[type.key] ?? null, used: usage.get(type.key)?.total ?? 0,
      })),
      agents: users.map((user) => ({
        ...user,
        cells: Object.fromEntries(types.map((type) => {
          const allocated = rows.find((r) => r.serviceKey === type.key && r.userId === user.userId)?.amount ?? null;
          const used = usage.get(type.key)?.byUser.get(user.userId) ?? 0;
          return [type.key, { allocated, used, remaining: promotionLimitRemaining(allocated, used) }];
        })),
      })),
    };
  });

/**
 * Rezumatul de pe cardurile din grila de portaluri: promovările rămase ale
 * agenției pe fiecare portal activat. Doar din datele Habitoo, fără apel la portal.
 */
export const getPortalPromotionSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ organizationId: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data, context }): Promise<{ remaining: Record<string, number> }> => {
    const organizationId = await requireSlotAdminOrg(context as never, data.organizationId ?? null);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { getPortalDefinition } = await import("@/lib/portals/registry");
    const { data: connections } = await db.from("portal_connections").select("portal").eq("organization_id", organizationId).eq("activated", true);
    const limits = await import("./limits.server");
    const deps = await limits.promotionLimitDeps();
    const remaining: Record<string, number> = {};
    for (const row of (connections ?? []) as { portal: string }[]) {
      const definition = getPortalDefinition(row.portal);
      const types = promotionLimitTypes(definition);
      if (!definition || !types.length) continue;
      const [totals, rows] = await Promise.all([deps.totals(organizationId, definition.id), deps.allocations(organizationId, definition.id)]);
      const cells: { total: number | null; used: number }[] = [];
      for (const type of types) {
        const usage = await limits.loadPromotionLimitUsage(deps, { organizationId, portalKey: definition.id, serviceKey: type.key, rows });
        cells.push({ total: totals.get(type.key) ?? null, used: usage.total });
      }
      const left = promotionsRemainingTotal(cells);
      if (left !== null) remaining[definition.id] = left;
    }
    return { remaining };
  });

export const savePortalPromotionLimits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveInput.parse(input))
  .handler(async ({ data, context }): Promise<PromotionLimitsSaveResult> => {
    const organizationId = await requireSlotAdminOrg(context as never, data.organizationId ?? null);
    const actorId = (context as { userId: string }).userId;
    const { definition, types } = await portalWithTypes(data.portalKey);
    const [users, contract] = await Promise.all([agencyUsers(organizationId), portalContract(organizationId, definition.id)]);
    const names = new Map(users.map((u) => [u.userId, u.name]));
    const agents = data.agents.filter((a) => names.has(a.userId));
    const errors = validatePromotionLimits({
      types, totals: data.totals, contract,
      agents: agents.map((a) => ({ name: names.get(a.userId)!, values: a.values })),
    });
    if (errors.length) throw new Error(errors.join(" "));

    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const settings = await db.from("promotion_service_settings").upsert(
      types.map((type) => ({
        organization_id: organizationId, portal_key: definition.id, service_key: type.key, enabled: true,
        agency_cap: data.totals[type.key] ?? null, updated_by: actorId,
      })) as never,
      { onConflict: "organization_id,portal_key,service_key" },
    );
    if (settings.error) throw new Error("Totalul agenției nu a putut fi salvat.");
    if (agents.length) {
      // `used` nu se trimite: contorul îl modifică doar serverul, după confirmarea portalului.
      const saved = await db.from("promotion_allocations").upsert(
        agents.flatMap((agent) => types.map((type) => ({
          organization_id: organizationId, portal_key: definition.id, service_key: type.key, user_id: agent.userId,
          amount: agent.values[type.key] ?? null, updated_by: actorId,
        }))) as never,
        { onConflict: "organization_id,portal_key,service_key,user_id" },
      );
      if (saved.error) throw new Error("Alocările pe agenți nu au putut fi salvate.");
    }
    await db.from("audit_logs").insert({
      organization_id: organizationId, actor_id: actorId, created_by: actorId, action: "portal.promotion_limits",
      entity: "organizations", entity_id: organizationId,
      new_values: { portal: definition.id, totals: data.totals, agents: agents.map((a) => ({ agent_id: a.userId, values: a.values })) },
    } as never);

    if (definition.id !== "homezz") return { portalErrors: [] };
    // Limita din Habitoo este deja salvată; refuzul HomeZZ ajunge lângă agent.
    const { syncHomezzPromotionLimits, homezzAgentDeps } = await import("@/lib/portals/homezz/agents.server");
    return { portalErrors: await syncHomezzPromotionLimits(organizationId, actorId, agents, await homezzAgentDeps()) };
  });
