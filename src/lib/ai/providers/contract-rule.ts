/**
 * MU1 — singurul loc care spune ce rămâne mereu pe Gemini: contractele și actele de identitate.
 *
 * Orice funcție care citește, scrie, traduce sau verifică un contract, un act de identitate sau date din ele
 * folosește `resolveContractAiProvider` (registry), nu `resolveAiProvider`; un test caută orice abatere.
 * În asistent, o cerere care duce spre model apelul sau rezultatul unui instrument de contract este oprită înainte
 * să plece la Muse și reluată pe Gemini (`contractDataReason`). Fără acces la rețea; sigur de importat oriunde.
 */
import type { AiGenerateRequest } from "./types";

/** Capabilitățile de contract și act, așa cum apar în `ai_usage_events.capability`. */
export const CONTRACT_AI_CAPABILITIES = ["contract_translation", "id_document_vision"] as const;

/** Un instrument care atinge contracte sau acte, după nume: orice instrument nou cu un asemenea nume intră singur sub regulă. */
export const isContractTool = (name: string): boolean => /contract|identity|id_document|id_card|act_identitate|buletin/i.test(name);

/** Fișierele în care apelul direct la `resolveAiProvider` este interzis (testul de scanare). */
export const isContractAiPath = (path: string): boolean => /(^|\/)contracts?\/|contract|identity|id-document/i.test(path);

/** De ce nu poate pleca cererea la alt furnizor decât Gemini; null = nu poartă date de contract. */
export function contractDataReason(request: Pick<AiGenerateRequest, "messages" | "contractData">): string | null {
  if (request.contractData) return "cererea este marcată ca date de contract";
  for (const m of request.messages)
    if ((m.role === "assistant_tool_call" || m.role === "tool_result") && isContractTool(m.toolName)) return `instrumentul ${m.toolName}`;
  return null;
}

/** Conversația a folosit deja un instrument de contract: răspunsurile ei pot conține date din contracte. */
export function conversationUsedContracts(rows: readonly { toolCalls?: unknown }[]): boolean {
  return rows.some((row) => Array.isArray(row.toolCalls) && row.toolCalls.some((call) => {
    const name = call && typeof call === "object" ? (call as Record<string, unknown>)["name"] ?? (call as Record<string, unknown>)["toolName"] : null;
    return typeof name === "string" && isContractTool(name);
  }));
}
