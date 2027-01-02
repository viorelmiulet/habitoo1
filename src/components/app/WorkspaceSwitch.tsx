import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Building2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import type { CurrentUser } from "@/hooks/use-session";
import { useApplyTheme } from "@/hooks/use-theme";
import { clearAgencyLeadsView } from "@/lib/agency-leads-view";
import { switchWorkspace } from "@/lib/workspace-switch";
import { OFFER_TEXT, otherWorkspace, SWITCH_FAILED, switchRow, WORKSPACE_NAME, type Workspace, type WorkspaceState } from "@/lib/workspace";
import { cn } from "@/lib/utils";

/** Butonul există numai pentru contul cu ambele roluri și niciodată cât se lucrează în contul altcuiva. */
export const canSwitchWorkspace = (user: { workspace?: WorkspaceState | undefined; impersonation?: unknown }) => user.workspace?.dual === true && !user.impersonation;

/** Spațiul sesiunii; fără răspuns de la baza de date este cel al agenției. */
export const spaceOf = (user: { workspace?: WorkspaceState | undefined }): Workspace => (user.workspace?.workspace === "platform" ? "platform" : "agency");

/**
 * Comutarea, pentru oricare dintre butoane. `stay` o face pe loc: pagina cerută se reafișează în spațiul nou,
 * fără întoarcere la pagina de start (folosit când s-a deschis o adresă din celălalt spațiu).
 */
export function useWorkspaceSwitch(options?: { stay?: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const go = async (target: Workspace) => {
    if (busy) return;
    setBusy(true);
    try {
      await switchWorkspace(target, {
        queryClient,
        setSpace: (space) => supabase.rpc("workspace_set", { _workspace: space }),
        forget: clearAgencyLeadsView,
        ...(options?.stay ? {} : { open: (to) => navigate({ to }) }),
      });
    } catch {
      toast.error(SWITCH_FAILED);
    } finally {
      setBusy(false);
    }
  };
  return { go, busy };
}

function SpaceIcon({ space, className }: { space: Workspace; className?: string }) {
  const Icon = space === "platform" ? ShieldCheck : Building2;
  return <Icon className={className} aria-hidden />;
}

/**
 * În antet: în ce spațiu ești și butonul care trece în celălalt. `bar` este varianta pe toată lățimea, pentru ecranele
 * înguste, unde bara de sus nu are loc pentru ea.
 */
export function WorkspaceSwitch({ user, bar = false }: { user: CurrentUser; bar?: boolean }) {
  // Pentru orice alt cont nu se montează nimic, deci nici nu se cere nimic.
  return canSwitchWorkspace(user) ? <SwitchControl user={user} bar={bar} /> : null;
}

function SwitchControl({ user, bar }: { user: CurrentUser; bar: boolean }) {
  const { go, busy } = useWorkspaceSwitch();
  const current = spaceOf(user);
  const row = switchRow(current, user.organization?.name);
  return (
    <div
      data-testid={bar ? "workspace-bar" : "workspace-switch"}
      data-workspace={current}
      className={cn(
        "min-w-0 items-center gap-2 text-sm",
        bar ? "flex justify-between border-b border-border bg-card px-4 py-2 md:hidden" : "hidden rounded-full bg-card py-1 pr-1 pl-4 md:flex",
      )}
    >
      <p className="flex min-w-0 items-center gap-2 font-semibold text-foreground" aria-live="polite">
        <SpaceIcon space={current} className="size-4 shrink-0" />
        <span className="sr-only">Spațiul de lucru: </span>
        <span className="truncate">{WORKSPACE_NAME[current]}</span>
      </p>
      <Button type="button" size="sm" variant="outline" className="min-h-[38px] shrink-0 rounded-full" disabled={busy} aria-label={row.said} onClick={() => void go(otherWorkspace(current))}>
        <ArrowLeftRight aria-hidden /> {row.label}
      </Button>
    </div>
  );
}

/** Rândul din meniul contului, montat numai pentru contul cu ambele roluri. */
export function WorkspaceMenuItem({ user }: { user: CurrentUser }) {
  const { go, busy } = useWorkspaceSwitch();
  const current = spaceOf(user);
  const row = switchRow(current, user.organization?.name);
  return (
    <DropdownMenuItem data-testid="workspace-menu-switch" aria-label={row.said} disabled={busy} onSelect={() => void go(otherWorkspace(current))}>
      <ArrowLeftRight /> {row.label}
    </DropdownMenuItem>
  );
}

/** O adresă din celălalt spațiu: se propune comutarea, pe loc, în locul unei erori sau al unei trimiteri în altă parte. */
export function WorkspaceOffer({ user, target, bare = false }: { user: CurrentUser; target: Workspace; bare?: boolean }) {
  const { go, busy } = useWorkspaceSwitch({ stay: true });
  // Ecranul poate fi primul lucru afișat după deschiderea adresei: tema și butoanele platformei se aplică și aici.
  useApplyTheme();
  const text = OFFER_TEXT[target];
  const row = switchRow(otherWorkspace(target), user.organization?.name);
  return (
    <div data-testid="workspace-offer" data-target={target} className={cn("flex items-center justify-center px-4", bare ? "min-h-screen bg-background" : "min-h-[50vh]")}>
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
        <SpaceIcon space={target} className="mx-auto size-8 text-foreground" />
        <h1 className="text-xl font-semibold text-foreground">{text.title}</h1>
        <p className="text-sm text-muted-foreground">{text.body}</p>
        <Button type="button" className="min-h-[44px] w-full" disabled={busy} aria-label={row.said} onClick={() => void go(target)}>
          <ArrowLeftRight aria-hidden /> {row.label}
        </Button>
      </div>
    </div>
  );
}
