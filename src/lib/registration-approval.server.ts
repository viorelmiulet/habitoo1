// Aprobarea unei cereri de înscriere: nucleul folosit de SuperAdmin pe site și de aplicația de telefon.
// RPC-ul tranzacțional creează organizația/profilul/rolul și refuză o cerere deja analizată; apoi pleacă emailul de confirmare.
import type { ApproveRegistrationResult } from "@/lib/registration-approval.functions";

export type RegistrationApprovalContext = {
  supabase: {
    rpc: (
      fn: "is_superadmin" | "approve_registration_request",
      args?: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  userId: string;
};

export async function approveRegistrationCore(ctx: RegistrationApprovalContext, data: { requestId: string }): Promise<ApproveRegistrationResult> {
  const { data: isSuper, error: roleError } = await ctx.supabase.rpc("is_superadmin");
  if (roleError || isSuper !== true) {
    throw new Error("Acces refuzat: acțiunea este permisă exclusiv superadminului.");
  }

  // 1. Aprobarea propriu-zisă (tranzacție SQL: organizație + profil + rol + audit).
  const { error: approveError } = await ctx.supabase.rpc("approve_registration_request", {
    _request_id: data.requestId,
  });
  if (approveError) throw new Error(approveError.message);

  // 2. Citim datele cererii pentru email (service role — cererea e deja aprobată).
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: request, error: requestError } = await supabaseAdmin
    .from("agency_registration_requests")
    .select("email, full_name, agency_name, organization_id")
    .eq("id", data.requestId)
    .single();
  if (requestError) throw new Error(requestError.message);

  // 2b. Datele firmei din ANAF la crearea organizației — best-effort, nu blochează aprobarea.
  if (request.organization_id) {
    try {
      const { syncOrgFromAnaf } = await import("@/lib/company-lookup.server");
      await syncOrgFromAnaf(supabaseAdmin, request.organization_id, ctx.userId ?? null);
    } catch (e) {
      console.error("[registration] ANAF sync failed", e);
    }
  }

  // 3. Emailul de confirmare — best-effort; aprobarea nu se anulează dacă emailul pică.
  let emailSent = false;
  try {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (apiKey && request.email) {
      const [{ sendLovableEmail }, { render }, { AgencyApprovedEmail }] = await Promise.all([
        import("@lovable.dev/email-js"),
        import("@react-email/render"),
        import("@/lib/email-templates/agency-approved"),
      ]);
      const React = await import("react");
      const appUrl = "https://crm.habitoo.ro/app";
      const element = React.createElement(AgencyApprovedEmail, {
        siteName: "Habitoo CRM",
        appUrl,
        agencyName: request.agency_name,
        fullName: request.full_name,
      });
      const [html, text] = await Promise.all([
        render(element),
        render(element, { plainText: true }),
      ]);

      await sendLovableEmail(
        {
          to: request.email,
          from: "Habitoo CRM <noreply@habitoo.ro>",
          sender_domain: "notify.habitoo.ro",
          subject: `Agenția ${request.agency_name} a fost aprobată — bine ai venit în Habitoo`,
          html,
          text,
          purpose: "transactional",
          idempotency_key: `registration-approved-${data.requestId}`,
        },
        { apiKey, sendUrl: process.env["LOVABLE_SEND_URL"] },
      );
      emailSent = true;
    }
  } catch (e) {
    console.error("[registration] approval email failed", e);
  }

  return { ok: true, organizationId: request.organization_id, emailSent };
}
