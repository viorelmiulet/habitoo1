// Detaliile unei cereri de înscriere: nucleul folosit de SuperAdmin pe site și de aplicația de telefon.
// Cel care cheamă a verificat deja rolul de superadmin; aici doar se citește, cu cheia de administrare.
import { cacheKeyForCui, companyDetailsValues } from "@/lib/registration-request-anaf";
import type { RegistrationRequestDetails } from "@/lib/registration-request-details.functions";

export async function registrationRequestDetailsCore(data: { requestId: string }): Promise<RegistrationRequestDetails> {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");

  const { data: req, error } = await admin
    .from("agency_registration_requests")
    .select("*")
    .eq("id", data.requestId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!req) throw new Error("Cererea nu a fost găsită.");

  const [reviewerRes, orgRes, userRes] = await Promise.all([
    req.reviewed_by
      ? admin.from("profiles").select("full_name").eq("id", req.reviewed_by).maybeSingle()
      : Promise.resolve({ data: null }),
    req.organization_id
      ? admin
          .from("organizations")
          .select(
            "id,name,status,plan,is_trial,subscription_started_at,subscription_expires_at,collaboration_enabled,legal_name,cui,trade_registry_number,registered_address,registered_seat,city,county,postal_code,company_status,company_inactive_since,company_verified_at,company_vat_payer",
          )
          .eq("id", req.organization_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin.auth.admin.getUserById(req.user_id).catch(() => ({ data: { user: null } })),
  ]);

  const org = orgRes.data;
  let userCount = 0;
  let propertyCount = 0;
  if (org) {
    const [u, p] = await Promise.all([
      admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org.id),
      admin
        .from("properties")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org.id)
        .is("deleted_at", null),
    ]);
    userCount = u.count ?? 0;
    propertyCount = p.count ?? 0;
  }

  // Fără organizație, sediul vine din căutarea ANAF deja salvată (doar citire).
  let cache: { found: boolean; result: unknown } | null = null;
  const cacheKey = org ? null : cacheKeyForCui(req.cui);
  if (cacheKey) {
    const { data: cached } = await admin
      .from("company_lookup_cache")
      .select("found,result")
      .eq("cui", cacheKey)
      .maybeSingle();
    cache = cached ?? null;
  }

  const authUser = userRes.data?.user ?? null;
  const provider = (authUser?.app_metadata?.provider as string | undefined) ?? null;

  return {
    request: {
      id: req.id,
      agencyName: req.agency_name,
      fullName: req.full_name,
      email: req.email,
      phone: req.phone,
      requestedPlan: req.requested_plan,
      requestedTerm: req.requested_term,
      createdAt: req.created_at,
      status: req.status,
      reviewedByName: reviewerRes.data?.full_name ?? null,
      reviewedAt: req.reviewed_at,
      rejectionReason: req.rejection_reason,
    },
    company: {
      legalName: org?.legal_name ?? req.legal_name,
      cui: org?.cui ?? req.cui,
      tradeRegistryNumber: org?.trade_registry_number ?? req.trade_registry_number,
      ...companyDetailsValues({ organization: org ?? null, request: req, cache }),
    },
    organization: org
      ? {
          id: org.id,
          name: org.name,
          status: org.status,
          plan: org.plan,
          isTrial: org.is_trial,
          subscriptionStartedAt: org.subscription_started_at,
          subscriptionExpiresAt: org.subscription_expires_at,
          collaborationEnabled: org.collaboration_enabled,
          userCount,
          propertyCount,
        }
      : null,
    contact: {
      loginEmail: authUser?.email ?? null,
      provider: provider === "google" ? "google" : provider === "email" ? "email" : null,
    },
  };
}
