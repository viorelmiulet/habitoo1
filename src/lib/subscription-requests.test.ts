import { describe, it, expect } from "vitest";
import { canChooseSubscription, subscriptionChoiceSchema, subscriptionPlanFits, defaultSubscriptionDates, subscriptionResolutionSchema } from "./subscription-requests";
import { PLAN_PRICES, SOLO_ANNUAL_ONLY_MESSAGE, planAnnualTotal } from "./plans";
describe("cereri abonament", () => {
  it("permite alegerea doar administratorului agenției", () => {
    expect(canChooseSubscription({ isAdmin: true, isSuperadmin: false })).toBe(true);
    expect(canChooseSubscription({ isAdmin: false, isSuperadmin: false })).toBe(false);
    expect(canChooseSubscription({ isAdmin: true, isSuperadmin: true })).toBe(false);
    expect(canChooseSubscription({ isAdmin: true, isSuperadmin: false, impersonation: {} })).toBe(false);
  });
  it("AB3: numără conturile active, cu administratorul: Solo peste 1, Basic peste 5 și Pro peste 10 sunt blocate", () => {
    expect(subscriptionPlanFits("solo", 1)).toBe(true);
    expect(subscriptionPlanFits("solo", 2)).toBe(false);
    // Planul pe care agenția îl are deja poate fi reînnoit și peste limită; un plan mai mic rămâne blocat.
    expect(subscriptionPlanFits("basic", 6, "basic")).toBe(true);
    expect(subscriptionPlanFits("basic", 6, "pro")).toBe(false);
    expect(subscriptionPlanFits("basic", 5)).toBe(true);
    expect(subscriptionPlanFits("basic", 6)).toBe(false);
    expect(subscriptionPlanFits("pro", 10)).toBe(true);
    expect(subscriptionPlanFits("pro", 11)).toBe(false);
    expect(subscriptionPlanFits("unlimited", 1001)).toBe(true);
  });
  it("calculează 30 zile calendaristice", () => expect(defaultSubscriptionDates("30d", "2026-10-18")).toEqual({ start: "2026-10-18", expires: "2026-11-17" }));
  it("calculează 12 luni inclusiv anul bisect", () => {
    expect(defaultSubscriptionDates("12m", "2026-10-18").expires).toBe("2027-10-18");
    expect(defaultSubscriptionDates("12m", "2024-02-29").expires).toBe("2025-02-28");
  });
  it("reducerea anuală este 50% la Basic, Pro și Unlimited; Solo are numai preț anual, neprezentat ca redus", () => {
    for (const plan of ["basic", "pro", "unlimited"] as const) {
      expect(PLAN_PRICES[plan].annualMonthly * 2).toBe(PLAN_PRICES[plan].monthly);
      expect(PLAN_PRICES[plan].annualDiscount).toBe(true);
    }
    expect(PLAN_PRICES.solo).toEqual({ monthly: null, annualMonthly: 5, annualDiscount: false });
    expect([planAnnualTotal("solo"), planAnnualTotal("basic"), planAnnualTotal("pro"), planAnnualTotal("unlimited")]).toEqual([60, 180, 300, 1200]);
  });
  it("cererea Solo lunar este refuzată de server înainte de baza de date; Solo anual și celelalte planuri trec", () => {
    const refused = subscriptionChoiceSchema.safeParse({ plan: "solo", term: "30d" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.message).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect(subscriptionChoiceSchema.safeParse({ plan: "solo", term: "12m" }).success).toBe(true);
    for (const plan of ["basic", "pro", "unlimited"]) for (const term of ["30d", "12m"]) expect(subscriptionChoiceSchema.safeParse({ plan, term }).success).toBe(true);
    expect(subscriptionChoiceSchema.safeParse({ plan: "enterprise", term: "12m" }).success).toBe(false);
  });
  it("respingerea cere motiv", () => expect(subscriptionResolutionSchema.safeParse({ requestId: "11111111-1111-4111-8111-111111111111", status: "rejected", reason: " " }).success).toBe(false));
  it("activarea cere expirare ulterioară începutului", () => expect(subscriptionResolutionSchema.safeParse({ requestId: "11111111-1111-4111-8111-111111111111", status: "approved", starts: "2026-10-18T00:00:00Z", expires: "2026-10-17T00:00:00Z" }).success).toBe(false));
});