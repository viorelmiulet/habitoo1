/**
 * Funcțiile AI activabile individual per agenție.
 *
 * Toate sunt pornite implicit: lipsa unui rând în `organization_ai_features`
 * înseamnă „activat”. Un rând cu `enabled = false` (setat doar de superadmin)
 * oprește funcția pentru agenție. Consumul este limitat de creditele AI lunare.
 */
export const AI_FEATURE_KEYS = [
  "ai_manager",
  "ai_crm",
  "ai_marketing",
  "ai_assistant",
  "ai_media",
  "ai_video_voice",
  "ai_floor_planner",
  "acp_ai",
  "ai_listing_autofill",
  "ai_description",
  "ai_lead_assist",
  "ai_active_matching",
  "ai_owner_report",
  "ai_daily_brief",
] as const;

export type AiFeatureKey = (typeof AI_FEATURE_KEYS)[number];

export type AiFeatureMap = Record<AiFeatureKey, boolean>;

export const AI_FEATURES: { key: AiFeatureKey; label: string; description: string }[] = [
  {
    key: "ai_assistant",
    label: "Habi – asistentul AI",
    description:
      "Habi, asistentul din bula din colț: întrebări despre datele agenției, acțiuni cu aprobare și texte de marketing.",
  },
  {
    key: "ai_crm",
    label: "Instrumente AI pentru clienți",
    description:
      "Rezumatul clientului, dublurile posibile, verificarea contractelor și datele de prospectare.",
  },
  {
    key: "ai_marketing",
    label: "Texte AI de marketing",
    description:
      "„Corectează cu AI”, variantele de text, fila Marketing a proprietății și subtitrările video.",
  },
  {
    key: "ai_media",
    label: "Studio AI",
    description: "Îmbunătățirea fotografiilor, video din poză și imagini de marketing.",
  },
  {
    key: "ai_video_voice",
    label: "Voce AI în video",
    description: "Narațiune în română pentru videoclipurile proprietăților.",
  },
  {
    key: "ai_floor_planner",
    label: "Floor Planner",
    description: "Plan 3D al apartamentului, generat din schița cadastrală.",
  },
  {
    key: "acp_ai",
    label: "Analiză AI în ACP",
    description: "Comentariul AI de pe o analiză comparativă de preț.",
  },
  {
    key: "ai_listing_autofill",
    label: "Anunț din poze și voce",
    description: "Completează formularul proprietății din poze și voce, ca propuneri de verificat.",
  },
  {
    key: "ai_description",
    label: "Descriere din câmpuri și poze",
    description: "Propune titlul și descrierea din faptele și fotografiile alese, cu aprobare în formular.",
  },
  {
    key: "ai_lead_assist",
    label: "Asistent lead-uri",
    description: "Citește mesajele primite din portaluri, extrage cererea clientului și pregătește o ciornă de răspuns.",
  },
  {
    key: "ai_active_matching",
    label: "Potriviri active",
    description: "Anunță agentul când o proprietate nouă sau mai ieftină se potrivește cu o cerere și pregătește mesajul către client.",
  },
  {
    key: "ai_owner_report",
    label: "Raport proprietar",
    description: "Pregătește în fiecare luni raportul săptămânal pentru proprietar, din datele reale ale proprietății.",
  },
  {
    key: "ai_daily_brief",
    label: "Rezumat zilnic",
    description: "O frază AI de rezumat în cardul „Azi” de pe Acasă (1 credit pe zi).",
  },
];

/** Comutatorul unic al asistentului din bulă. */
export const ASSISTANT_FEATURE_KEY = "ai_assistant" satisfies AiFeatureKey;

/**
 * Cele patru comutatoare ale paginilor vechi (Habitoo Manager, AI CRM, AI
 * Marketing, Habitoo AI). `ai_manager` nu mai are comutator propriu: tot ce
 * făcea ține acum de asistent.
 */
export const LEGACY_ASSISTANT_FEATURE_KEYS = [
  "ai_manager",
  "ai_crm",
  "ai_marketing",
  "ai_assistant",
] as const satisfies readonly AiFeatureKey[];

export const AI_FEATURE_LABELS: Record<AiFeatureKey, string> = {
  ai_manager: "Habi – asistentul AI",
  ...Object.fromEntries(AI_FEATURES.map((feature) => [feature.key, feature.label])),
} as Record<AiFeatureKey, string>;

/** Harta implicită pentru o agenție activă: totul pornit. */
export function defaultAiFeatureMap(): AiFeatureMap {
  return Object.fromEntries(AI_FEATURE_KEYS.map((key) => [key, true])) as AiFeatureMap;
}

/** Harta „totul oprit”, folosită ca fallback sigur (AI oprit, eroare, agenție inactivă). */
export function emptyAiFeatureMap(): AiFeatureMap {
  return Object.fromEntries(AI_FEATURE_KEYS.map((key) => [key, false])) as AiFeatureMap;
}

export function isAiFeatureKey(value: unknown): value is AiFeatureKey {
  return typeof value === "string" && (AI_FEATURE_KEYS as readonly string[]).includes(value);
}

/** Mesaj unic pentru orice funcție AI neactivată pentru agenție. */
export function aiFeatureDisabledMessage(key: AiFeatureKey): string {
  return `${AI_FEATURE_LABELS[key]} nu este activată pentru agenția ta. Contactează administratorul platformei.`;
}
