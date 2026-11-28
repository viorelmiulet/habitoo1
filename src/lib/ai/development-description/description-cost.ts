import { DEFAULT_AI_CREDIT_COSTS } from "@/lib/ai/credits/credits";

/** Costul afișat în dialog corespunde acțiunii rezervate pe server. */
export function developmentDescriptionCreditCost(research: boolean): number {
  return research
    ? DEFAULT_AI_CREDIT_COSTS.development_description_research
    : DEFAULT_AI_CREDIT_COSTS.listing_autofill;
}
