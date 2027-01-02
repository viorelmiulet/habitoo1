// Nucleele panoului „Mediu de test · Demo” din SuperAdmin → Portaluri API, chemate de site și de aplicația de telefon (SA2).
// Cel care cheamă a verificat deja că utilizatorul este superadmin.
export async function resetPartnerSandboxCore(portal:string){
  const data={portal};
  const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");
  const result=await db.rpc("partner_api_sandbox_reset",{_portal:data.portal});if(result.error)throw new Error("Resetarea datelor demo a eșuat.");return result.data;
}
export async function partnerSandboxActivityCore(supabase:import("@supabase/supabase-js").SupabaseClient<import("@/integrations/supabase/types").Database>,portal:string){
  const context={supabase},data={portal};
  const result=await context.supabase.from("partner_api_request_logs").select("id,method,path,status,created_at").eq("portal",data.portal).eq("key_prefix","hbpk_test_").order("created_at",{ascending:false}).limit(5);
  if(result.error)throw new Error("Activitatea demo nu poate fi încărcată.");return result.data;
}
