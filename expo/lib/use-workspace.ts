import { useStore } from "./store";
import { type Workspace, workspaceOf } from "./workspace";
import { useWorkspaceChoice } from "./workspace-store";

/** The interface the signed-in account is in: the agency's, or the platform administrator's (lib/workspace.ts). */
export function useWorkspace(): Workspace {
  const { profile } = useStore();
  const { choice } = useWorkspaceChoice(profile?.userId);
  return workspaceOf(profile, choice);
}
