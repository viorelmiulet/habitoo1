/**
 * Limite de promovări pe portal — citirea limitelor, poarta dinaintea unei
 * promovări și contorul „folosite”. Dependențe injectabile; implementarea
 * reală folosește aceleași tabele ca alocarea Imobiliare.ro.
 */
import { readPortalRows } from "../paginated-read.server";
import { checkPromotionLimit, promotionUsageMode } from "./limits";

export type PromotionLimitRow = { serviceKey: string; userId: string; amount: number | null; used: number };
export type PromotionLimitDeps = {
  /** Totalul agenției pe tip; tip absent sau `null` = nelimitat. */
  totals: (organizationId: string, portalKey: string) => Promise<Map<string, number | null>>;
  allocations: (organizationId: string, portalKey: string) => Promise<PromotionLimitRow[]>;
  responsible: (organizationId: string, propertyId: string) => Promise<{ userId: string | null; name: string | null }>;
  /** Anunțurile cu bifa „Promovat” confirmată, pe agent responsabil; `exceptPropertyId` nu se numără. */
  promotedByAgent: (organizationId: string, portalKey: string, exceptPropertyId?: string) => Promise<Map<string, number>>;
  addUsage: (input: { organizationId: string; portalKey: string; serviceKey: string; userId: string; delta: number }) => Promise<void>;
};

/** Promovările folosite pe agent pentru un tip, plus totalul agenției. */
export async function loadPromotionLimitUsage(
  deps: PromotionLimitDeps, input: { organizationId: string; portalKey: string; serviceKey: string; rows?: PromotionLimitRow[]; exceptPropertyId?: string },
): Promise<{ byUser: Map<string, number>; total: number }> {
  let byUser: Map<string, number>;
  if (promotionUsageMode(input.portalKey) === "occupancy") {
    byUser = await deps.promotedByAgent(input.organizationId, input.portalKey, input.exceptPropertyId);
  } else {
    const rows = input.rows ?? (await deps.allocations(input.organizationId, input.portalKey));
    byUser = new Map(rows.filter((r) => r.serviceKey === input.serviceKey).map((r) => [r.userId, r.used]));
  }
  let total = 0;
  for (const used of byUser.values()) total += used;
  return { byUser, total };
}

/** Poarta dinaintea oricărei promovări: `null` = permisă, altfel mesajul de blocare. */
export async function ensurePromotionWithinLimit(
  deps: PromotionLimitDeps,
  input: { organizationId: string; propertyId: string; portalKey: string; portalName: string; serviceKey: string; typeLabel: string },
): Promise<string | null> {
  const [totals, rows, responsible] = await Promise.all([
    deps.totals(input.organizationId, input.portalKey),
    deps.allocations(input.organizationId, input.portalKey),
    deps.responsible(input.organizationId, input.propertyId),
  ]);
  const agencyTotal = totals.get(input.serviceKey) ?? null;
  const own = responsible.userId ? rows.find((r) => r.serviceKey === input.serviceKey && r.userId === responsible.userId) : undefined;
  const allocation = own?.amount ?? null;
  // Fără nicio limită setată nu citim consumul.
  if (allocation === null && agencyTotal === null) return null;
  const usage = await loadPromotionLimitUsage(deps, {
    organizationId: input.organizationId, portalKey: input.portalKey, serviceKey: input.serviceKey, rows, exceptPropertyId: input.propertyId,
  });
  return checkPromotionLimit({
    agentName: responsible.name, typeLabel: input.typeLabel, portalName: input.portalName,
    allocation, agentUsed: responsible.userId ? usage.byUser.get(responsible.userId) ?? 0 : 0,
    agencyTotal, agencyUsed: usage.total,
  });
}

export type PromotionLimitStatus = { remaining: number | null; blocked: string | null };

/**
 * Pentru card: cât îi mai rămâne agentului responsabil pe fiecare tip
 * (`null` = nelimitat) și mesajul de limită atinsă, cu aceeași regulă ca poarta.
 */
