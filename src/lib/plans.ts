/**
 * Planurile de abonament ale agențiilor: limita de conturi și prețurile reale. Sursa unică a aplicației.
 * Limita numără la toate planurile conturile active ale agenției, cu administratorii incluși (AB3); un agent invitat
 * care nu a intrat încă are deja cont activ. Regula este aceeași în baza de date (`public.org_active_accounts`).
 * Limitele trebuie să rămână sincronizate cu funcția DB `public.plan_agent_limit`, iar mesajele de la limită cu
 * `public.plan_seat_limit_message`, `public.plan_seat_refusal` și `public.plan_switch_refusal`. Planul `unlimited`
 * nu are limită de conturi (`null`), nu un număr foarte mare.
 * Un plan fără plată lunară are `monthly: null`, nu 0.
 */
import { thousands } from "@/lib/ro-numbers";

export const PLAN_KEYS = ["solo", "basic", "pro", "unlimited"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const PLAN_LABELS: Record<PlanKey, string> = {
  solo: "Solo",
  basic: "Basic",
  pro: "Pro",
  unlimited: "Unlimited",
};

/** Conturile active pe care le poate avea agenția, cu administratorul inclus; `null` = fără limită. */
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

/** Termenul unic al unui plan fără plată lunară (Solo: anual); `null` când planul are ambele termene. */
export function planOnlyTerm(plan?: string | null): PaidTerm | null {
  const terms = planTerms(plan);
  return terms.length === 1 ? (terms[0] ?? null) : null;
}

/** Termenul cu care pleacă cererea: cel unic al planului, altfel cel ales la „Lunar”/„Anual”. */
export function planRequestTerm(plan: string | null | undefined, chosen: PaidTerm): PaidTerm {
  return planOnlyTerm(plan) ?? chosen;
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

/** Limita de conturi a planului, cu administratorul inclus; `null` înseamnă fără limită. */
export function planAgentLimit(plan?: string | null): number | null {
  return PLAN_AGENT_LIMITS[normalizePlan(plan)];
}

export function planLabel(plan?: string | null): string {
  return PLAN_LABELS[normalizePlan(plan)];
}

/** Mențiunea care însoțește orice limită: administratorul ocupă și el un loc. */
export const ADMIN_INCLUDED = "inclusiv administratorul";

/** Planul cu un singur cont (Solo): locul este al administratorului. */
export function planHasSingleAccount(plan?: string | null): boolean {
  return planAgentLimit(plan) === 1;
}

/** Locurile folosite: toate conturile active ale agenției, cu orice rol. Conturile dezactivate nu se numără. */
export function planSeatsUsed(members: readonly { is_active: boolean }[]): number {
  return members.filter((m) => m.is_active).length;
}

/** Limita, în cuvinte: „un singur cont”, „până la 5 agenți, inclusiv administratorul”, „agenți fără limită”. */
export function planAgentLimitLabel(plan?: string | null): string {
  if (planHasSingleAccount(plan)) return SINGLE_ACCOUNT_LABEL;
  const limit = planAgentLimit(plan);
  return limit === null ? "agenți fără limită" : `până la ${limit} agenți, ${ADMIN_INCLUDED}`;
}

/** Locurile folosite, în cuvinte: „un singur cont, folosit” la Solo, „2 din 5 conturi folosite, inclusiv administratorul”. */
export function planSeatsUsedLabel(plan: string | null | undefined, used: number, limit: number | null): string {
  if (planHasSingleAccount(plan)) return used === 1 ? `${SINGLE_ACCOUNT_LABEL}, folosit` : `${used} conturi active din 1`;
  return limit === null ? `${used} conturi active, ${ADMIN_INCLUDED} · fără limită` : `${used} din ${limit} conturi folosite, ${ADMIN_INCLUDED}`;
}

/** Rândul cu locurile din ecranul de echipă (site și telefon). */
export function teamSeatsLine(plan: string | null | undefined, used: number, limit: number | null): string {
  const line = planSeatsUsedLabel(plan, used, limit);
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** Refuzul trecerii pe Solo când agenția are mai multe conturi active (același text ca în baza de date). */
export function soloSwitchRefusal(accounts: number): string {
  return `Planul Solo are un singur cont, dar agenția are ${accounts} conturi active, cu tot cu invitațiile în așteptare.`;
}

/** Refuzul trecerii pe un plan în care nu încap conturile active ale agenției (același text ca `public.plan_switch_refusal`). */
export function planSwitchRefusal(plan: string | null | undefined, accounts: number): string {
  if (planHasSingleAccount(plan)) return soloSwitchRefusal(accounts);
  return `Planul ${planLabel(plan)} are ${planAgentLimit(plan)} conturi, ${ADMIN_INCLUDED}, dar agenția are ${accounts} conturi active, cu tot cu invitațiile în așteptare.`;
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

/**
 * Prețul unui plan numai cu plată anuală, scris într-un singur fel oriunde apare cardul lui, la „Lunar” și la
 * „Anual”: „5 €”, „+ TVA pe lună” și „Facturat anual: 60 € + TVA pe an”. `null` la planurile care au și plată lunară.
 */
export function planFixedPrice(plan?: string | null): { amount: number; unit: string; note: string } | null {
  if (planOnlyTerm(plan) !== "12m") return null;
  const price = PLAN_PRICES[normalizePlan(plan)];
  return { amount: price.annualMonthly, unit: planAmountParts(price.annualMonthly, "lună").unit, note: planAnnualBilledLabel(price.annualMonthly) };
}

export type PlanPeriod = "lună" | "an";

/**
 * Cele două bucăți ale unei sume, pentru cardurile care scriu cifra mare și restul mic: „30 €” și „+ TVA pe lună”.
 * Orice sumă a unui plan, în platformă, pe site, la înscriere și în emailuri, trece pe aici (TX4).
 */
export function planAmountParts(amount: number, period: PlanPeriod): { value: string; unit: string } {
  return { value: `${thousands(amount)} €`, unit: `${PLAN_VAT_NOTE} pe ${period}` };
}

/**
 * O sumă a unui plan, scrisă la fel peste tot: „30 € + TVA pe lună”, „1.200 € + TVA pe an”.
 * Sumele din `PLAN_PRICES` și `LEGACY_PLAN_PRICES` nu includ TVA, de aceea mențiunea stă la fiecare sumă.
 */
export function planAmountLabel(amount: number, period: PlanPeriod): string {
  const parts = planAmountParts(amount, period);
  return `${parts.value} ${parts.unit}`;
}

/** „Facturat anual: 180 € + TVA pe an”. */
export function planAnnualBilledLabel(annualMonthly: number): string {
  return `Facturat anual: ${planAmountLabel(annualMonthly * 12, "an")}`;
}

/** Tariful aplicat în funcție de termenul abonamentului (30 zile = lunar, 12 luni = anual). */
export function planPriceLabel(plan?: string | null, term?: string | null, legacyPricePlan?: string | null): string {
  const price = planPrice(plan, legacyPricePlan);
  const annual = `${planAmountLabel(price.annualMonthly, "lună")}, facturat anual: ${planAmountLabel(price.annualMonthly * 12, "an")}`;
  // Un plan fără plată lunară are același rând la orice termen.
  if (term === "12m" || price.monthly === null) return annual;
  if (term === "30d") return planAmountLabel(price.monthly, "lună");
  return `${planAmountLabel(price.monthly, "lună")} sau ${planAmountLabel(price.annualMonthly * 12, "an")}`;
}

/** Următorul plan superior, pentru mesajul de upgrade (fără flux de plată): Solo → Basic → Pro → Unlimited. */
export function nextPlan(plan?: string | null): PlanKey | null {
  const index = PLAN_KEYS.indexOf(normalizePlan(plan));
  return PLAN_KEYS[index + 1] ?? null;
}

/**
 * Mesajul de la limita de conturi: planul, limita, câte conturi sunt folosite (când se știu) și planul următor.
 * Aceleași texte ca `public.plan_seat_refusal` (cu `used`) și `public.plan_seat_limit_message` (fără).
 */
export function planSeatLimitMessage(plan?: string | null, used?: number | null): string {
  const key = normalizePlan(plan);
  if (planHasSingleAccount(key)) return SOLO_SINGLE_ACCOUNT_MESSAGE;
  const limit = PLAN_AGENT_LIMITS[key];
  const upgrade = nextPlan(key);
  if (limit === null || !upgrade) return "Ai atins limita de conturi a planului.";
  const usage = used == null ? "" : `, iar agenția folosește deja ${used}`;
  return `Planul ${PLAN_LABELS[key]} are ${limit} conturi, ${ADMIN_INCLUDED}${usage}. Pentru mai multe conturi, alege planul ${PLAN_LABELS[upgrade]}.`;
}
