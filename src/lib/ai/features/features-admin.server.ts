/**
 * SuperAdmin → Funcții AI: starea funcțiilor AI pe agenție și comutarea lor, cu audit. Cine cheamă a verificat deja
 * că utilizatorul este superadmin. Pagina de pe site și aplicația de telefon trec pe aici.
 */
import { savedOrReported } from "../reliability/saved";
import { defaultAiFeatureMap, emptyAiFeatureMap, isAiFeatureKey, type AiFeatureKey, type AiFeatureMap } from "./keys";

export type OrganizationAiFeatures = {
  organizationId: string;
  organizationName: string;
  /** Starea efectivă: pornit implicit, oprit doar explicit sau când AI e oprit general. */
  features: AiFeatureMap;
  aiEnabled: boolean;
  inactive: boolean;
};

export async function listOrganizationAiFeaturesCore(): Promise<OrganizationAiFeatures[]> {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: orgs }, { data: rows }] = await Promise.all([
      supabaseAdmin.from("organizations").select("id,name,ai_enabled,status").order("name", { ascending: true }),
      supabaseAdmin.from("organization_ai_features").select("organization_id,feature_key,enabled"),
    ]);

    return (orgs ?? []).map((org) => {
      const inactive = org.status === "suspended" || org.status === "cancelled";
      const aiEnabled = org.ai_enabled === true;
      const features = aiEnabled && !inactive ? defaultAiFeatureMap() : emptyAiFeatureMap();
      if (aiEnabled && !inactive) {
        for (const row of rows ?? []) {
          if (row.organization_id === org.id && isAiFeatureKey(row.feature_key)) {
            features[row.feature_key] = row.enabled !== false;
          }
        }
      }
      return { organizationId: org.id, organizationName: org.name, features, aiEnabled, inactive };
    });
}

export async function setOrganizationAiFeatureCore(userId: string, data: { organizationId: string; featureKey: AiFeatureKey; enabled: boolean }): Promise<{ ok: true }> {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("organization_ai_features").upsert(
      {
        organization_id: data.organizationId,
        feature_key: data.featureKey,
        enabled: data.enabled,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "organization_id,feature_key" },
    );
    if (error) throw new Error(error.message);

    await savedOrReported("audit.features", () => supabaseAdmin.from("audit_logs").insert({
      organization_id: data.organizationId,
      actor_id: userId,
      action: "organization.ai_feature_changed",
      entity: "organization_ai_features",
      entity_id: data.organizationId,
      new_values: { feature_key: data.featureKey, enabled: data.enabled },
    } as never), {});

    return { ok: true };
}
