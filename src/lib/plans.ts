/**
 * Planurile de abonament ale agențiilor: limita de conturi și prețurile reale. Sursa unică a aplicației.
 * La Solo limita numără toate conturile active, cu administratorul (un singur cont cu totul); la celelalte planuri
 * numără agenții activi, fără administrator. Regula este aceeași în baza de date (`public.plan_seats_used`).
 * Limitele trebuie să rămână sincronizate cu funcția DB `public.plan_agent_limit`, iar mesajul de la limită cu
 * `public.plan_seat_limit_message`. Planul `unlimited` nu are limită de agenți (`null`), nu un număr foarte mare.
 * Un plan fără plată lunară are `monthly: null`, nu 0.
 */
export const PLAN_KEYS = ["solo", "basic", "pro", "unlimited"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_LABELS: Record<PlanKey, string> = {
  solo: "Solo",
  basic: "Basic",
  pro: "Pro",
  unlimited: "Unlimited",
};

/** `null` = fără limită de agenți. La Solo, 1 înseamnă un singur cont cu totul (vezi `planCountsEveryAccount`). */
export const PLAN_AGENT_LIMITS: Record<PlanKey, number | null> = {
  solo: 1,
  basic: 5,
  pro: 10,
  unlimited: null,
};

/** Termenele plătite: 30 de zile (lunar) și 12 luni (anual). */
export const PAID_TERMS = ["30d", "12m"] as const;
export type PaidTerm = (typeof PAID_TERMS)[number];

/**
 * Prețuri în euro, fără TVA: tariful lunar (`null` = planul nu are plată lunară), tariful lunar echivalent la plata
 * anuală și dacă prețul anual este prezentat ca reducere față de cel lunar.
 */
export type PlanPrice = { monthly: number | null; annualMonthly: number; annualDiscount: boolean };
export const PLAN_PRICES: Record<PlanKey, PlanPrice> = {
  solo: { monthly: null, annualMonthly: 5, annualDiscount: false },
  basic: { monthly: 30, annualMonthly: 15, annualDiscount: true },
  pro: { monthly: 50, annualMonthly: 25, annualDiscount: true },
  unlimited: { monthly: 200, annualMonthly: 100, annualDiscount: true },
};

/**
 * Prețurile dinaintea planurilor noi. Le păstrează numai agențiile care existau atunci, cât rămân pe planul lor
 * (`organizations.legacy_price_plan`), și la reînnoire, și la trecerea între lunar și anual.
 */
export type LegacyPlanKey = Exclude<PlanKey, "solo">;
export const LEGACY_PLAN_PRICES: Record<LegacyPlanKey, PlanPrice> = {
  basic: { monthly: 10, annualMonthly: 5, annualDiscount: true },
  pro: { monthly: 40, annualMonthly: 20, annualDiscount: true },
  unlimited: { monthly: 100, annualMonthly: 50, annualDiscount: true },
};
export const LEGACY_PRICE_NOTE = "Prețul tău actual, păstrat cât rămâi pe acest plan";
export const SOLO_ANNUAL_ONLY_MESSAGE = "Planul Solo are numai plată anuală.";
export const ANNUAL_ONLY_LABEL = "Numai plată anuală";
export const SOLO_SINGLE_ACCOUNT_MESSAGE = "Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.";
export const SINGLE_ACCOUNT_LABEL = "un singur cont";

export function normalizePlan(plan?: string | null): PlanKey {
  const value = (plan ?? "").toLowerCase();
  if (value === "solo") return "solo";
  if (value === "pro" || value === "growth") return "pro";
  // Valorile istorice „business”/„enterprise” devin planul Unlimited.
  if (value === "unlimited" || value === "business" || value === "enterprise") return "unlimited";
  return "basic";
}

/** Termenele plătite pe care le are planul: Solo numai anual, celelalte lunar și anual. */
export function planTerms(plan?: string | null): PaidTerm[] {
  return PLAN_PRICES[normalizePlan(plan)].monthly === null ? ["12m"] : ["30d", "12m"];
}

export function planAllowsTerm(plan: string | null | undefined, term: string | null | undefined): boolean {
  return (planTerms(plan) as string[]).includes(term ?? "");
}

/** Propoziția de refuz pentru un termen pe care planul nu îl are; `null` când termenul este în regulă. */
export function planTermRefusal(plan: string | null | undefined, term: string | null | undefined): string | null {
  if (term !== "30d" || planAllowsTerm(plan, term)) return null;
  return `Planul ${planLabel(plan)} are numai plată anuală.`;
}

/** Agenția își păstrează prețul vechi numai pe planul pentru care are marcajul. */
export function keepsLegacyPrice(plan: string | null | undefined, legacyPricePlan: string | null | undefined): boolean {
  if (!legacyPricePlan) return false;
  const key = normalizePlan(plan);
  return key !== "solo" && normalizePlan(legacyPricePlan) === key && legacyPricePlan.toLowerCase() === key;
}

/** Prețul planului pentru o agenție: cel vechi dacă îl păstrează pe acest plan, altfel cel nou. */
export function planPrice(plan?: string | null, legacyPricePlan?: string | null): PlanPrice & { legacy: boolean } {
  const key = normalizePlan(plan);
  if (key !== "solo" && keepsLegacyPrice(key, legacyPricePlan)) return { ...LEGACY_PLAN_PRICES[key], legacy: true };
  return { ...PLAN_PRICES[key], legacy: false };
}

/** Totalul facturat pe an la plata anuală. */
export function planAnnualTotal(plan?: string | null, legacyPricePlan?: string | null): number {
  return planPrice(plan, legacyPricePlan).annualMonthly * 12;
}

/** Limita de agenți a planului; `null` înseamnă fără limită. */
export function planAgentLimit(plan?: string | null): number | null {
  return PLAN_AGENT_LIMITS[normalizePlan(plan)];
}

export function planLabel(plan?: string | null): string {
  return PLAN_LABELS[normalizePlan(plan)];
}

/** La Solo locul unic este al administratorului: se numără toate conturile active, nu numai agenții. */
export function planCountsEveryAccount(plan?: string | null): boolean {
  return normalizePlan(plan) === "solo";
}

/** Locurile folosite, numărate după regula planului: la Solo toate conturile active, altfel agenții activi. */
export function planSeatsUsed(plan: string | null | undefined, members: readonly { is_active: boolean; roles: readonly string[] }[]): number {
  const everyone = planCountsEveryAccount(plan);
  return members.filter((m) => m.is_active && (everyone || m.roles.includes("agent"))).length;
}

/** Textul limitei pentru interfață: „un singur cont” la Solo, „fără limită” la Unlimited. */
export function planAgentLimitLabel(plan?: string | null): string {
  if (planCountsEveryAccount(plan)) return SINGLE_ACCOUNT_LABEL;
  const limit = planAgentLimit(plan);
  if (limit === null) return "fără limită";
  return limit === 1 ? "1 agent" : `${limit} agenți`;
}

/** Locurile folosite, în cuvinte: „un singur cont, folosit” la Solo, „2 din 5 agenți activi” la celelalte. */
export function planSeatsUsedLabel(plan: string | null | undefined, used: number, limit: number | null): string {
  if (planCountsEveryAccount(plan)) return used === 1 ? `${SINGLE_ACCOUNT_LABEL}, folosit` : `${used} conturi active din 1`;
  return limit === null ? `${used} agenți activi · fără limită de locuri` : `${used} din ${limit} agenți activi`;
}

/** Rândul cu locurile din ecranul de echipă (site și telefon). */
export function teamSeatsLine(plan: string | null | undefined, used: number, limit: number | null): string {
  if (planCountsEveryAccount(plan)) return used === 1 ? "Un singur cont, folosit" : `${used} conturi active din 1`;
  return limit === null ? `${used} agenți activi` : `${used} din ${limit} locuri`;
}

/** Refuzul trecerii pe Solo când agenția are mai multe conturi active (același text ca în baza de date). */
export function soloSwitchRefusal(accounts: number): string {
  return `Planul Solo are un singur cont, dar agenția are ${accounts} conturi active, cu tot cu invitațiile în așteptare.`;
}

/**
 * Eticheta pentru numărul de locuri stocat în `organizations.max_users`. Planul
 * Unlimited este salvat ca sentinelă foarte mare, deci nu afișăm cifra brută.
 */
export const UNLIMITED_SEATS_SENTINEL = 1_000_000;

export function seatLimitLabel(maxUsers?: number | null): string {
  if (maxUsers == null || maxUsers >= UNLIMITED_SEATS_SENTINEL) return "fără limită";
  return String(maxUsers);
}

/** Mențiunea de TVA afișată lângă prețurile abonamentelor. */
export const PLAN_VAT_NOTE = "+ TVA";

/** Tariful aplicat în funcție de termenul abonamentului (30 zile = lunar, 12 luni = anual). */
export function planPriceLabel(plan?: string | null, term?: string | null, legacyPricePlan?: string | null): string {
  const price = planPrice(plan, legacyPricePlan);
  const annual = `${price.annualMonthly}€/lună · facturat anual, ${price.annualMonthly * 12}€/an`;
  if (term === "12m") return annual;
  if (price.monthly === null) return `${annual} · ${ANNUAL_ONLY_LABEL.toLowerCase()}`;
  if (term === "30d") return `${price.monthly}€/lună`;
  return `${price.monthly}€/lună sau ${price.annualMonthly}€/lună anual`;
}

/** Următorul plan superior, pentru mesajul de upgrade (fără flux de plată): Solo → Basic → Pro → Unlimited. */
export function nextPlan(plan?: string | null): PlanKey | null {
  const index = PLAN_KEYS.indexOf(normalizePlan(plan));
  return PLAN_KEYS[index + 1] ?? null;
}

/** Mesajul de la limita de conturi: spune planul și propune planul următor (același text ca în baza de date). */
export function planSeatLimitMessage(plan?: string | null): string {
  const key = normalizePlan(plan);
  if (planCountsEveryAccount(key)) return SOLO_SINGLE_ACCOUNT_MESSAGE;
  const limit = PLAN_AGENT_LIMITS[key];
  const upgrade = nextPlan(key);
  if (limit === null || !upgrade) return "Ai atins limita de agenți a planului.";
  return `Ai atins limita planului ${PLAN_LABELS[key]} de ${limit} agenți — treci la ${PLAN_LABELS[upgrade]} pentru mai mulți.`;
}
