/**
 * „Contact agenți pe portal”: emailul și telefonul de contact ale fiecărui
 * agent pe un portal. Acces ca la locurile de publicare: administratorul
 * propriei agenții sau SuperAdmin pe agenția indicată.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireSlotAdminOrg } from "@/lib/portals/slots.server";
import { type PortalAgentContactsView } from "./agent-contact";

const viewInput = z.object({ organizationId: z.string().uuid().optional(), portalKey: z.string().min(1).max(60) });
const saveInput = viewInput.extend({
  agents: z.array(z.object({
    userId: z.string().uuid(),
    email: z.string().max(255).nullable(),
    phone: z.string().max(40).nullable(),
  })).max(500),
});

export const getPortalAgentContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => viewInput.parse(input))
  .handler(async ({ data, context }): Promise<PortalAgentContactsView> => {
    const organizationId = await requireSlotAdminOrg(context as never, data.organizationId ?? null);
    const { loadPortalAgentContactsView, portalAgentContactAdminDeps } = await import("./agent-contact-admin.server");
    return loadPortalAgentContactsView(await portalAgentContactAdminDeps(), { organizationId, portalKey: data.portalKey });
  });

export const savePortalAgentContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveInput.parse(input))
  .handler(async ({ data, context }): Promise<{ saved: number }> => {
    const organizationId = await requireSlotAdminOrg(context as never, data.organizationId ?? null);
    const { savePortalAgentContactsFor, portalAgentContactAdminDeps } = await import("./agent-contact-admin.server");
    return savePortalAgentContactsFor(await portalAgentContactAdminDeps(), {
      organizationId, portalKey: data.portalKey, actorId: (context as { userId: string }).userId, agents: data.agents,
    });
  });
