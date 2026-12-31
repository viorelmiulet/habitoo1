// Conversația WhatsApp din fișe și șabloanele agentului. Nu întoarce niciodată tokenuri.
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireActiveOrgAuth } from "@/lib/org-access";
import {
  WHATSAPP_MAX_TEXT,
  whatsappTemplateInput,
  type WhatsappConversationView,
  type WhatsappTemplatesResult,
} from "./templates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

const target = z.union([z.object({ contactId: z.string().uuid() }).strict(), z.object({ leadId: z.string().uuid() }).strict(),
  z.object({ phone: z.string().trim().min(6).max(32) }).strict(),
]);

/** Erorile cunoscute ajung la agent cu mesajul lor în română; restul rămân generice. */
async function guarded<T>(run: (m: typeof import("./messaging.server")) => Promise<T>): Promise<T> {
  const m = await import("./messaging.server");
  try {
    return await run(m);
  } catch (e) {
    if (e instanceof m.WhatsappSendError) throw new Error(e.message);
    console.error("[whatsapp] unexpected failure", { name: e instanceof Error ? e.name : "unknown" });
    throw new Error("Operațiunea WhatsApp a eșuat. Încearcă din nou.");
  }
}

export const getWhatsappConversation = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ target }).parse(d))
  .handler(async ({ data, context }): Promise<WhatsappConversationView> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const { loadWhatsappConversation } = await import("./messaging.server");
    return loadWhatsappConversation(ctx.supabase, ctx.userId, data.target);
  });

export const sendWhatsappTextMessage = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ target, text: z.string().trim().min(1).max(WHATSAPP_MAX_TEXT) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return guarded(async (m) => {
      // Numărul vine din fișa pe care agentul o poate citi, nu din browser.
      await m.assertWhatsappSendAllowed(ctx.userId);
      const conv = await m.loadWhatsappConversation(ctx.supabase, ctx.userId, data.target);
      const out = await m.sendWhatsappText(supabaseAdmin, { userId: ctx.userId, phone: conv.phone, text: data.text });
      return { ok: true as const, id: out.id };
    });
  });

export const sendWhatsappTemplateMessage = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) =>
    z.object({ target, templateId: z.string().uuid(), variables: z.array(z.string().trim().min(1).max(1024)).max(20) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return guarded(async (m) => {
      await m.assertWhatsappSendAllowed(ctx.userId);
      const conv = await m.loadWhatsappConversation(ctx.supabase, ctx.userId, data.target);
      const out = await m.sendWhatsappTemplate(supabaseAdmin, { userId: ctx.userId, phone: conv.phone, templateId: data.templateId, variables: data.variables });
      return { ok: true as const, id: out.id };
    });
  });

export const listWhatsappTemplates = createServerFn({ method: "GET" })
  .middleware([requireActiveOrgAuth])
  .handler(async ({ context }): Promise<WhatsappTemplatesResult> => {
    setResponseHeader("Cache-Control", "no-store");
    const ctx = context as unknown as Ctx;
    const m = await import("./messaging.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const out = await m.syncWhatsappTemplates(supabaseAdmin, ctx.userId);
      return { connected: true, userId: ctx.userId, ...out };
    } catch (e) {
      if (e instanceof m.WhatsappSendError && e.kind === "not_connected") return { connected: false, userId: ctx.userId, templates: [], syncError: null };
      console.error("[whatsapp] templates failed", { name: e instanceof Error ? e.name : "unknown" });
      throw new Error("Șabloanele WhatsApp nu au putut fi încărcate.");
    }
  });

export const createWhatsappTemplateFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => whatsappTemplateInput.parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return guarded(async (m) => ({ ok: true as const, template: await m.createWhatsappTemplate(supabaseAdmin, ctx.userId, data) }));
  });

export const deleteWhatsappTemplateFn = createServerFn({ method: "POST" })
  .middleware([requireActiveOrgAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return guarded(async (m) => {
      await m.deleteWhatsappTemplate(supabaseAdmin, ctx.userId, data.id);
      return { ok: true as const };
    });
  });
