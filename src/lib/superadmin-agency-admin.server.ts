// Acțiunile din fișa unei agenții din SuperAdmin care scriu cu drepturi de serviciu, chemate de funcțiile site-ului și de
// aplicația de telefon. Cel care cheamă a verificat deja rolul de superadmin în baza de date.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { AGENCY_DETAIL_FIELDS, diffAgencyDetails, type AgencyDetails } from "@/lib/agency-details";
import type { AiCreditUsage } from "@/lib/ai/credits/credits";
import { savedOrReported } from "@/lib/ai/reliability/saved";

type Db = SupabaseClient<Database>;

const LOGO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/svg+xml": "svg",
  "image/webp": "webp",
};

export type AgencyDetailsSave = { organizationId: string; details: AgencyDetails; logo?: { mimeType: string; base64: string } | null | undefined; removeLogo?: boolean | undefined };

/** Editarea datelor unei agenții, cu audit per câmp. */
export async function saveAgencyDetailsCore(userId: string, data: AgencyDetailsSave): Promise<{ changed: string[] }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: before, error } = await supabaseAdmin
    .from("organizations")
    .select("*")
    .eq("id", data.organizationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!before) throw new Error("Agenția nu există.");

  const patch: Record<string, unknown> = { ...data.details, updated_by: userId };
  const cui = data.details.cui;
  if (cui) patch.cui = cui.toUpperCase();

  let uploadedPath: string | null = null;
  if (data.logo) {
    const ext = LOGO_TYPES[data.logo.mimeType];
    if (!ext) throw new Error("Folosește un fișier JPG, PNG, SVG sau WebP.");
    const bytes = Buffer.from(data.logo.base64, "base64");
    if (bytes.byteLength > 2 * 1024 * 1024) throw new Error("Fișierul depășește 2 MB.");
    uploadedPath = `${data.organizationId}/logo-${Date.now()}.${ext}`;
    const { error: upErr } = await supabaseAdmin.storage
      .from("agency-logos")
      .upload(uploadedPath, bytes, { contentType: data.logo.mimeType, upsert: false });
    if (upErr) throw new Error("Logo-ul nu a putut fi încărcat.");
    patch.logo_path = uploadedPath;
  } else if (data.removeLogo) {
    patch.logo_path = null;
  }

  const fields = [...AGENCY_DETAIL_FIELDS, "logo_path"];
  const diff = diffAgencyDetails(before as Record<string, unknown>, patch, fields.filter((f) => f in patch));
  if (diff.changed.length === 0) return { changed: [] as string[] };

  const { error: updErr } = await supabaseAdmin
    .from("organizations")
    .update(patch as never)
    .eq("id", data.organizationId);
  if (updErr) {
    if (uploadedPath) await supabaseAdmin.storage.from("agency-logos").remove([uploadedPath]);
    throw new Error(updErr.message);
  }

  const previousLogo = (before as { logo_path?: string | null }).logo_path;
  if (diff.changed.includes("logo_path") && previousLogo) {
    await supabaseAdmin.storage.from("agency-logos").remove([previousLogo]);
  }

  await supabaseAdmin.from("audit_logs").insert({
    organization_id: data.organizationId,
    actor_id: userId,
    action: "organization.details_updated",
    entity: "organizations",
    entity_id: data.organizationId,
    old_values: diff.oldValues,
    new_values: diff.newValues,
  } as never);

  const { retryPendingImospotRequests } = await import("@/lib/portals/imospot-key-request.server");
  await retryPendingImospotRequests(data.organizationId, userId);
  return { changed: diff.changed };
}

/** Comutatorul general „Funcții AI activate” pentru o agenție, cu audit. */
export async function setOrganizationAiEnabledCore(actorId: string, data: { organizationId: string; enabled: boolean }): Promise<{ ok: true }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: before } = await supabaseAdmin
    .from("organizations")
    .select("ai_enabled")
    .eq("id", data.organizationId)
    .maybeSingle();
  if (!before) throw new Error("Agenția nu a fost găsită.");
  const { error } = await supabaseAdmin
    .from("organizations")
    .update({ ai_enabled: data.enabled })
    .eq("id", data.organizationId);
  if (error) throw new Error(error.message);
  await savedOrReported("audit.features", () => supabaseAdmin.from("audit_logs").insert({
    organization_id: data.organizationId,
    actor_id: actorId,
    action: data.enabled ? "organization.ai_enabled" : "organization.ai_disabled",
    entity: "organizations",
    entity_id: data.organizationId,
    old_values: { ai_enabled: before.ai_enabled },
    new_values: { ai_enabled: data.enabled },
  } as never), {});
  return { ok: true };
}

/** Creditele AI ale unei agenții, luna curentă; citite cu accesul celui care cheamă. */
export async function readOrganizationAiCredits(db: Db, organizationId: string): Promise<AiCreditUsage> {
  const data = { organizationId };
  const { data: usage, error } = await db.rpc("ai_credit_usage", { p_org: data.organizationId });
  if (error) throw new Error("Creditele AI ale agenției nu au putut fi citite.");
  return usage as unknown as AiCreditUsage;
}

/** Creditele AI bonus ale unei agenții, cu audit. */
export async function setOrganizationBonusCreditsCore(db: Db, actorId: string, data: { organizationId: string; bonus: number }): Promise<{ ok: true }> {
  const { data: before, error: readError } = await db.from("organizations").select("ai_bonus_credits").eq("id", data.organizationId).single();
  if (readError) throw new Error("Agenția nu a fost găsită.");
  const { error } = await db.from("organizations").update({ ai_bonus_credits: data.bonus }).eq("id", data.organizationId);
  if (error) throw new Error("Creditele bonus nu au putut fi salvate.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await savedOrReported("audit.credits", () => supabaseAdmin.from("audit_logs").insert({
    organization_id: data.organizationId,
    actor_id: actorId,
    action: "organization.ai_bonus_credits_changed",
    entity: "organizations",
    entity_id: data.organizationId,
    old_values: before,
    new_values: { ai_bonus_credits: data.bonus },
  } as never), {});
  return { ok: true as const };
}
