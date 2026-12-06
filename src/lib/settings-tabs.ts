export type SettingsTab =
  | "profile"
  | "access"
  | "agency"
  | "branding"
  | "team"
  | "portals"
  | "promotion"
  | "integrations"
  | "ai";

export const SETTINGS_TABS: readonly SettingsTab[] = [
  "profile",
  "access",
  "agency",
  "branding",
  "team",
  "portals",
  "promotion",
  "integrations",
  "ai",
];

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  profile: "Profil",
  access: "Acces",
  agency: "Agenție",
  branding: "Branding",
  team: "Echipă",
  portals: "Portaluri",
  promotion: "Promovare",
  integrations: "Integrări",
  ai: "AI",
};

export type SettingsTabGroup = { title: string; tabs: SettingsTab[] };

/** Agentul vede doar „Contul meu", cu Integrările lui (WhatsApp Business); managerul vede și grupa „Agenția". */
export function settingsTabGroups(
  user:
    | { role?: string | null; isAdmin?: boolean; isSuperadmin?: boolean; organization?: { ai_enabled?: boolean | null } | null }
    | null
    | undefined,
): SettingsTabGroup[] {
  const groups: SettingsTabGroup[] = [{ title: "Contul meu", tabs: ["profile", "access"] }];
  if (!user?.isAdmin) {
    // Agenții văd fila AI doar pentru creditele AI ale agenției.
    // Integrările personale (WhatsApp Business) sunt per agent.
    groups[0].tabs.push("integrations");
    if (user?.organization?.ai_enabled === true) groups[0].tabs.push("ai");
    return groups;
  }
  const agency: SettingsTab[] = [];
  if (user.role === "agency_admin") agency.push("agency");
  agency.push("branding", "team", "portals", "promotion", "integrations");
  // Fila AI apare când AI nu a fost oprit de superadmin pentru agenție (implicit pornit).
  if (user.isSuperadmin || user.organization?.ai_enabled === true) agency.push("ai");
  groups.push({ title: "Agenția", tabs: agency });
  return groups;
}

export function visibleSettingsTabs(user: Parameters<typeof settingsTabGroups>[0]): SettingsTab[] {
  return settingsTabGroups(user).flatMap((g) => g.tabs);
}
