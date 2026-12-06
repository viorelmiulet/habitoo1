// Setări → Integrări: conexiunea WhatsApp Business a utilizatorului curent.
// Nu întoarce niciodată tokenuri.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { META_GRAPH_VERSION } from "@/lib/meta/constants";
import {
  WHATSAPP_ERROR_MESSAGES,
  WHATSAPP_GATEWAY_ERRORS,
  WHATSAPP_OFFICIAL_ENABLED,
  WHATSAPP_PROMPT_ACTION_KEY,
  shouldShowWhatsappPrompt,
  whatsappPromptSnoozeUntil,
  type WhatsappGatewayStatus,
  type WhatsappOverview,
} from "./messages";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

export const getWhatsappOverview = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<WhatsappOverview> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const { whatsappConfig } = await import("./whatsapp.server");
    const { gatewayConfig } = await import("./gateway.server");
    const cfg = whatsappConfig();
    // Citire cu drepturile utilizatorului: RLS întoarce doar conexiunea lui, fără coloana tokenului.
    const { data: row } = await ctx.supabase
      .from("whatsapp_connections")
      .select("provider, status, display_phone_number, display_name, connected_at, last_error")
      .eq("user_id", ctx.userId)
      .maybeSingle();
    return {
      configured: !!cfg,
      gatewayConfigured: !!gatewayConfig(),
      appId: cfg?.appId ?? null,
      configId: cfg?.configId ?? null,
      graphVersion: META_GRAPH_VERSION,
      connection: row
        ? {
            provider: row.provider === "web_gateway" ? "web_gateway" : "cloud_api",
            status: row.status,
            displayPhoneNumber: row.display_phone_number,
            displayName: row.display_name,
            connectedAt: row.connected_at,
            lastError: row.last_error,
          }
        : null,
    };
  });

const graphId = z.string().regex(/^\d{5,30}$/);

export const completeWhatsappSignup = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(4000), wabaId: graphId, phoneNumberId: graphId }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const m = await import("./whatsapp.server");
    if (!WHATSAPP_OFFICIAL_ENABLED) throw new Error(WHATSAPP_ERROR_MESSAGES.official_disabled);
    const cfg = m.whatsappConfig();
    if (!cfg) throw new Error(WHATSAPP_ERROR_MESSAGES.config);
    const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
    const organizationId = profile?.organization_id as string | undefined;
    if (!organizationId) throw new Error(WHATSAPP_ERROR_MESSAGES.no_org);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const out = await m.startOfficialConnection(supabaseAdmin, { userId: ctx.userId, organizationId, ...data }, cfg);
      await m.whatsappAudit(supabaseAdmin, organizationId, ctx.userId, "whatsapp.connected", {});
      return { ok: true as const, ...out };
    } catch (e) {
      const code = e instanceof m.WhatsappError ? e.code : "exchange_failed";
      await m.whatsappAudit(supabaseAdmin, organizationId, ctx.userId, "whatsapp.connect_failed", { reason: code });
      throw new Error(WHATSAPP_ERROR_MESSAGES[code]);
    }
  });

export const disconnectWhatsappConnection = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const m = await import("./whatsapp.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
    const done = await m.disconnectWhatsapp(supabaseAdmin, ctx.userId);
    if (done) await m.whatsappAudit(supabaseAdmin, profile?.organization_id ?? null, ctx.userId, "whatsapp.disconnected", {});
    return { ok: true as const };
  });

// ── Conectarea rapidă cu cod QR (gateway propriu). Mereu pe conexiunea utilizatorului logat. ──

async function gatewayFailure(m: typeof import("./gateway-connect.server"), e: unknown): Promise<never> {
  throw new Error(WHATSAPP_GATEWAY_ERRORS[e instanceof m.GatewayConnectError ? e.code : "start"]);
}

export const connectWhatsappGateway = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ pairingPhone: z.string().trim().min(1).max(30).optional() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const m = await import("./gateway-connect.server");
    const { whatsappAudit } = await import("./whatsapp.server");
    const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
    const organizationId = profile?.organization_id as string | undefined;
    if (!organizationId) throw new Error(WHATSAPP_GATEWAY_ERRORS.no_org);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const out = await m.connectGateway(supabaseAdmin, {
        userId: ctx.userId,
        organizationId,
        ...(data.pairingPhone ? { pairingPhone: data.pairingPhone } : {}),
      });
      await whatsappAudit(supabaseAdmin, organizationId, ctx.userId, "whatsapp.gateway_started", { replaced_official: out.replacedOfficial });
      return { ok: true as const, status: out.status };
    } catch (e) {
      return gatewayFailure(m, e);
    }
  });

