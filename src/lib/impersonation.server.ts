// Cererea de acces temporar a superadminului și lista cererilor lui, chemate de funcțiile site-ului și de aplicația de
// telefon. Cel care cheamă a verificat deja rolul de superadmin; baza de date îl verifică încă o dată în funcțiile ei.
import type { ImpersonationRow } from "@/lib/impersonation.functions";

type Rpc = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };

export async function hydrateImpersonationRows(rows: Record<string, unknown>[]): Promise<ImpersonationRow[]> {
  if (rows.length === 0) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const ids = Array.from(
    new Set(rows.flatMap((r) => [r["superadmin_id"] as string, r["target_user_id"] as string])),
  );
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id,full_name,email")
    .in("id", ids);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return rows.map((r) => {
    const sup = byId.get(r["superadmin_id"] as string);
    const tgt = byId.get(r["target_user_id"] as string);
    return {
      ...(r as unknown as ImpersonationRow),
      superadmin_name: sup?.full_name ?? null,
      superadmin_email: sup?.email ?? null,
      target_name: tgt?.full_name ?? null,
      target_email: tgt?.email ?? null,
    };
  });
}

/** Superadminul cere acces. Motivul este obligatoriu și ajunge în notificare, email și audit. */
export async function requestImpersonationCore(db: Rpc, userId: string, data: { targetUserId: string; reason: string }): Promise<{ id: string; emailSent: boolean }> {
  const ctx = { supabase: db, userId };
  const { data: id, error } = await ctx.supabase.rpc("impersonation_request_create", {
    _target: data.targetUserId,
    _reason: data.reason,
  });
  if (error) throw new Error(error.message);

  // Token pentru aprobarea din email: valoarea brută pleacă doar în email,
  // în baza de date rămâne exclusiv hash-ul SHA-256.
  const { generateToken, sha256Hex } = await import("@/lib/impersonation-token.functions");
  const approveToken = generateToken();
  await ctx.supabase.rpc("impersonation_set_approve_token", {
    _id: id,
    _hash: await sha256Hex(approveToken),
  });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: target }, { data: requester }] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("full_name,email")
      .eq("id", data.targetUserId)
      .maybeSingle(),
    supabaseAdmin.from("profiles").select("full_name,email").eq("id", ctx.userId).maybeSingle(),
  ]);

  let emailSent = false;
  try {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (apiKey && target?.email) {
      const [{ sendLovableEmail }, { render }, { ImpersonationRequestEmail }] = await Promise.all([
        import("@lovable.dev/email-js"),
        import("@react-email/render"),
        import("@/lib/email-templates/impersonation-request"),
      ]);
      const React = await import("react");
      const base = `https://crm.habitoo.ro/acces-cont?id=${String(id)}&token=${approveToken}`;
      const element = React.createElement(ImpersonationRequestEmail, {
        siteName: "Habitoo CRM",
        appUrl: `https://crm.habitoo.ro/app/settings?tab=access&request=${String(id)}`,
        approveUrl: `${base}&actiune=aprob`,
        rejectUrl: `${base}&actiune=resping`,
        fullName: target.full_name ?? undefined,
        requesterName: requester?.full_name || "Superadmin Habitoo",
        reason: data.reason,
      });
      const [html, text] = await Promise.all([
        render(element),
        render(element, { plainText: true }),
      ]);
      await sendLovableEmail(
        {
          to: target.email,
          from: "Habitoo CRM <noreply@habitoo.ro>",
          sender_domain: "notify.habitoo.ro",
          subject: "Cerere de acces temporar la contul tău Habitoo",
          html,
          text,
          purpose: "transactional",
          idempotency_key: `impersonation-request-${String(id)}`,
        },
        { apiKey, sendUrl: process.env["LOVABLE_SEND_URL"] },
      );
      emailSent = true;
    }
  } catch (e) {
    console.error("[impersonation] request email failed", e);
  }

  return { id: String(id), emailSent };
}

/** Cererile și sesiunile inițiate de superadminul care cheamă. */
export async function listMyImpersonationRequestsCore(db: Rpc, userId: string): Promise<ImpersonationRow[]> {
  const ctx = { supabase: db, userId };
  await ctx.supabase.rpc("impersonation_expire_stale");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("impersonation_requests")
    .select(
      "id,superadmin_id,target_user_id,reason,status,mode,requested_at,responded_at,expires_at,revoked_at,last_used_at",
    )
    .eq("superadmin_id", ctx.userId)
    .order("requested_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return hydrateImpersonationRows((data ?? []) as unknown as Record<string, unknown>[]);
}
