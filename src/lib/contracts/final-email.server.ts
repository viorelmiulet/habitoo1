// CS2: legarea reală a emailului cu documentul final. Tokenul se salvează doar ca hash.
import type { FinalEmailDeps } from "./final-email";

export async function realFinalEmailDeps(): Promise<FinalEmailDeps> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { newSignatureToken, sha256Hex } = await import("@/lib/contracts/crypto.server");
  return {
    newToken: newSignatureToken,
    hash: sha256Hex,
    now: () => new Date(),
    linkUrl: (token) => `https://crm.habitoo.ro/semnare?t=${token}`,
    async claim(contractId) {
      const { data, error } = await db
        .from("contracts")
        .update({ status: "signed", signed_at: new Date().toISOString() })
        .eq("id", contractId)
        .not("status", "in", "(signed,cancelled)")
        .select("id");
      if (error) throw new Error("contract_claim_failed");
      return (data ?? []).length > 0;
    },
    async saveReadLink(row) {
      const { error } = await db.from("contract_signature_tokens").insert(row as never);
      if (error) throw new Error("read_link_insert_failed");
    },
    async dropReadLink(tokenHash) {
      await db.from("contract_signature_tokens").delete().eq("token_hash", tokenHash);
    },
    async send(input) {
      const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
      const result = await sendTemplateEmail("contract-signed", input.to, {
        templateData: {
          partyName: input.partyName,
          contractTitle: input.contractTitle,
          agencyName: input.agencyName,
          url: input.url,
        },
        idempotencyKey: `contract-signed-${input.partyId}`,
      });
      return result.sent;
    },
    async log(entry) {
      const { error } = await db.from("audit_logs").insert({
        organization_id: entry.organizationId,
        actor_id: null,
        action: entry.action,
        entity: "contracts",
        entity_id: entry.contractId,
        new_values: entry.values as never,
      } as never);
      if (error) throw new Error("audit_insert_failed");
    },
  };
}
