/**
 * Politica centrală de acțiuni AI (Stage 12).
 *
 * Sursa unică de adevăr pentru „ce poate executa AI-ul”. Modelul poate CERE
 * orice; execuția se face numai dacă tool-ul apare aici într-o categorie
 * activată. Categoriile:
 *
 *   READ             — citiri pure, fără aprobare.
 *   DRAFT            — generează text (ciornă), nu suprascrie date publicate.
 *   REVERSIBLE_WRITE — scriere reversibilă, DOAR cu aprobare umană explicită.
 *   PORTAL_ACTION    — HP1: publicare, retragere, programare și anularea unei
 *                      programări pe portaluri, DOAR ca propunere aprobată
 *                      explicit și executată cu funcțiile publicării manuale.
 *   HIGH_RISK        — dezactivat permanent (ștergeri, modificări de preț,
 *                      semnare contracte, promovări și acțiuni plătite,
 *                      trimitere email/WhatsApp/SMS, apeluri). Numele vechi de
 *                      publicare directă rămân aici: nu există cale fără card.
 */
export const AI_ACTION_CATEGORIES = ["READ", "DRAFT", "REVERSIBLE_WRITE", "PORTAL_ACTION", "HIGH_RISK"] as const;

export type AiActionCategory = (typeof AI_ACTION_CATEGORIES)[number];

/** Acțiunile reversibile activate explicit în Stage 12. */
export const ENABLED_REVERSIBLE_ACTIONS = [
  "create_task",
  "create_note",
  "update_lead_status",
  "create_client_property_match",
  "assign_lead",
  "create_property_match",
  "create_prospect",
  "approve_prospect",
  "reject_prospect",
  "import_prospect_to_crm",
  "link_prospect_to_existing_contact",
  /* Marketing Agent (Stage 16): ciorne versionate și aplicarea textului. */
  "save_marketing_draft",
  "apply_marketing_draft",
] as const;

/** HP1: acțiunile de portal pe care Habi le poate propune. Aceeași listă ca `PORTAL_ACTION_TOOLS`. */
export const ENABLED_PORTAL_ACTIONS = ["portal_publish", "portal_withdraw", "portal_schedule", "portal_schedule_cancel"] as const;

/** Acțiunile de tip ciornă: produc text, nu modifică date publicate. */
export const ENABLED_DRAFT_ACTIONS = [
  "generate_property_description",
  "generate_offer_draft",
  /* HA2: textul unui mesaj pentru client, salvat ca notă. Nu se trimite nimănui. */
  "draft_client_message",
] as const;

/**
 * Acțiuni interzise — SURSA UNICĂ de adevăr. Lista reunește fostele
 * `HIGH_RISK_ACTIONS` și `AI_FORBIDDEN_TOOL_NAMES` din registry, inclusiv
 * denumirile divergente (`publish_portal`/`publish_to_portal`,
 * `create_contract`/`sign_contract`). Nu există în registry, deci modelul nu le
 * poate cere nici pe nume; lista rămâne bariera explicită și testabilă,
 * aplicată la execuție în `executeAiTool`.
 */
export const HIGH_RISK_ACTIONS = [
  "delete_property",
  "delete_contact",
  "delete_lead",
  "bulk_delete",
  "update_property_price",
  "change_price",
  "update_acp_valuation",
  "sign_contract",
  "create_contract",
  "publish_to_portal",
  "publish_portal",
  "withdraw_from_portal",
  "promote_listing",
  "buy_promotion",
  "activate_portal",
  "send_email",
  "send_whatsapp",
  "send_sms",
  "call_owner",
] as const;

/** Alias istoric: aceeași listă, un singur loc de întreținere. */
export const AI_FORBIDDEN_TOOL_NAMES = HIGH_RISK_ACTIONS;

const REVERSIBLE = new Set<string>(ENABLED_REVERSIBLE_ACTIONS);
const DRAFT = new Set<string>(ENABLED_DRAFT_ACTIONS);
const HIGH_RISK = new Set<string>(HIGH_RISK_ACTIONS);
const PORTAL = new Set<string>(ENABLED_PORTAL_ACTIONS);

/** `true` dacă numele apare pe lista interzisă, oricare ar fi contextul. */
export function isForbiddenAiTool(name: string): boolean {
  return HIGH_RISK.has(name);
}


/** Categoria unui tool: `null` dacă nu este cunoscut ca acțiune. */
export function actionCategory(tool: string, kind: "read" | "action" = "action"): AiActionCategory | null {
  if (HIGH_RISK.has(tool)) return "HIGH_RISK";
  if (DRAFT.has(tool)) return "DRAFT";
  if (REVERSIBLE.has(tool)) return "REVERSIBLE_WRITE";
  if (PORTAL.has(tool)) return "PORTAL_ACTION";
  if (kind === "read") return "READ";
  return null;
}

export type AiActionPolicyDecision =
  | { allowed: true; category: Exclude<AiActionCategory, "HIGH_RISK">; requiresApproval: boolean }
  | { allowed: false; category: AiActionCategory | null; message: string };

/**
 * Verificarea de politică, apelată înainte de orice execuție de acțiune.
 * O acțiune necunoscută sau cu risc înalt nu se execută niciodată.
 */
export function checkActionPolicy(
  tool: string,
  kind: "read" | "action" = "action",
): AiActionPolicyDecision {
  const category = actionCategory(tool, kind);
  if (category === "HIGH_RISK") {
    return {
      allowed: false,
      category,
      message: "Această operațiune nu este disponibilă pentru Habi – asistentul AI.",
    };
  }
  if (category === null) {
    return { allowed: false, category: null, message: "Acțiunea cerută nu există." };
  }
  return {
    allowed: true,
    category,
    // Ciornele și scrierile reversibile se persistă numai după aprobare.
    requiresApproval: category !== "READ",
  };
}

/** `true` doar pentru acțiunile pe care Habitoo le poate executa acum. */
export function isExecutableAction(tool: string): boolean {
  const decision = checkActionPolicy(tool);
  return decision.allowed && decision.category !== "READ";
}
