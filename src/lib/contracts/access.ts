/**
 * Accesul la un contract, într-un singur loc pentru site și pentru aplicația de telefon:
 * contractul se citește prin clientul apelantului (RLS decide ce vede fiecare), iar restul
 * citirilor și scrierilor merg pe clientul de server abia după această verificare.
 * Fără importuri statice de server: poate fi folosit și din `*.functions.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type ContractCtx = {
  supabase: SupabaseClient<Database>;
  userId: string;
};

export const CONTRACT_NOT_FOUND = "Contractul nu există sau nu ai acces la el.";
/** CR6: contractul a fost șters; fișa lui nu mai există decât pentru administrator, în „Contracte șterse”. */
export const CONTRACT_DELETED = "Contract șters";

export async function contractAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Agenția apelantului și dacă e administratorul ei. */
export async function contractOrgContext(ctx: ContractCtx) {
  const [{ data: org }, { data: isAdmin }] = await Promise.all([
    ctx.supabase.rpc("current_org"),
    ctx.supabase.rpc("is_org_admin"),
  ]);
  if (!org || typeof org !== "string") throw new Error("Agenția nu este configurată.");
  return { orgId: org, isAdmin: isAdmin === true };
}

export async function contractAudit(params: {
  orgId: string;
  actorId: string;
  action: string;
  entityId?: string | null;
  values?: Record<string, unknown>;
}) {
  try {
    const db = await contractAdmin();
    await db.from("audit_logs").insert({
      organization_id: params.orgId,
      actor_id: params.actorId,
      action: params.action,
      entity: "contracts",
      entity_id: params.entityId ?? null,
      new_values: (params.values ?? null) as never,
      created_by: params.actorId,
    } as never);
  } catch {
    /* auditul nu blochează fluxul */
  }
}

/** Verifică accesul la un contract: creator sau administrator al agenției. */
export async function loadContract(ctx: ContractCtx, contractId: string) {
  const { data: contract } = await ctx.supabase
    .from("contracts")
    .select("*")
    .eq("id", contractId)
    .maybeSingle();
  if (!contract) {
    // CR6: un contract șters al agenției apelantului se numește ca atare; restul rămân „negăsit”.
    let gone = false;
    try { gone = (await ctx.supabase.rpc("contract_is_deleted", { _contract_id: contractId })).data === true; } catch { gone = false; }
    throw new Error(gone ? CONTRACT_DELETED : CONTRACT_NOT_FOUND);
  }
  const db = await contractAdmin();
  const { data: isAdmin } = await ctx.supabase.rpc("is_org_admin");
  return { contract, orgId: contract.organization_id, isAdmin: isAdmin === true, db };
}