export const getWhatsappGatewayStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<WhatsappGatewayStatus> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const m = await import("./gateway-connect.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return m.gatewayStatus(supabaseAdmin, ctx.userId);
  });

export const disconnectWhatsappGateway = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const m = await import("./gateway-connect.server");
    const { whatsappAudit } = await import("./whatsapp.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
    try {
      const done = await m.disconnectGateway(supabaseAdmin, ctx.userId);
      if (done) await whatsappAudit(supabaseAdmin, profile?.organization_id ?? null, ctx.userId, "whatsapp.gateway_disconnected", {});
      return { ok: true as const };
    } catch (e) {
      return gatewayFailure(m, e);
    }
  });

/** Jurnalul sesiunii Embedded Signup: unde a renunțat utilizatorul sau ce eroare a raportat Meta. */
export const logWhatsappSignupSession = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) =>
    z
      .object({
        event: z.enum(["cancel", "error", "finish"]),
        step: z.string().max(80).optional(),
        errorCode: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const m = await import("./whatsapp.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await ctx.supabase.from("profiles").select("organization_id").eq("id", ctx.userId).maybeSingle();
    await m.whatsappAudit(supabaseAdmin, profile?.organization_id ?? null, ctx.userId, `whatsapp.signup_${data.event}`, {
      ...(data.step ? { step: data.step } : {}),
      ...(data.errorCode ? { error_code: data.errorCode } : {}),
    });
    return { ok: true as const };
  });

/** Butoanele „WhatsApp” din CRM: doar dacă agentul curent are WhatsApp conectat în Habitoo. */
export const getWhatsappContactState = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<{ connected: boolean }> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const { data, error } = await ctx.supabase.from("whatsapp_connections").select("status").eq("user_id", ctx.userId).maybeSingle();
    return { connected: !error && data?.status === "connected" };
  });

/** Acasă: sugestia de conectare. Întoarce doar dacă se arată, citind cu drepturile agentului. */
export const getWhatsappPrompt = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<{ show: boolean }> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const { whatsappConfig } = await import("./whatsapp.server");
    const { gatewayConfig } = await import("./gateway.server");
    // Cât conectarea oficială e ascunsă, sugestia are sens doar dacă merge conectarea rapidă.
    if (!gatewayConfig() && !(WHATSAPP_OFFICIAL_ENABLED && whatsappConfig())) return { show: false };
    const [conn, pref] = await Promise.all([
      ctx.supabase.from("whatsapp_connections").select("status").eq("user_id", ctx.userId).maybeSingle(),
      ctx.supabase
        .from("home_action_preferences")
        .select("snoozed_until")
        .eq("user_id", ctx.userId)
        .eq("action_key", WHATSAPP_PROMPT_ACTION_KEY)
        .maybeSingle(),
    ]);
    // Dacă starea nu poate fi citită, nu insistăm cu sugestia.
    if (conn.error || pref.error) return { show: false };
    return {
      show: shouldShowWhatsappPrompt({
        configured: true,
        connected: conn.data?.status === "connected",
        snoozedUntil: (pref.data?.snoozed_until as string | null | undefined) ?? null,
        now: new Date(),
      }),
    };
  });

/** „Nu acum”: sugestia nu mai apare 30 de zile pentru agentul curent. */
export const dismissWhatsappPrompt = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }) => {
    const ctx = context as unknown as Ctx;
    const { data: org, error } = await ctx.supabase.rpc("current_org");
    if (error || !org) throw new Error(WHATSAPP_ERROR_MESSAGES.no_org);
    const { error: saveError } = await ctx.supabase.from("home_action_preferences").upsert(
      {
        user_id: ctx.userId,
        organization_id: org,
        action_key: WHATSAPP_PROMPT_ACTION_KEY,
        ignored: false,
        snoozed_until: whatsappPromptSnoozeUntil(new Date()),
      },
      { onConflict: "user_id,action_key" },
    );
    if (saveError) throw new Error("Alegerea nu a putut fi salvată.");
    return { ok: true as const };
  });
