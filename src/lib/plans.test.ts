// AB1 — planurile de abonament: prețuri, limite, termene, prețul păstrat și mesajele. Sursa unică: `plans.ts`.
import { describe, expect, it } from "vitest";
import {
  LEGACY_PLAN_PRICES, LEGACY_PRICE_NOTE, PLAN_AGENT_LIMITS, PLAN_KEYS, PLAN_LABELS, PLAN_PRICES, SOLO_ANNUAL_ONLY_MESSAGE,
  keepsLegacyPrice, nextPlan, normalizePlan, planAgentLimit, planAgentLimitLabel, planAllowsTerm, planAnnualTotal, planLabel, planPrice, planPriceLabel,
  planSeatLimitMessage, planSwitchRefusal, planFixedPrice, planOnlyTerm, planRequestTerm, planTermRefusal, planTerms, planHasSingleAccount, planSeatsUsed, planSeatsUsedLabel, teamSeatsLine, soloSwitchRefusal, SOLO_SINGLE_ACCOUNT_MESSAGE,
} from "./plans";
import { createAgencySchema } from "./superadmin-create-agency";
import { toMobileTeam } from "./mobile-admin";
import { AI_CREDIT_PLANS, DEFAULT_AI_PLAN_CREDITS } from "./ai/credits/credits";
import { subscriptionEmailContent } from "./subscription-request-email";

describe("planurile noi", () => {
  it("ordinea: Solo, Basic, Pro, Unlimited; planul următor urcă o treaptă", () => {
    expect(PLAN_KEYS).toEqual(["solo", "basic", "pro", "unlimited"]);
    expect(PLAN_KEYS.map((key) => nextPlan(key))).toEqual(["basic", "pro", "unlimited", null]);
    expect(PLAN_KEYS.map((key) => PLAN_LABELS[key])).toEqual(["Solo", "Basic", "Pro", "Unlimited"]);
  });
  it("conturi de agent: 1, 5, 10, fără limită; o valoare necunoscută se tratează ca Basic", () => {
    expect(PLAN_AGENT_LIMITS).toEqual({ solo: 1, basic: 5, pro: 10, unlimited: null });
    expect([planAgentLimit("ceva"), planAgentLimit(null), planAgentLimit("SOLO"), planAgentLimit("enterprise")]).toEqual([5, 5, 1, null]);
    expect(PLAN_KEYS.map((key) => planAgentLimitLabel(key))).toEqual(["un singur cont", "până la 5 agenți, inclusiv administratorul", "până la 10 agenți, inclusiv administratorul", "agenți fără limită"]);
    expect([normalizePlan("solo"), planLabel("solo")]).toEqual(["solo", "Solo"]);
  });
  it("prețurile, fără TVA: lunar și totalul anual", () => {
    expect(PLAN_KEYS.map((key) => [PLAN_PRICES[key].monthly, planAnnualTotal(key), PLAN_PRICES[key].annualMonthly])).toEqual([
      [null, 60, 5], [30, 180, 15], [50, 300, 25], [200, 1200, 100]]);
  });
  it("creditele AI pe lună: 50, 300, 1500, 6000", () => {
    expect(AI_CREDIT_PLANS).toEqual(PLAN_KEYS);
    expect(DEFAULT_AI_PLAN_CREDITS).toEqual({ solo: 50, basic: 300, pro: 1500, unlimited: 6000 });
  });
  it("termenele: Solo numai anual, exprimat prin lipsa prețului lunar, nu prin 0", () => {
    expect(PLAN_PRICES.solo.monthly).toBeNull();
    expect(PLAN_KEYS.map((key) => planTerms(key))).toEqual([["12m"], ["30d", "12m"], ["30d", "12m"], ["30d", "12m"]]);
    expect(planAllowsTerm("solo", "30d")).toBe(false);
    expect(planAllowsTerm("solo", "12m")).toBe(true);
    expect(planTermRefusal("solo", "30d")).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect(SOLO_ANNUAL_ONLY_MESSAGE).toBe("Planul Solo are numai plată anuală.");
    expect([planTermRefusal("solo", "12m"), planTermRefusal("solo", "trial_90d"), planTermRefusal("basic", "30d"), planTermRefusal("solo", null)]).toEqual([null, null, null, null]);
  });
  it("AB5: Solo are un singur preț și un singur termen; celelalte planuri le păstrează pe ale lor", () => {
    expect(planFixedPrice("solo")).toEqual({ amount: 5, unit: "+ TVA pe lună", note: "Facturat anual: 60 € + TVA pe an" });
    expect([planFixedPrice("basic"), planFixedPrice("pro"), planFixedPrice("unlimited")]).toEqual([null, null, null]);
    expect(PLAN_KEYS.map(planOnlyTerm)).toEqual(["12m", null, null, null]);
    // Cererea Solo pleacă anuală din ambele poziții ale comutatorului; la celelalte pleacă termenul ales.
    expect([planRequestTerm("solo", "30d"), planRequestTerm("solo", "12m")]).toEqual(["12m", "12m"]);
    expect([planRequestTerm("basic", "30d"), planRequestTerm("basic", "12m"), planRequestTerm("unlimited", "30d")]).toEqual(["30d", "12m", "30d"]);
    expect(planTermRefusal("solo", planRequestTerm("solo", "30d"))).toBeNull();
  });
  it("textul prețului pe termen", () => {
    expect(planPriceLabel("basic", "30d")).toBe("30 € + TVA pe lună");
    expect(planPriceLabel("basic", "12m")).toBe("15 € + TVA pe lună, facturat anual: 180 € + TVA pe an");
    expect(planPriceLabel("solo", "12m")).toBe("5 € + TVA pe lună, facturat anual: 60 € + TVA pe an");
    expect([planPriceLabel("solo", null), planPriceLabel("solo", "30d")]).toEqual(["5 € + TVA pe lună, facturat anual: 60 € + TVA pe an", "5 € + TVA pe lună, facturat anual: 60 € + TVA pe an"]);
    expect(planPriceLabel("unlimited", null)).toBe("200 € + TVA pe lună sau 1.200 € + TVA pe an");
    expect(planPriceLabel("unlimited", "12m")).toBe("100 € + TVA pe lună, facturat anual: 1.200 € + TVA pe an");
  });
  it("AB3: mesajul de la limită spune planul, limita, câte conturi sunt folosite și planul următor", () => {
    expect(planSeatLimitMessage("solo")).toBe("Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.");
    expect(planSeatLimitMessage("solo", 1)).toBe("Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.");
    expect(planSeatLimitMessage("basic", 5)).toBe("Planul Basic are 5 conturi, inclusiv administratorul, iar agenția folosește deja 5. Pentru mai multe conturi, alege planul Pro.");
    expect(planSeatLimitMessage("pro", 10)).toBe("Planul Pro are 10 conturi, inclusiv administratorul, iar agenția folosește deja 10. Pentru mai multe conturi, alege planul Unlimited.");
    expect(planSeatLimitMessage("basic")).toBe("Planul Basic are 5 conturi, inclusiv administratorul. Pentru mai multe conturi, alege planul Pro.");
    expect(planSwitchRefusal("basic", 6)).toBe("Planul Basic are 5 conturi, inclusiv administratorul, dar agenția are 6 conturi active, cu tot cu invitațiile în așteptare.");
    expect(planSwitchRefusal("solo", 3)).toBe(soloSwitchRefusal(3));
  });
});

