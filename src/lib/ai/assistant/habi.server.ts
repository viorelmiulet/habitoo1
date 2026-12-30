/**
 * Setul de instrumente al lui Habi pentru o întrebare (HA2).
 *
 * - Citirile rulează prin `executeAiTool`, cu clientul utilizatorului: aceleași drepturi ca ecranele.
 * - Acțiunile NU se execută: instrumentul doar validează cererea și pregătește propunerea, pe care utilizatorul o
 *   aprobă sau o respinge în fluxul existent. Modelul primește înapoi că nimic nu s-a executat.
 * - Modelului i se declară numai instrumentele la care rolul utilizatorului are drept.
 */
import type { AiActor } from "../gateway/types";
import type { AiToolDeclaration } from "../providers/types";
import type { HabitooMastraTool } from "../tools/mastra.server";
import type { AiToolExecution } from "../tools/executors.server";
import type { CrmActionProposal } from "../agents/crm/actions";
import { authorizeAiTool } from "../security/permissions";
import { aiToolCapability, findAiTool } from "../tools/registry";
import { HABI_ACTION_TOOLS, HABI_READ_TOOLS, withoutEmptyFields, withRomaniaTimes } from "./habi";

export type HabiToolset = {
  declarations: AiToolDeclaration[];
  tools: Record<string, HabitooMastraTool>;
  /** Acțiunea propusă în această întrebare, dacă există. */
  proposal: () => CrmActionProposal | null;
};

export const HABI_PROPOSED_NOTE =
  "Propunerea a fost pregătită și așteaptă aprobarea utilizatorului (butoanele Aprobă / Respinge). NU s-a executat nimic. Spune-i ce ai propus, nu că ai făcut.";
export const HABI_ONE_PROPOSAL = "O singură acțiune poate fi propusă într-un răspuns. Prima propunere a rămas în așteptare.";

function allowed(actor: AiActor, name: string): boolean {
  return findAiTool(name) !== null && authorizeAiTool(actor, name, aiToolCapability).allowed;
}

export function habiToolNames(actor: AiActor): string[] {
  return [...HABI_READ_TOOLS, ...HABI_ACTION_TOOLS].filter((name) => allowed(actor, name));
}

export function buildHabiToolset(actor: AiActor, db: unknown, question: string): HabiToolset {
  let proposal: CrmActionProposal | null = null;
  const tools: Record<string, HabitooMastraTool> = {};
  const declarations: AiToolDeclaration[] = [];

  for (const name of HABI_READ_TOOLS) {
    const definition = findAiTool(name);
    if (!definition || !allowed(actor, name)) continue;
    declarations.push({ name, description: definition.description, parameters: definition.parameters });
    tools[name] = {
      id: name,
      execute: async (args: unknown): Promise<AiToolExecution> => {
        const { executeAiTool } = await import("../tools/executors.server");
        const execution = await executeAiTool(actor, name, args, { db });
        // Modelul primește orele pe ora României, nu în UTC, și numai câmpurile completate.
        return execution.ok ? { ...execution, data: withoutEmptyFields(withRomaniaTimes(execution.data)) } : execution;
      },
    };
  }

  for (const name of HABI_ACTION_TOOLS) {
    const definition = findAiTool(name);
    if (!definition || !allowed(actor, name)) continue;
    declarations.push({ name, description: definition.description, parameters: definition.parameters });
    tools[name] = {
      id: name,
      execute: async (args: unknown): Promise<AiToolExecution> => {
        if (proposal) return { ok: false, error: HABI_ONE_PROPOSAL, code: "denied" };
        if (!db) return { ok: false, error: "Acțiunea nu poate fi propusă aici.", code: "denied" };
        if (definition.category === "portal") {
          // HP1: starea reală se citește acum, cu drepturile utilizatorului; o piedică ajunge la model cu ce lipsește și unde se rezolvă.
          const [{ proposePortalAction }, { checkActionPolicy: portalPolicy }] = await Promise.all([import("../agents/portal/portal.server"), import("../security/policy")]);
          const allowedByPolicy = portalPolicy(name, "action");
          if (!allowedByPolicy.allowed) return { ok: false, error: allowedByPolicy.message, code: "denied" };
          const prepared = await proposePortalAction(db, actor, name, args);
          if (!prepared.ok) return { ok: false, error: prepared.message, code: prepared.code };
          proposal = prepared.proposal;
          return {
            ok: true,
            capability: definition.capability,
            data: { proposed: true, executed: false, note: HABI_PROPOSED_NOTE, entity: prepared.proposal.entity.label, changes: prepared.proposal.changes, warnings: prepared.proposal.warnings ?? [] },
            summary: `Propunere pregătită: ${prepared.proposal.entity.label}`,
            sources: [],
          };
        }
        const [{ validateCrmAction }, { describeProposal }, { hiddenRecordMessage }, { checkActionPolicy }] = await Promise.all([
          import("../agents/crm/actions"),
          import("../agents/crm/runtime.server"),
          import("../tools/executors.server"),
          import("../security/policy"),
        ]);
        // Aceeași politică și aceeași validare ca la execuție; aici însă nu se scrie nimic.
        const policy = checkActionPolicy(name, "action");
        if (!policy.allowed) return { ok: false, error: policy.message, code: "denied" };
        const validation = validateCrmAction(name, args);
        if (!validation.ok) return { ok: false, error: validation.message, code: "invalid_input" };
        const hidden = await hiddenRecordMessage(db, actor, validation.data);
        if (hidden) return { ok: false, error: hidden, code: "not_found" };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const described = await describeProposal(supabaseAdmin, actor, validation.tool, validation.data, `Cerut de utilizator: „${question.slice(0, 160)}”`);
        if (!described.ok) return { ok: false, error: described.message, code: "invalid_input" };
        proposal = described.proposal;
        return {
          ok: true,
          capability: definition.capability,
          data: { proposed: true, executed: false, note: HABI_PROPOSED_NOTE, entity: described.proposal.entity.label, changes: described.proposal.changes },
          summary: `Propunere pregătită: ${described.proposal.entity.label}`,
          sources: [],
        };
      },
    };
  }

  return { declarations, tools, proposal: () => proposal };
}
