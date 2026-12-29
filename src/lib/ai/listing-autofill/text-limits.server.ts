/** Limitele de titlu și descriere ale portalurilor bifate, citite din cerințele lor reale. */
import { portalRequirementSpec } from "@/lib/portals/requirements";
import { AUTOFILL_TEXT_LIMITS, type AutofillTextLimits } from "./texts";

export function autofillTextLimits(portalIds: readonly string[]): AutofillTextLimits {
  const limits = { ...AUTOFILL_TEXT_LIMITS };
  for (const id of portalIds.slice(0, 80)) {
    for (const rule of portalRequirementSpec(id)?.required ?? []) {
      if (rule.key !== "title" && rule.key !== "description") continue;
      const between = /între (\d+) și (\d+) caractere/.exec(rule.requirement);
      const min = Number(between?.[1] ?? /minimum (\d+) caractere/.exec(rule.requirement)?.[1] ?? 0);
      const max = between ? Number(between[2]) : 0;
      if (rule.key === "title") {
        if (min) limits.titleMin = Math.max(limits.titleMin, min);
        if (max) limits.titleMax = Math.min(limits.titleMax, max);
      } else if (min) limits.descriptionMin = Math.max(limits.descriptionMin, min);
    }
  }
  if (limits.titleMin > limits.titleMax) limits.titleMin = Math.min(AUTOFILL_TEXT_LIMITS.titleMin, limits.titleMax);
  return limits;
}
