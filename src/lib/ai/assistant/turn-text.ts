/**
 * Textele pe care Habi le arată în conversație pentru planuri, texte de
 * marketing și decizii. Modul pur, comun site-ului și aplicației de telefon.
 */
import type { CrmRunView } from "@/lib/ai/agents/crm/runtime.server";
import type { ManagerRunView } from "@/lib/ai/agents/manager/runtime.server";

export const CHAT_ERROR = "Habi nu a putut răspunde. Încearcă din nou.";
export const NOT_SAVED = "Propunere. Nu a fost salvată pe proprietate.";

const STEP_LABELS: Record<string, string> = {
  pending: "în așteptare",
  running: "în lucru",
  completed: "finalizat",
  failed: "eșuat",
  blocked: "blocat",
  awaiting_approval: "așteaptă aprobare",
  skipped: "sărit",
};

export function managerText(run: Pick<ManagerRunView, "intentLabel" | "summary" | "message" | "steps" | "notes" | "sources">): string {
  return [
    run.intentLabel,
    run.summary ?? run.message ?? "",
    ...run.steps.map((step) => `• ${step.title} — ${STEP_LABELS[step.status] ?? step.status}`),
    ...run.notes,
    run.sources.length > 0 ? `Surse folosite: ${run.sources.join(" · ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function marketingText(content: {
  title: string | null;
  body: string;
  cta: string | null;
  hashtags: string[];
}): string {
  return [content.title, content.body, content.cta, content.hashtags.join(" ")]
    .filter(Boolean)
    .join("\n\n");
}

/** Ce spune Habi după decizia asupra unei acțiuni a agentului CRM. */
export function crmDecisionText(run: Pick<CrmRunView, "approved" | "execution">): string {
  const rejected = run.approved === false;
  const execution = run.execution;
  const prefix = rejected
    ? "Acțiune respinsă"
    : execution?.ok === true
      ? "Acțiune aprobată"
      : execution?.code === "denied" || execution?.code === "invalid_input"
        ? "Acțiune blocată"
        : execution
          ? "Acțiune eșuată"
          : "Acțiune procesată";
  const detail =
    execution?.message ??
    (rejected ? "nicio dată nu a fost modificată." : "acțiunea a fost procesată.");
  return `${prefix}: ${detail}`;
}

/** Ce spune Habi după decizia asupra unei acțiuni dintr-un plan. */
export function managerDecisionText(run: Pick<ManagerRunView, "approved" | "execution">): string {
  const execution = run.execution;
  return run.approved === false
    ? "Acțiune respinsă: nicio dată nu a fost modificată."
    : execution
      ? `${execution.ok ? "Acțiune aprobată" : "Acțiune eșuată"}: ${execution.message}`
      : "Acțiune procesată.";
}
