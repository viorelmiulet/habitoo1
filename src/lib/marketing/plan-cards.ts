import type { PlanKey } from "./plan-copy";

/** Textul butonului din fiecare card de plan; duce la înscriere. */
export const PLAN_CARD_CTA = "Testează gratuit 90 de zile";

export type PlanCardData = { key: PlanKey; audience: string; highlights: string[]; featured: boolean };

/** Singura sursă a cardurilor de plan de pe Prețuri și de pe prima pagină; prețurile și locurile vin din `plan-copy`. */
export const PLAN_CARDS: PlanCardData[] = [
  {
    key: "solo" as PlanKey,
    audience: "Pentru agentul imobiliar care lucrează singur și vrea ordine în portofoliu și în clienți.",
    highlights: ["Publicare pe portalurile imobiliare", "Colaborare între agenții", "Suport prin tichete în aplicație"],
    featured: false,
  },
  {
    key: "basic" as PlanKey,
    audience: "Pentru agenții mici care vor ordine în portofoliu și în clienți.",
    highlights: ["Publicare pe portalurile imobiliare", "Colaborare între agenții", "Suport prin tichete în aplicație"],
    featured: false,
  },
  {
    key: "pro" as PlanKey,
    audience: "Pentru echipe care lucrează zilnic în CRM și au nevoie de pipeline, obiective și rapoarte.",
    highlights: ["Toate portalurile activate pentru agenție", "Colaborare și comisioane partajate", "Suport prioritar"],
    featured: true,
  },
  {
    key: "unlimited" as PlanKey,
    audience: "Pentru agenții cu mai multe birouri și echipe care cresc fără plafon de locuri.",
    highlights: ["Portaluri și feeduri fără restricții", "Colaborare la nivel de rețea", "Suport dedicat la implementare"],
    featured: false,
  },
];
/** Bifa comună tuturor planurilor. */
export const PLAN_CARD_AI = "Habi – asistentul AI inclus";
