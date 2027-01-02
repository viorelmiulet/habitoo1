// Salvarea setărilor de platformă pentru e-mailurile către portaluri (cereri de cheie, cereri de activare), chemată de
// funcțiile de server ale site-ului și de aplicația de telefon (SA2). Cel care cheamă a verificat rolul de superadmin.
export async function savePlatformEmailSettingsCore(actorId: string, key: string, settings: { to: string; from: string; cc: string }) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { error } = await admin.from("platform_settings").upsert({
    key,
    value: settings,
    updated_at: new Date().toISOString(),
    updated_by: actorId,
  });
  if (error) throw new Error(error.message);
  await admin.from("audit_logs").insert({
    organization_id: null,
    actor_id: actorId,
    action: "platform.settings_updated",
    entity: "platform_settings",
    new_values: { key, ...settings },
  } as never);
  return { ok: true as const };
}