describe("AB1b: Solo are un singur cont cu totul", () => {
  const admin = { is_active: true, roles: ["agency_admin"] };
  const agent = { is_active: true, roles: ["agent"] };
  const invited = { is_active: true, roles: ["agent"], invited: true };
  const off = { is_active: false, roles: ["agent"] };
  it("AB3: la orice plan se numără toate conturile active, cu administratorii; cele dezactivate nu", () => {
    expect(planHasSingleAccount("solo")).toBe(true);
    expect(["basic", "pro", "unlimited", "ceva"].map((key) => planHasSingleAccount(key))).toEqual([false, false, false, false]);
    expect(planSeatsUsed([admin])).toBe(1);
    expect(planSeatsUsed([admin, invited, off])).toBe(2);
    expect(planSeatsUsed([admin, admin, agent, invited, off])).toBe(4);
    expect(planSeatsUsed([off, { is_active: false, roles: ["agency_admin"] }])).toBe(0);
  });
  it("textele: „un singur cont”, niciodată „1 agent” sau „până la 1 agenți”", () => {
    expect(SOLO_SINGLE_ACCOUNT_MESSAGE).toBe("Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.");
    expect(planAgentLimitLabel("solo")).toBe("un singur cont");
    expect(teamSeatsLine("solo", 1, 1)).toBe("Un singur cont, folosit");
    expect(planSeatsUsedLabel("solo", 1, 1)).toBe("un singur cont, folosit");
    expect(soloSwitchRefusal(3)).toBe("Planul Solo are un singur cont, dar agenția are 3 conturi active, cu tot cu invitațiile în așteptare.");
    for (const text of [planAgentLimitLabel("solo"), teamSeatsLine("solo", 1, 1), planSeatsUsedLabel("solo", 1, 1), planSeatLimitMessage("solo")]) expect(text).not.toMatch(/1 agent|până la 1/);
  });
  it("AB3: celelalte planuri arată locurile folosite cu administratorul inclus", () => {
    expect([teamSeatsLine("basic", 2, 5), teamSeatsLine("pro", 10, 10), teamSeatsLine("unlimited", 12, null)]).toEqual([
      "2 din 5 conturi folosite, inclusiv administratorul", "10 din 10 conturi folosite, inclusiv administratorul", "12 conturi active, inclusiv administratorul · fără limită"]);
    expect([planSeatsUsedLabel("basic", 2, 5), planSeatsUsedLabel("unlimited", 12, null)]).toEqual(["2 din 5 conturi folosite, inclusiv administratorul", "12 conturi active, inclusiv administratorul · fără limită"]);
    const team = toMobileTeam({ organizationId: "o", organizationName: "Agenția Inventată", plan: "basic", planLabel: "Basic", seatLimit: 5, seatsUsed: 2, canInvite: true, upgradeHint: null, members: [] }, "u");
    expect(team).toMatchObject({ seatsLine: "2 din 5 conturi folosite, inclusiv administratorul", seatsBadge: { label: "3 locuri libere", tone: "success" } });
    for (const text of [teamSeatsLine("basic", 2, 5), planAgentLimitLabel("basic"), planSeatLimitMessage("basic", 5)]) expect(text).not.toMatch(/agenți activi|fără administrator|\+ administrator/);
  });
  it("telefonul primește la Solo același rând de locuri și limita atinsă", () => {
    const solo = toMobileTeam({ organizationId: "o", organizationName: "Agenția Inventată", plan: "solo", planLabel: "Solo", seatLimit: 1, seatsUsed: 1, canInvite: false,
      upgradeHint: planSeatLimitMessage("solo"), members: [] }, "u");
    expect(solo).toMatchObject({ planLine: "Plan Solo", seatsLine: "Un singur cont, folosit", seatsBadge: { label: "Limită atinsă", tone: "warning" }, seatShare: 1 });
  });
});

