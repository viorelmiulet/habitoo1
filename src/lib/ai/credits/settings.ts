/** Setările creditelor AI (credite pe plan, cost pe acțiune): forma și regula de intrare, fără importuri de server. */
import { z } from "zod";
import { AI_CREDIT_ACTIONS, AI_CREDIT_PLANS, type AiCreditAction, type AiCreditPlan } from "./credits";

export type AiCreditSettings = {
  plans: Record<AiCreditPlan, number>;
  costs: Record<AiCreditAction, number>;
};

export const AI_CREDIT_MAX = 1_000_000;
export const aiCredit = z.number().int().min(0).max(AI_CREDIT_MAX);
export const aiCreditSettingsSchema = z.object({
  plans: z.object(Object.fromEntries(AI_CREDIT_PLANS.map((p) => [p, aiCredit])) as Record<AiCreditPlan, typeof aiCredit>),
  costs: z.object(Object.fromEntries(AI_CREDIT_ACTIONS.map((a) => [a, aiCredit])) as Record<AiCreditAction, typeof aiCredit>),
});

export type AiCreditUsageRow = {
  organizationId: string;
  organizationName: string;
  plan: string;
  bonus: number;
  used: number;
  limit: number;
};

