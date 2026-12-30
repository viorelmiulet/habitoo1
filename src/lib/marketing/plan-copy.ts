/**
 * Textele publice despre planuri, prețuri și numărul de agenți. Toate valorile vin din `src/lib/plans.ts`; paginile
 * de prezentare, întrebările frecvente, llms.txt, llms-full și datele structurate folosesc propozițiile de aici,
 * ca să nu rămână un preț sau o limită scrise de mână. Reducerea la plata anuală se spune numai despre planurile
 * care o au (`annualDiscount`), niciodată despre „toate planurile”. Limita de agenți numără și administratorul (AB3):
 * orice limită scrisă aici spune „inclusiv administratorul”.
 */
import {
  ADMIN_INCLUDED, PLAN_AGENT_LIMITS, PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, PLAN_VAT_NOTE, SINGLE_ACCOUNT_LABEL,
  planAgentLimitLabel, planAmountLabel, planAmountParts, planAnnualBilledLabel, planAnnualTotal, planFixedPrice, planHasSingleAccount, type PlanKey,
} from "@/lib/plans";

export { PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, PLAN_VAT_NOTE, type PlanKey };

const COUNT_WORDS = ["zero", "un", "două", "trei", "patru", "cinci", "șase"];

/** „A, B și C”. */
export function roList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} și ${items[items.length - 1]}`;
}

/** Planurile cu reducere la plata anuală (Basic, Pro, Unlimited) și cele numai cu plată anuală (Solo). */
export const DISCOUNT_PLAN_KEYS: PlanKey[] = PLAN_KEYS.filter((key) => PLAN_PRICES[key].annualDiscount);
export const ANNUAL_ONLY_PLAN_KEYS: PlanKey[] = PLAN_KEYS.filter((key) => PLAN_PRICES[key].monthly === null);

/** Reducerea la plata anuală, în procente, a unui plan; `null` când planul nu are reducere. */
export function annualDiscountPercent(key: PlanKey): number | null {
  const price = PLAN_PRICES[key];
  if (!price.annualDiscount || price.monthly === null) return null;
  return Math.round((1 - price.annualMonthly / price.monthly) * 100);
}
/** Reducerea comună a planurilor care o au (50). */
export const ANNUAL_DISCOUNT_PERCENT = annualDiscountPercent(DISCOUNT_PLAN_KEYS[0] ?? "basic") ?? 0;

export const PLAN_NAMES_LIST = roList(PLAN_KEYS.map((key) => PLAN_LABELS[key]));
export const DISCOUNT_PLAN_NAMES = roList(DISCOUNT_PLAN_KEYS.map((key) => PLAN_LABELS[key]));
export const ANNUAL_ONLY_PLAN_NAMES = roList(ANNUAL_ONLY_PLAN_KEYS.map((key) => PLAN_LABELS[key]));

/** Câte conturi are planul, pentru carduri: „un singur cont”, „până la 5 agenți, inclusiv administratorul”, „agenți fără limită”. */
export function publicPlanSeats(key: PlanKey): string {
  return planAgentLimitLabel(key);
}
/** „Administratorul agenției se numără ca orice alt cont.” */
export const ADMIN_COUNTS_SENTENCE = "Administratorul agenției se numără ca orice alt cont.";
export const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Aceeași limită într-o propoziție: „cu un singur cont”, „pentru până la 5 agenți, inclusiv administratorul”, „fără limită de agenți”. */
function seatsClause(key: PlanKey): string {
  if (planHasSingleAccount(key)) return `cu ${SINGLE_ACCOUNT_LABEL}`;
  const limit = PLAN_AGENT_LIMITS[key];
  return limit === null ? "fără limită de agenți" : `pentru până la ${limit} agenți, ${ADMIN_INCLUDED}`;
}

export type Cycle = "monthly" | "annual";
/**
 * Ce arată cardul unui plan la „Lunar” și la „Anual”. Un plan numai cu plată anuală (Solo) arată același preț în
 * ambele poziții (`planFixedPrice`): pe lună, facturat anual, fără reducere; reducerea apare numai la planurile care o au.
 */
export function planCardPrice(key: PlanKey, cycle: Cycle): { amount: number; unit: string; note: string; discount: number | null } {
  const price = PLAN_PRICES[key];
  const fixed = planFixedPrice(key);
  if (fixed) return { ...fixed, discount: null };
  if (cycle === "annual") {
    const discount = annualDiscountPercent(key);
    const billed = planAnnualBilledLabel(price.annualMonthly);
    return {
      amount: price.annualMonthly, unit: planAmountParts(price.annualMonthly, "lună").unit, discount,
      note: discount === null || price.monthly === null ? billed : `${billed}, cu ${discount}% reducere (în loc de ${planAmountLabel(price.monthly, "lună")})`,
    };
  }
  const amount = price.monthly ?? price.annualMonthly;
  return { amount, unit: planAmountParts(amount, "lună").unit, note: "Facturat lunar", discount: null };
}

/** Cifra mare a cardului: „30 €”, „1.200 €”. */
export function planCardAmount(amount: number): string {
  return planAmountParts(amount, "lună").value;
}

/** Rândul unui plan în llms.txt și llms-full. */
export function planLlmsLine(key: PlanKey): string {
  const price = PLAN_PRICES[key];
  const annual = `${planAmountLabel(planAnnualTotal(key), "an")} (${planAmountLabel(price.annualMonthly, "lună")} echivalent)`;
  if (price.monthly === null) return `${PLAN_LABELS[key]}: ${annualBilledPrice(key)}, ${publicPlanSeats(key)}.`;
  const discount = annualDiscountPercent(key);
  return `${PLAN_LABELS[key]}: ${planAmountLabel(price.monthly, "lună")}, ${publicPlanSeats(key)}; plata anuală: ${annual}${discount === null ? "" : `, reducere ${discount}%`}.`;
}

/** Prețul unui plan numai anual, cu aceleași cifre ca pe card: „5 € + TVA pe lună, facturat anual, 60 € + TVA pe an”. */
export function annualBilledPrice(key: PlanKey): string {
  return `${planAmountLabel(PLAN_PRICES[key].annualMonthly, "lună")}, facturat anual, ${planAmountLabel(planAnnualTotal(key), "an")}`;
}

/** „5 € + TVA pe lună, facturat anual, 60 € + TVA pe an” pentru un plan numai anual, „30 € + TVA pe lună” pentru celelalte. */
function headlinePrice(key: PlanKey): string {
  const price = PLAN_PRICES[key];
  return price.monthly === null ? annualBilledPrice(key) : planAmountLabel(price.monthly, "lună");
}

/** „Solo se plătește o dată pe an”. */
const ANNUAL_ONLY_CLAUSE = `${ANNUAL_ONLY_PLAN_NAMES} se plătește o dată pe an`;

/** „La plata anuală, prețul lunar scade cu 50% la Basic, Pro și Unlimited; Solo se plătește o dată pe an.” */
export const ANNUAL_DISCOUNT_SENTENCE =
  `La plata anuală, prețul lunar scade cu ${ANNUAL_DISCOUNT_PERCENT}% la ${DISCOUNT_PLAN_NAMES}; ${ANNUAL_ONLY_CLAUSE}.`;

/** Prima pagină, „Cât costă Habitoo CRM?”. */
export function plansOverviewAnswer(): string {
  const plans = PLAN_KEYS.map((key) => `${PLAN_LABELS[key]} la ${headlinePrice(key)}, ${seatsClause(key)}`).join("; ");
  return `Habitoo are ${COUNT_WORDS[PLAN_KEYS.length] ?? PLAN_KEYS.length} planuri: ${plans}. ${ANNUAL_DISCOUNT_SENTENCE} Toate planurile încep cu 90 de zile gratuite, fără card bancar.`;
}

/** Întrebări frecvente, „Cât costă Habitoo CRM?”. */
export function planCostAnswer(): string {
  const annualOnly = ANNUAL_ONLY_PLAN_KEYS.map((key) => `Planul ${PLAN_LABELS[key]} costă ${annualBilledPrice(key)}, și are ${publicPlanSeats(key)}.`);
  const monthly = PLAN_KEYS.filter((key) => PLAN_PRICES[key].monthly !== null);
  const prices = monthly.map((key, i) => `${i === 0 ? `Planul ${PLAN_LABELS[key]} costă` : i === monthly.length - 1 ? `iar ${PLAN_LABELS[key]}` : PLAN_LABELS[key]} ${planAmountLabel(PLAN_PRICES[key].monthly ?? 0, "lună")}`).join(", ");
  return [...annualOnly, `${prices}.`, `${agentLimitsSentence()}`, "Detaliile sunt pe pagina Prețuri."].join(" ");
}

/** „Basic include până la 5 agenți, inclusiv administratorul; Pro include până la 10 agenți, inclusiv administratorul; Unlimited nu are limită de agenți.” */
function agentLimitsSentence(): string {
  const counted = PLAN_KEYS.filter((key) => !planHasSingleAccount(key));
  return `${counted.map((key) => {
    const limit = PLAN_AGENT_LIMITS[key];
    return limit === null ? `${PLAN_LABELS[key]} nu are limită de agenți` : `${PLAN_LABELS[key]} include până la ${limit} agenți, ${ADMIN_INCLUDED}`;
  }).join("; ")}.`;
}

/** Totalurile anuale ale planurilor cu reducere: „180 € + TVA pe an pentru Basic, … și 1.200 € + TVA pe an pentru Unlimited”. */
const discountTotals = () => roList(DISCOUNT_PLAN_KEYS.map((key) => `${planAmountLabel(planAnnualTotal(key), "an")} pentru ${PLAN_LABELS[key]}`));

/** „Cum funcționează reducerea la plata anuală?” (pagina Prețuri). */
export function annualDiscountAnswer(): string {
  const solo = ANNUAL_ONLY_PLAN_KEYS.map((key) => `${PLAN_LABELS[key]} se plătește o dată pe an: ${annualBilledPrice(key)}.`).join(" ");
  return `La plata anuală, tariful lunar este cu ${ANNUAL_DISCOUNT_PERCENT}% mai mic la ${DISCOUNT_PLAN_NAMES}, dar factura se emite o singură dată, pentru 12 luni: ${discountTotals()}. ${solo}`;
}

/** „Am reducere dacă plătesc anual?” (întrebările frecvente comune). */
export function annualDiscountFaqAnswer(): string {
  const solo = ANNUAL_ONLY_PLAN_KEYS.map((key) => `${PLAN_LABELS[key]} se plătește o dată pe an: ${annualBilledPrice(key)}.`).join(" ");
  return `Da, la ${DISCOUNT_PLAN_NAMES}: la plata anuală tariful lunar este cu ${ANNUAL_DISCOUNT_PERCENT}% mai mic. Factura se emite o singură dată pentru 12 luni: ${discountTotals()}. ${solo}`;
}

/** „Ce înseamnă limita de agenți?” (pagina Prețuri). */
export function agentLimitAnswer(): string {
  const solo = PLAN_KEYS.filter(planHasSingleAccount).map((key) => `${PLAN_LABELS[key]} are ${SINGLE_ACCOUNT_LABEL}, al administratorului.`);
  return [`Limita este numărul total de conturi active ale agenției. ${ADMIN_COUNTS_SENTENCE}`, ...solo, agentLimitsSentence(), "Poți schimba planul oricând, iar locurile se recalculează imediat."].join(" ");
}

/** Îndrumarea după mărimea echipei, cu administratorul inclus: Solo pentru un singur cont, Basic pentru 2–5, Pro pentru 6–10, Unlimited peste 10. */
export function planChoiceAnswer(): string {
  let from = 1;
  const parts = PLAN_KEYS.map((key) => {
    const limit = PLAN_AGENT_LIMITS[key];
    const start = from;
    if (limit !== null) from = limit + 1;
    if (limit === null) return `${PLAN_LABELS[key]} pentru mai mult de ${start - 1} agenți`;
    return limit === 1 ? `${PLAN_LABELS[key]} pentru un singur agent` : `${PLAN_LABELS[key]} pentru ${start}–${limit} agenți`;
  });
  return `Planul depinde de numărul de agenți, cu administratorul inclus: ${roList(parts)}.`;
}

/** Răspunsul scurt de pe pagina Prețuri. */
export const PRICING_MAIN_ANSWER =
  `Habitoo CRM oferă planurile ${PLAN_NAMES_LIST} pentru agențiile imobiliare, cu abonamente lunare sau anuale. Alegi planul în funcție de numărul de agenți și de instrumentele de care ai nevoie. Plata anuală are o reducere de ${ANNUAL_DISCOUNT_PERCENT}% la ${DISCOUNT_PLAN_NAMES}, iar ${ANNUAL_ONLY_CLAUSE}. Activarea abonamentului se face pe factură, fără plată online.`;

/**
 * Textul de sub titlul mare al paginii Prețuri (SP5), exact ca în `docs/model-site.html`. Se afișează numai cât
 * este adevărat după `src/lib/plans.ts`: limitele numără și administratorul, iar planurile cu reducere sunt Basic,
 * Pro și Unlimited, la jumătate. Altfel propoziția a doua se scrie din valorile reale.
 */
export const PRICING_HERO_MODEL = "Alegi planul după numărul de conturi, cu administratorul inclus. La plata anuală, Basic, Pro și Unlimited costă jumătate.";
export const PRICING_HERO_MODEL_HOLDS =
  ADMIN_INCLUDED.includes("administratorul") && DISCOUNT_PLAN_NAMES === "Basic, Pro și Unlimited" && DISCOUNT_PLAN_KEYS.every((key) => annualDiscountPercent(key) === 50);
export const PRICING_HERO_TEXT = PRICING_HERO_MODEL_HOLDS
  ? PRICING_HERO_MODEL
  : `Alegi planul după numărul de conturi, cu administratorul inclus. La plata anuală, ${DISCOUNT_PLAN_NAMES} costă cu ${ANNUAL_DISCOUNT_PERCENT}% mai puțin.`;

/** Textul de lângă comutatorul Lunar/Anual de pe pagina Prețuri. */
export const PRICING_INTRO =
  `Alege plata lunară sau anuală. La plata anuală, tariful lunar scade cu ${ANNUAL_DISCOUNT_PERCENT}% la ${DISCOUNT_PLAN_NAMES}, iar factura se emite o singură dată pentru 12 luni. ${ANNUAL_ONLY_CLAUSE}. Toate planurile încep cu 90 de zile gratuite.`;