describe("prețul păstrat de agențiile existente", () => {
  it("prețurile vechi: Basic 10/60, Pro 40/240, Unlimited 100/600", () => {
    expect((["basic", "pro", "unlimited"] as const).map((key) => [LEGACY_PLAN_PRICES[key].monthly, LEGACY_PLAN_PRICES[key].annualMonthly * 12])).toEqual([[10, 60], [40, 240], [100, 600]]);
  });
  it("agenția cu marcaj vede prețul vechi la planul ei, lunar și anual, și prețurile noi la celelalte", () => {
    expect(planPrice("basic", "basic")).toMatchObject({ monthly: 10, annualMonthly: 5, legacy: true });
    expect(planPriceLabel("basic", "30d", "basic")).toBe("10 € + TVA pe lună");
    expect(planPriceLabel("basic", "12m", "basic")).toBe("5 € + TVA pe lună, facturat anual: 60 € + TVA pe an");
    expect(planAnnualTotal("unlimited", "unlimited")).toBe(600);
    expect(planPrice("pro", "basic")).toMatchObject({ monthly: 50, annualMonthly: 25, legacy: false });
    expect(planPrice("solo", "basic")).toMatchObject({ monthly: null, annualMonthly: 5, legacy: false });
    expect(planPrice("unlimited", "basic").legacy).toBe(false);
  });
  it("fără marcaj (agenție nouă sau plan schimbat între timp) se aplică prețurile noi", () => {
    for (const legacy of [null, undefined, ""]) expect(planPrice("basic", legacy)).toMatchObject({ monthly: 30, annualMonthly: 15, legacy: false });
    expect(keepsLegacyPrice("basic", "basic")).toBe(true);
    expect(keepsLegacyPrice("pro", "basic")).toBe(false);
    expect(keepsLegacyPrice("solo", "solo")).toBe(false);
    expect(keepsLegacyPrice("basic", "ceva")).toBe(false);
    expect(LEGACY_PRICE_NOTE).toBe("Prețul tău actual, păstrat cât rămâi pe acest plan");
  });
  it("emailul despre cererea de abonament arată prețul agenției", () => {
    const data = { requestId: "r", agency: "Agenția Inventată", term: "12m", requester: "Ana Inventată", note: "" };
    expect(subscriptionEmailContent({ ...data, plan: "basic", legacyPricePlan: "basic" }).text).toContain("Preț: 5 € + TVA pe lună, facturat anual: 60 € + TVA pe an (preț păstrat)");
    expect(subscriptionEmailContent({ ...data, plan: "basic", legacyPricePlan: null }).text).toContain("Preț: 15 € + TVA pe lună, facturat anual: 180 € + TVA pe an\n");
    expect(subscriptionEmailContent({ ...data, plan: "solo" }).subject).toBe("Cerere abonament: Agenția Inventată – Solo anual");
  });
});

describe("crearea unei agenții de către superadmin", () => {
  const input = { name: "Agenția Inventată", email: "admin@exemplu.test", password: "parola-inventata-1" };
  it("refuză Solo cu plată lunară, cu propoziția exactă; acceptă Solo anual și în perioada gratuită", () => {
    const refused = createAgencySchema.safeParse({ ...input, plan: "solo", term: "30d" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.message).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    for (const term of ["12m", "trial_90d", undefined]) expect(createAgencySchema.safeParse({ ...input, plan: "solo", term }).success).toBe(true);
    expect(createAgencySchema.safeParse({ ...input, plan: "basic", term: "30d" }).success).toBe(true);
  });
});
