import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { AgencyLeadsView } from "@/hooks/use-agency-leads-view";

/** LV1 — comutatorul „Lead-urile agenției”; apare doar celor care pot vedea lead-urile altor agenți. */
export function AgencyLeadsSwitch({ view, className }: { view: Pick<AgencyLeadsView, "canToggle" | "showAgency" | "setShowAgency">; className?: string }) {
  if (!view.canToggle) return null;
  return (
    <label className={cn("inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-sm font-medium sm:min-h-8", className)}>
      <Switch checked={view.showAgency} onCheckedChange={view.setShowAgency} aria-label="Lead-urile agenției" />
      <span aria-hidden>Lead-urile agenției</span>
    </label>
  );
}
