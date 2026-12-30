/**
 * Citirea actului de identitate, într-un singur loc pentru pagina web și pentru aplicația de telefon.
 * Nimic din act nu se salvează aici; imaginile rămân doar în memoria cererii și nu sunt logate.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ScanDocType } from "@/lib/contracts/id/scan";
import type { ScanOutcome } from "@/lib/contracts/id/scan.server";

type Image = { contentType: string; base64: string };
export type IdentityScanInput = {
  contactId?: string | null | undefined;
  images: Image[];
  certificate?: Image | null | undefined;
  docType?: ScanDocType | null | undefined;
};
export type IdentityScanAnswer = ScanOutcome | { state: "not_configured"; message: string };

export async function scanIdentityCore(ctx: { supabase: SupabaseClient<Database>; userId: string }, data: IdentityScanInput): Promise<IdentityScanAnswer> {
  const { assertContactIdentityAccess } = await import("@/lib/contracts/contact-identity.server");
  const { resolveScanScope, scanRateBucket } = await import("@/lib/contracts/id/scan.server");
  const scope = await resolveScanScope(data.contactId, {
    assertContactAccess: (id) => assertContactIdentityAccess(ctx.supabase, id),
    contactOrganization: async (id) => {
      const { data: contact } = await ctx.supabase.from("contacts").select("organization_id").eq("id", id).maybeSingle();
      return contact?.organization_id ?? null;
    },
    currentOrganization: async () => {
      const { data: org } = await ctx.supabase.rpc("current_org" as never);
      return typeof org === "string" ? org : null;
    },
  });
  const org = scope.organizationId;

  // Actele de identitate rămân mereu pe Gemini, indiferent de furnizorul de text ales (MU1).
  const { resolveContractAiProvider } = await import("@/lib/ai/providers/registry.server");
  // Citire din imagini: clasa „standard”.
  const primary = resolveContractAiProvider("standard");
  if (!primary) return { state: "not_configured", message: "Citirea automată nu este disponibilă. Completează manual." };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { runIdentityScan, ID_SCAN_PER_HOUR } = await import("@/lib/contracts/id/scan.server");
  const { prepareIdUpload } = await import("@/lib/contracts/id/prepare.server");
  const { writeAiUsage } = await import("@/lib/ai/usage/tracking.server");
  const { withAiProviderFallback } = await import("@/lib/ai/providers/fallback.server");

  let allowed = false;
  try {
    const { data: ok, error } = await supabaseAdmin.rpc("rate_limit_hit" as never, {
      _bucket: scanRateBucket(ctx.userId),
      _limit: ID_SCAN_PER_HOUR,
      _window_seconds: 3600,
    } as never);
    allowed = !error && ok === true;
  } catch {
    allowed = false;
  }

  const started = Date.now();
  try {
    const { result } = await withAiProviderFallback(primary, (provider) =>
      runIdentityScan(
        {
          provider,
          rateLimit: async () => allowed,
          prepare: async (img) => {
            const prepared = await prepareIdUpload(img);
            return prepared.ok ? { mimeType: prepared.attachment.mimeType, base64: prepared.attachment.base64 } : null;
          },
          audit: async (action) => {
            await supabaseAdmin.from("audit_logs").insert({
              organization_id: org, actor_id: ctx.userId, action, entity: scope.entity, entity_id: scope.entityId,
            } as never);
          },
          usage: async (u) => {
            await writeAiUsage(supabaseAdmin as never, {
              organization_id: org, user_id: ctx.userId, provider: provider.id, model: provider.model,
              fallback_used: provider.id === "gemini", capability: "id_document_vision",
              input_tokens: u.inputTokens, output_tokens: u.outputTokens,
              latency_ms: Date.now() - started, success: u.success, tool_calls: u.calls,
            });
          },
        },
        data,
      ),
    );
    return result;
  } catch (error) {
    /* Doar tipul erorii — niciodată conținutul cererii sau al imaginii. */
    console.error("contact identity scan failed", error instanceof Error ? error.name : "unknown");
    return { state: "invalid", message: "Actul nu a putut fi citit acum. Încearcă din nou sau completează manual." };
  }
}