export async function promotionLimitStatus(
  deps: PromotionLimitDeps,
  input: { organizationId: string; propertyId: string; portalKey: string; portalName: string; types: { key: string; label: string }[] },
): Promise<Record<string, PromotionLimitStatus>> {
  const [totals, rows, responsible] = await Promise.all([
    deps.totals(input.organizationId, input.portalKey),
    deps.allocations(input.organizationId, input.portalKey),
    deps.responsible(input.organizationId, input.propertyId),
  ]);
  const out: Record<string, PromotionLimitStatus> = {};
  for (const type of input.types) {
    const agencyTotal = totals.get(type.key) ?? null;
    const own = responsible.userId ? rows.find((r) => r.serviceKey === type.key && r.userId === responsible.userId) : undefined;
    const allocation = own?.amount ?? null;
    if (allocation === null && agencyTotal === null) { out[type.key] = { remaining: null, blocked: null }; continue; }
    const usage = await loadPromotionLimitUsage(deps, {
      organizationId: input.organizationId, portalKey: input.portalKey, serviceKey: type.key, rows, exceptPropertyId: input.propertyId,
    });
    const agentUsed = responsible.userId ? usage.byUser.get(responsible.userId) ?? 0 : 0;
    const left = [allocation === null ? null : allocation - agentUsed, agencyTotal === null ? null : agencyTotal - usage.total]
      .filter((v): v is number => v !== null);
    out[type.key] = {
      remaining: Math.max(Math.min(...left), 0),
      blocked: checkPromotionLimit({
        agentName: responsible.name, typeLabel: type.label, portalName: input.portalName,
        allocation, agentUsed, agencyTotal, agencyUsed: usage.total,
      }),
    };
  }
  return out;
}

/** Contorul crește doar după succesul confirmat de portal (și scade la oprirea confirmată). */
export async function recordPromotionUsage(
  deps: PromotionLimitDeps,
  input: { organizationId: string; propertyId: string; portalKey: string; serviceKey: string; delta: number },
): Promise<void> {
  if (promotionUsageMode(input.portalKey) !== "counter" || input.delta === 0) return;
  const responsible = await deps.responsible(input.organizationId, input.propertyId);
  if (!responsible.userId) return;
  await deps.addUsage({ organizationId: input.organizationId, portalKey: input.portalKey, serviceKey: input.serviceKey, userId: responsible.userId, delta: input.delta });
}

export async function promotionLimitDeps(): Promise<PromotionLimitDeps> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  return {
    async totals(organizationId, portalKey) {
      const { data } = await readPortalRows(() => db.from("promotion_service_settings").select("service_key, agency_cap")
        .eq("organization_id", organizationId).eq("portal_key", portalKey));
      return new Map(((data ?? []) as { service_key: string; agency_cap: number | null }[]).map((r) => [r.service_key, r.agency_cap ?? null]));
    },
    async allocations(organizationId, portalKey) {
      const { data } = await readPortalRows(() => db.from("promotion_allocations").select("service_key, user_id, amount, used")
        .eq("organization_id", organizationId).eq("portal_key", portalKey));
      return ((data ?? []) as { service_key: string; user_id: string; amount: number | null; used: number | null }[])
        .map((r) => ({ serviceKey: r.service_key, userId: r.user_id, amount: r.amount ?? null, used: r.used ?? 0 }));
    },
    async responsible(organizationId, propertyId) {
      const { data } = await db.from("properties").select("assigned_to").eq("id", propertyId).eq("organization_id", organizationId).maybeSingle();
      const userId = (data as { assigned_to: string | null } | null)?.assigned_to ?? null;
      if (!userId) return { userId: null, name: null };
      const { data: profile } = await db.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
      const p = profile as { full_name: string | null; email: string | null } | null;
      return { userId, name: p?.full_name || p?.email || null };
    },
    async promotedByAgent(organizationId, portalKey, exceptPropertyId) {
      const [{ data: pubs }, { data: props }] = await Promise.all([
        readPortalRows(() => db.from("portal_publications").select("property_id")
          .eq("organization_id", organizationId).eq("portal_key", portalKey).eq("enabled", true).eq("promoted", true)),
        readPortalRows(() => db.from("properties").select("id, assigned_to").eq("organization_id", organizationId)),
      ]);
      const owner = new Map(((props ?? []) as { id: string; assigned_to: string | null }[]).map((p) => [p.id, p.assigned_to]));
      const out = new Map<string, number>();
      for (const row of (pubs ?? []) as { property_id: string }[]) {
        if (row.property_id === exceptPropertyId) continue;
        const userId = owner.get(row.property_id);
        if (userId) out.set(userId, (out.get(userId) ?? 0) + 1);
      }
      return out;
    },
    async addUsage(input) {
      const { error } = await (db.rpc as unknown as (n: string, a: Record<string, unknown>) => Promise<{ error: { message: string } | null }>)("promotion_usage_add", {
        _organization_id: input.organizationId, _portal_key: input.portalKey, _service_key: input.serviceKey, _user_id: input.userId, _delta: input.delta,
      });
      if (error) throw new Error(`Promovarea folosită nu a putut fi înregistrată: ${error.message}`);
    },
  };
}
