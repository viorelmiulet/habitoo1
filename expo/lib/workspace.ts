// Which interface a signed-in account gets: the agency's or the platform administrator's. Pure rules; the answer about
// the role always comes from the CRM (`getMobileProfile`), never from the phone. No React Native imports: `bun test`.

export type Workspace = "agency" | "platform";

export interface WorkspaceProfile {
  /** The `superadmin` role, read from the database by the CRM. Missing on a server older than the field. */
  isPlatformAdmin?: boolean | null | undefined;
  /** Whether the account belongs to an agency. */
  hasAgency?: boolean | null | undefined;
}

/** A platform administrator who also has an agency may pass between the two from the account screen. */
export function canSwitchWorkspace(profile: WorkspaceProfile | null | undefined): boolean {
  return profile?.isPlatformAdmin === true && profile.hasAgency === true;
}

/**
 * The interface for this account. Only a `true` from the CRM opens the administrator's; a missing answer (an older
 * server) keeps the agency's, as before. An administrator lands on the platform, and one with an agency gets what
 * they last chose.
 */
export function workspaceOf(profile: WorkspaceProfile | null | undefined, choice: Workspace | null | undefined): Workspace {
  if (profile?.isPlatformAdmin !== true) return "agency";
  if (profile.hasAgency !== true) return "platform";
  return choice === "agency" ? "agency" : "platform";
}

/** What stands in front of the app while the role is not known: nothing, the loading screen, or the failure with „Reîncearcă”. */
export type RoleGate = "open" | "checking" | "failed";

export function roleGate(input: { signedIn: boolean; hasProfile: boolean; state: "loading" | "ready" | "error" | "unavailable"; choiceReady: boolean }): RoleGate {
  if (!input.signedIn) return "open";
  // A copy of the app with no CRM to ask (a draft preview) says so on its own screens, as before.
  if (input.state === "unavailable") return "open";
  if (input.hasProfile && input.choiceReady) return "open";
  // Without the profile nobody knows the role: never the agency's interface by mistake.
  return input.state === "error" && !input.hasProfile ? "failed" : "checking";
}

/** The saved choice, written with the account it belongs to, so another account on the same phone starts fresh. */
export function writeChoice(userId: string, workspace: Workspace): string {
  return JSON.stringify({ u: userId, w: workspace });
}

export function readChoice(raw: string | null | undefined, userId: string | null | undefined): Workspace | null {
  if (!raw || !userId) return null;
  try {
    const value = JSON.parse(raw) as { u?: unknown; w?: unknown };
    if (value.u !== userId) return null;
    return value.w === "agency" || value.w === "platform" ? value.w : null;
  } catch {
    return null;
  }
}

export const GATE_CHECKING = "Se verifică contul";
export const GATE_FAILED_TITLE = "Nu am putut verifica contul";
export const GATE_FAILED_FALLBACK = "Verifică internetul și încearcă din nou.";
export const GATE_RETRY = "Reîncearcă";
export const GATE_LEAVE = "Ieși din cont";

/** The words of the row that passes between the two interfaces: short enough to stand whole on one line, with the full sentence for a screen reader. */
export function switchRow(current: Workspace, agencyName: string | null | undefined): { label: string; said: string } {
  const name = (agencyName ?? "").trim();
  return current === "platform"
    ? { label: "Treci la agenția mea", said: name ? `Treci la agenția mea, ${name}` : "Treci la agenția mea" }
    : { label: "Treci la administrare", said: "Treci la administrare, Platforma Habitoo" };
}
