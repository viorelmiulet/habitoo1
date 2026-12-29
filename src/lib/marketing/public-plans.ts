/**
 * AB1 — planurile așa cum sunt prezentate acum pe paginile publice (prețuri, limite, ordine). Paginile de prezentare,
 * blogul, datele structurate și textele de marketing citesc de aici până la pasul în care sunt aduse la planurile noi
 * din `src/lib/plans.ts`; atunci fișierul acesta dispare. Aplicația (înscriere, Abonament, SuperAdmin, server) NU îl folosește.
 */
export const PLAN_KEYS = ["basic", "pro", "unlimited"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_LABELS: Record<PlanKey, string> = { basic: "Basic", pro: "Pro", unlimited: "Unlimited" };

/** `null` = fără limită de agenți. */
export const PLAN_AGENT_LIMITS: Record<PlanKey, number | null> = { basic: 3, pro: 10, unlimited: null };

/** Prețuri în euro: tariful lunar și tariful lunar echivalent la plata anuală (-50%). */
export const PLAN_PRICES: Record<PlanKey, { monthly: number; annualMonthly: number }> = {
  basic: { monthly: 10, annualMonthly: 5 },
  pro: { monthly: 40, annualMonthly: 20 },
  unlimited: { monthly: 100, annualMonthly: 50 },
};

export function planAgentLimitLabel(plan: PlanKey): string {
  const limit = PLAN_AGENT_LIMITS[plan];
  return limit === null ? "fără limită" : `${limit} agenți`;
}

export { PLAN_VAT_NOTE } from "@/lib/plans";
