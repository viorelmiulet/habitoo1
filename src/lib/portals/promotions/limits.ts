/**
 * Limite de promovări pe portal (logică pură), peste modelul de alocare
 * existent (`promotion_service_settings` = totalul agenției,
 * `promotion_allocations` = alocarea și consumul fiecărui agent).
 *
 * Reguli:
 *  - `null` = nelimitat, ca la sloturi;
 *  - totalul agenției nu poate depăși contractul raportat de portal;
 *  - suma alocărilor pe agenți nu poate depăși totalul agenției (sau contractul,
 *    când totalul e nelimitat);
 *  - limita se verifică pentru agentul responsabil al anunțului;
 *  - Storia nu are limite aici, iar Imobiliare.ro păstrează cardul lui propriu,
 *    pe același model.
 */
import { HOMEZZ_PROMOTION_TYPES } from "@/lib/portals/homezz/promotions";

export type PromotionLimitType = { key: string; label: string };
/** Cheia tipului pentru portalurile cu bifa „Promovat”. */
export const PROMOTED_FLAG_SERVICE = "promoted";

type PortalLike = { id: string; supports_promoted_flag?: boolean | undefined };

/** Tipurile de promovare administrate prin tabelul comun; gol = portalul nu are tabel. */
export function promotionLimitTypes(portal: PortalLike | null | undefined): PromotionLimitType[] {
  if (!portal || portal.id === "storia" || portal.id === "imobiliare_ro") return [];
  if (portal.id === "homezz") return HOMEZZ_PROMOTION_TYPES.map((t) => ({ key: String(t.id), label: t.label }));
  if (portal.supports_promoted_flag === true) return [{ key: PROMOTED_FLAG_SERVICE, label: "Promovat" }];
  return [];
}

/**
 * Cum se numără promovările folosite: `counter` = fiecare promovare confirmată
 * consumă una (HomeZZ); `occupancy` = anunțurile agentului care au acum bifa
 * „Promovat” confirmată de portal.
 */
export function promotionUsageMode(portalId: string): "counter" | "occupancy" {
  return portalId === "homezz" ? "counter" : "occupancy";
}

export function promotionAgentExhaustedMessage(input: { agentName: string; typeLabel: string; portalName: string }): string {
  return `Agentul ${input.agentName} a folosit toate promovările ${input.typeLabel} alocate pe ${input.portalName}.`;
}

export function promotionAgencyExhaustedMessage(input: { typeLabel: string; portalName: string }): string {
  return `Agenția a folosit toate promovările ${input.typeLabel} alocate pe ${input.portalName}.`;
}

/** Poarta dinaintea unei promovări: `null` = permisă, altfel mesajul de blocare. */
export function checkPromotionLimit(input: {
  agentName: string | null;
  typeLabel: string;
  portalName: string;
  /** Alocarea agentului responsabil; `null` = nelimitat în limita agenției. */
  allocation: number | null;
  agentUsed: number;
  /** Totalul agenției; `null` = nelimitat. */
  agencyTotal: number | null;
  agencyUsed: number;
  consumes?: number;
}): string | null {
  const consumes = input.consumes ?? 1;
  if (consumes <= 0) return null;
  if (input.allocation !== null && input.agentUsed + consumes > input.allocation) {
    return promotionAgentExhaustedMessage({
      agentName: input.agentName?.trim() || "responsabil", typeLabel: input.typeLabel, portalName: input.portalName,
    });
  }
  if (input.agencyTotal !== null && input.agencyUsed + consumes > input.agencyTotal) {
    return promotionAgencyExhaustedMessage({ typeLabel: input.typeLabel, portalName: input.portalName });
  }
  return null;
}

export type PromotionLimitValues = Record<string, number | null>;

/** Validarea tabelului înainte de salvare; listă goală = valid. */
export function validatePromotionLimits(input: {
  types: PromotionLimitType[];
  totals: PromotionLimitValues;
  /** Contractul raportat de portal pe tip; lipsă/`null` = portalul nu raportează. */
  contract?: Record<string, number | null> | null;
  agents: { name: string; values: PromotionLimitValues }[];
}): string[] {
  const errors: string[] = [];
  const valid = (v: number | null | undefined) => v === null || v === undefined || (Number.isInteger(v) && v >= 0);
  for (const type of input.types) {
    const total = input.totals[type.key] ?? null;
    const contract = input.contract?.[type.key] ?? null;
    if (!valid(total)) {
      errors.push(`${type.label}: totalul agenției trebuie să fie un număr întreg ≥ 0 sau gol (nelimitat).`);
      continue;
    }
    if (total !== null && contract !== null && total > contract) {
      errors.push(`${type.label}: totalul agenției (${total}) nu poate depăși contractul portalului (${contract}).`);
    }
    let sum = 0;
    for (const agent of input.agents) {
      const value = agent.values[type.key] ?? null;
      if (!valid(value)) {
        errors.push(`${type.label}: alocarea agentului ${agent.name} trebuie să fie un număr întreg ≥ 0 sau gol (nelimitat).`);
        continue;
      }
      sum += value ?? 0;
    }
    if (total !== null && sum > total) {
      errors.push(`${type.label}: suma alocărilor pe agenți (${sum}) nu poate depăși totalul agenției (${total}).`);
    } else if (total === null && contract !== null && sum > contract) {
      errors.push(`${type.label}: suma alocărilor pe agenți (${sum}) nu poate depăși contractul portalului (${contract}).`);
    }
  }
  return errors;
}

/** Cât a mai rămas dintr-o alocare; `null` = nelimitat. */
export function promotionLimitRemaining(allocated: number | null, used: number): number | null {
  return allocated === null ? null : Math.max(allocated - used, 0);
}

export type PromotionLimitsView = {
  portalKey: string;
  portalName: string;
  types: (PromotionLimitType & { total: number | null; contract: number | null; used: number })[];
  agents: { userId: string; name: string; cells: Record<string, { allocated: number | null; used: number; remaining: number | null }> }[];
};
export type PromotionLimitsSaveResult = { portalErrors: { userId: string; message: string }[] };

/**
 * Promovările rămase ale agenției pe un portal, însumate pe tipurile care au un
 * total setat; `null` = niciun total setat (nelimitat), deci nimic de arătat.
 */
export function promotionsRemainingTotal(types: { total: number | null; used: number }[]): number | null {
  const limited = types.filter((t) => t.total !== null);
  if (!limited.length) return null;
  return limited.reduce((sum, t) => sum + (promotionLimitRemaining(t.total, t.used) ?? 0), 0);
}
