/**
 * IP4 — „Refă datele demo” din SuperAdmin: numai pentru agenția marcată ca demonstrativă.
 * Datele le scrie o singură funcție a bazei de date (`review_demo_reset`), care refuză orice agenție nemarcată;
 * aici se anulează cererea de ștergere a contului la nivelul intrării în cont și se face documentul contractului semnat.
 */
import {
  REVIEW_DEMO_RESET_FAILED,
  REVIEW_DEMO_RESET_NO_AGENT,
  REVIEW_DEMO_RESET_NOT_MARKED,
  type ReviewDemoResetResult,
} from "@/lib/review-demo";

export type ReviewDemoResetRaw = {
  properties?: number; contacts?: number; requests?: number; leads?: number; viewings?: number; activities?: number; contracts?: number;
  signedContractId?: string | null; cancelledDeletionUsers?: string[] | null;
};

export type ReviewDemoResetDeps = {
  /** `true` numai dacă agenția există și are marcajul. */
  isMarked: (organizationId: string) => Promise<boolean>;
  /** Contul de agent al agenției demonstrative (cel mai vechi), pe care stau datele. */
  agent: (organizationId: string) => Promise<string | null>;
  reset: (organizationId: string, agentId: string, actorId: string) => Promise<ReviewDemoResetRaw>;
  /** Repornește intrarea în cont după anularea cererii de ștergere; întoarce textul problemei sau `null`. */
  reopenAccount: (userId: string) => Promise<string | null>;
  /** Pune imaginile semnăturilor de exemplu la locul lor. */
  storeSignatures: (organizationId: string) => Promise<void>;
  /** Face documentul final al contractului semnat; `true` când documentul există. */
  finalize: (contractId: string, actorId: string) => Promise<boolean>;
};

export async function resetReviewDemoCore(deps: ReviewDemoResetDeps, input: { organizationId: string; actorId: string }): Promise<ReviewDemoResetResult> {
  // Marcajul se verifică aici și încă o dată în baza de date: nicio altă agenție nu poate fi atinsă.
  if (!(await deps.isMarked(input.organizationId))) throw new Error(REVIEW_DEMO_RESET_NOT_MARKED);
  const agentId = await deps.agent(input.organizationId);
  if (!agentId) throw new Error(REVIEW_DEMO_RESET_NO_AGENT);
  const raw = await deps.reset(input.organizationId, agentId, input.actorId);

  const warnings: string[] = [];
  const restored = raw.cancelledDeletionUsers ?? [];
  for (const userId of restored) {
    const problem = await deps.reopenAccount(userId).catch(() => "necunoscut");
    if (problem) warnings.push("Cererea de ștergere a fost anulată, dar intrarea în cont nu a putut fi repornită. Anuleaz-o din nou din lista cererilor de ștergere.");
  }
  if (raw.signedContractId) {
    try {
      await deps.storeSignatures(input.organizationId);
      if (!(await deps.finalize(raw.signedContractId, input.actorId))) throw new Error("pending");
    } catch {
      warnings.push("Documentul contractului semnat nu a fost făcut acum; se face singur la prima deschidere a contractului.");
    }
  }
  return {
    properties: raw.properties ?? 0, contacts: raw.contacts ?? 0, requests: raw.requests ?? 0, leads: raw.leads ?? 0,
    viewings: raw.viewings ?? 0, activities: raw.activities ?? 0, contracts: raw.contracts ?? 0,
    restoredAccounts: restored.length, warnings,
  };
}

export async function realReviewDemoResetDeps(): Promise<ReviewDemoResetDeps> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  return {
    isMarked: async (organizationId) => (await import("@/lib/review-demo.server")).isReviewDemoOrg(organizationId, admin),
    agent: async (organizationId) => {
      const { data: roles, error } = await admin.from("user_roles").select("user_id").eq("organization_id", organizationId).eq("role", "agent");
      if (error) throw new Error(REVIEW_DEMO_RESET_FAILED);
      const ids = (roles ?? []).map((row) => row.user_id);
      if (ids.length === 0) return null;
      const { data: profiles, error: profileError } = await admin.from("profiles").select("id").eq("organization_id", organizationId).in("id", ids)
        .order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1);
      if (profileError) throw new Error(REVIEW_DEMO_RESET_FAILED);
      return profiles?.[0]?.id ?? null;
    },
    reset: async (organizationId, agentId, actorId) => {
      const { data, error } = await admin.rpc("review_demo_reset", { _org: organizationId, _agent: agentId, _actor: actorId });
      if (error) {
        console.error("[review-demo] reset failed", { code: error.code ?? null });
        throw new Error(error.code === "42501" && error.message ? error.message : REVIEW_DEMO_RESET_FAILED);
      }
      return (data ?? {}) as ReviewDemoResetRaw;
    },
    reopenAccount: async (userId) => {
      const lifted = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
      return lifted.error ? lifted.error.message : null;
    },
    storeSignatures: async (organizationId) => {
      const { REVIEW_DEMO_SIGNATURES, reviewDemoSignaturePath } = await import("@/lib/review-demo-signatures");
      const { CONTRACTS_BUCKET } = await import("@/lib/contracts/pdf-store.server");
      for (const signature of REVIEW_DEMO_SIGNATURES) {
        const bytes = Uint8Array.from(atob(signature.base64), (char) => char.charCodeAt(0));
        const { error } = await admin.storage.from(CONTRACTS_BUCKET)
          .upload(reviewDemoSignaturePath(organizationId, signature.file), new Blob([bytes as unknown as BlobPart], { type: "image/png" }), { contentType: "image/png", upsert: true });
        if (error) throw new Error(error.message);
      }
    },
    finalize: async (contractId, actorId) => {
      const { finalizeSignedContract } = await import("@/lib/contracts/finalize.server");
      return (await finalizeSignedContract(contractId, { actorId })).state === "final";
    },
  };
}
