// Pagina „WhatsApp”: conversațiile utilizatorului curent, necitite și marcarea ca citit.
// Totul se citește cu drepturile apelantului; funcțiile din bază filtrează explicit pe utilizatorul curent.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import { mapInboxRow, type WhatsappInboxView } from "./inbox";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

const target = z.union([
  z.object({ contactId: z.string().uuid() }).strict(),
  z.object({ leadId: z.string().uuid() }).strict(),
  z.object({ phone: z.string().trim().min(6).max(32) }).strict(),
]);

export const getWhatsappInbox = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<WhatsappInboxView> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const [conn, rows] = await Promise.all([
      ctx.supabase.from("whatsapp_connections").select("provider, status").eq("user_id", ctx.userId).maybeSingle(),
      ctx.supabase.rpc("whatsapp_inbox"),
    ]);
    if (rows.error) throw new Error("Conversațiile WhatsApp nu au putut fi încărcate.");
    const provider = conn.data ? (conn.data.provider === "web_gateway" ? ("web_gateway" as const) : ("cloud_api" as const)) : null;
    return {
      userId: ctx.userId,
      connected: conn.data?.status === "connected",
      provider,
      conversations: ((rows.data ?? []) as Record<string, unknown>[]).map(mapInboxRow),
    };
  });

/** Insigna din meniu. `active` = utilizatorul are (sau a avut) o conexiune, deci merită ascultat semnalul live. */
export const getWhatsappUnread = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<{ count: number; active: boolean }> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const conn = await ctx.supabase.from("whatsapp_connections").select("id").eq("user_id", ctx.userId).maybeSingle();
    if (!conn.data) return { count: 0, active: false };
    const { data, error } = await ctx.supabase.rpc("whatsapp_unread_conversations");
    return { count: error ? 0 : Number(data ?? 0) || 0, active: true };
  });

export const markWhatsappConversationRead = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ target }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const ctx = context as unknown as Ctx;
    const { resolveTargetPhones } = await import("./messaging.server");
    const resolved = await resolveTargetPhones(ctx.supabase, data.target);
    if (!resolved || (!resolved.phones.length && !resolved.contactId)) return { ok: false };
    const { error } = await ctx.supabase.rpc("whatsapp_mark_read", { _phones: resolved.phones, _contact: resolved.contactId });
    return { ok: !error };
  });
