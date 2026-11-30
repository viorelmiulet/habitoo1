/** Citirea și salvarea secțiunii „Contact agenți pe portal”; dependențe injectabile. */
import {
  parsePortalContactEmail, parsePortalContactPhone, portalEmailIsAccount,
  type PortalAgentContactOverride, type PortalAgentContactsView,
} from "./agent-contact";

export type PortalAgentContactAdminDeps = {
  portalName: (portalKey: string) => string | null;
  agents: (organizationId: string) => Promise<{ id: string; full_name: string | null; email: string | null; phone: string | null }[]>;
  contacts: (organizationId: string, portalKey: string) => Promise<Map<string, PortalAgentContactOverride>>;
  upsert: (rows: { organization_id: string; portal: string; user_id: string; email: string | null; phone: string | null; updated_by: string; updated_at: string }[]) => Promise<void>;
  remove: (organizationId: string, portalKey: string, userIds: string[]) => Promise<void>;
  now: () => Date;
};

function portalNameOrThrow(deps: PortalAgentContactAdminDeps, portalKey: string): string {
  const name = deps.portalName(portalKey);
  if (!name) throw new Error("Portal necunoscut.");
  return name;
}

export async function loadPortalAgentContactsView(deps: PortalAgentContactAdminDeps, input: { organizationId: string; portalKey: string }): Promise<PortalAgentContactsView> {
  const portalName = portalNameOrThrow(deps, input.portalKey);
  const [agents, contacts] = await Promise.all([deps.agents(input.organizationId), deps.contacts(input.organizationId, input.portalKey)]);
  const emailLocked = portalEmailIsAccount(input.portalKey);
  return {
    portalKey: input.portalKey, portalName, emailLocked,
    agents: agents
      .map((a) => ({
        userId: a.id, name: a.full_name || a.email || "Utilizator",
        profileEmail: a.email, profilePhone: a.phone,
        email: emailLocked ? null : contacts.get(a.id)?.email ?? null,
        phone: contacts.get(a.id)?.phone ?? null,
      }))
      .sort((x, y) => x.name.localeCompare(y.name, "ro")),
  };
}

/** Salvează toate rândurile: valorile se validează, rândurile golite se șterg, iar emailul nu se păstrează unde este contul agentului. */
export async function savePortalAgentContactsFor(deps: PortalAgentContactAdminDeps, input: {
  organizationId: string; portalKey: string; actorId: string;
  agents: { userId: string; email: string | null; phone: string | null }[];
}): Promise<{ saved: number }> {
  portalNameOrThrow(deps, input.portalKey);
  const members = new Map((await deps.agents(input.organizationId)).map((a) => [a.id, a]));
  const emailLocked = portalEmailIsAccount(input.portalKey);
  const at = deps.now().toISOString();
  const rows: Parameters<PortalAgentContactAdminDeps["upsert"]>[0] = [];
  const cleared: string[] = [];
  for (const agent of input.agents) {
    const member = members.get(agent.userId);
    if (!member) throw new Error("Agentul nu face parte din această agenție.");
    const label = member.full_name || member.email || "agent";
    const email = parsePortalContactEmail(emailLocked ? null : agent.email);
    if (!email.ok) throw new Error(`${label}: ${email.error}`);
    const phone = parsePortalContactPhone(agent.phone);
    if (!phone.ok) throw new Error(`${label}: ${phone.error}`);
    if (email.value === null && phone.value === null) cleared.push(agent.userId);
    else rows.push({ organization_id: input.organizationId, portal: input.portalKey, user_id: agent.userId, email: email.value, phone: phone.value, updated_by: input.actorId, updated_at: at });
  }
  if (rows.length) await deps.upsert(rows);
  if (cleared.length) await deps.remove(input.organizationId, input.portalKey, cleared);
  return { saved: rows.length };
}

export async function portalAgentContactAdminDeps(): Promise<PortalAgentContactAdminDeps> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { getPortalDefinition } = await import("./registry");
  const { readPortalRows } = await import("./paginated-read.server");
  return {
    now: () => new Date(),
    portalName: (key) => getPortalDefinition(key)?.display_name ?? null,
    async agents(organizationId) {
      const { data } = await readPortalRows(() => db.from("profiles").select("id, full_name, email, phone").eq("organization_id", organizationId).eq("is_active", true));
      return (data ?? []) as { id: string; full_name: string | null; email: string | null; phone: string | null }[];
    },
    async contacts(organizationId, portalKey) {
      const { data } = await readPortalRows(() => db.from("portal_agent_contacts").select("user_id, email, phone").eq("organization_id", organizationId).eq("portal", portalKey));
      return new Map(((data ?? []) as { user_id: string; email: string | null; phone: string | null }[]).map((r) => [r.user_id, { email: r.email, phone: r.phone }]));
    },
    async upsert(rows) {
      const { error } = await db.from("portal_agent_contacts").upsert(rows, { onConflict: "organization_id,portal,user_id" });
      if (error) throw new Error("Contactul agenților pe portal nu a putut fi salvat.");
    },
    async remove(organizationId, portalKey, userIds) {
      const { error } = await db.from("portal_agent_contacts").delete().eq("organization_id", organizationId).eq("portal", portalKey).in("user_id", userIds);
      if (error) throw new Error("Contactul agenților pe portal nu a putut fi salvat.");
    },
  };
}
