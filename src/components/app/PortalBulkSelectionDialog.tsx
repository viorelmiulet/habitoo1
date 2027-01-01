import { useEffect, useMemo, useState } from "react";
import { ContactBlockNotice } from "@/components/app/ContactBlockNotice";
import { Check } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PortalLogoStack } from "@/components/app/PortalLogo";
import { PortalSearchEmpty, PortalSearchField, usePortalSearch } from "@/components/app/PortalSearch";
import { selectAllLabel, tickedPortalsLabel } from "@/lib/portals/portal-search";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toastError } from "@/lib/errors";
import { toast } from "@/components/ui/sonner";
import { getPortalBulkOverview, getPortalBulkSelectionState, startPortalBulkSelection } from "@/lib/portals/bulk.functions";
import { cn } from "@/lib/utils";

export const BULK_STATE_LOADING = "Se încarcă starea anunțurilor…";
export const BULK_STATE_ERROR = "Starea anunțurilor pe portaluri nu a putut fi citită. Nu am schimbat nimic.";

/**
 * PB1: fereastra nu mai ghicește starea din rândurile listei. Numerele vin de la server, din citirea completă;
 * cât se încarcă sau la eroare nu se afirmă nimic („deja retrase”, „nepublicate”) și „Aplică” rămâne oprit.
 * La „Aplică” pleacă anunțurile și portalurile bifate, iar serverul recitește starea și hotărăște.
 */
export function PortalBulkSelectionDialog({ mode, propertyIds, isAdmin = false, organizationId, onClose, onStarted }: {
  isAdmin?: boolean;
  mode: "publish" | "withdraw" | null;
  propertyIds: string[];
  organizationId?: string;
  onClose: () => void;
  onStarted: (jobIds: string[]) => void;
}) {
  const enabled = mode === "publish";
  const loadOverview = useServerFn(getPortalBulkOverview);
  const loadState = useServerFn(getPortalBulkSelectionState);
  const startJob = useServerFn(startPortalBulkSelection);
  const [selectedPortals, setSelectedPortals] = useState<Record<string, boolean>>({});
  const [promotions, setPromotions] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!mode) {
      setSelectedPortals({});
      setPromotions({});
    }
  }, [mode]);
  const ids = useMemo(() => [...propertyIds].sort(), [propertyIds]);
  const overview = useQuery({ queryKey: ["portal-bulk-overview", organizationId], enabled: Boolean(mode && organizationId), queryFn: () => loadOverview({ data: { organizationId } }) });
  // Mereu proaspătă la deschidere: o stare ținută minte nu hotărăște o retragere.
  const state = useQuery({
    queryKey: ["portal-bulk-selection-state", organizationId, mode, ids],
    enabled: Boolean(mode && ids.length > 0),
    staleTime: 0, gcTime: 0, retry: false,
    queryFn: () => loadState({ data: { organizationId, propertyIds: ids, enabled } }),
  });
  const failed = overview.isError || state.isError;
  const current = !failed && !state.isFetching ? state.data : undefined;
  const ready = overview.data !== undefined && current !== undefined;
  const portals = overview.data ?? [];
  const blocked = current?.blocked ?? { count: 0, messages: [] as string[] };
  const previews = useMemo(() => portals.map((portal) => {
    // Un portal fără stare de la server rămâne necunoscut: nu se poate bifa și nu primește niciun număr.
    const known = current?.portals[portal.portalId];
    const change = known?.change ?? 0;
    return {
      ...portal,
      known: known !== undefined,
      pending: known?.pending ?? 0,
      ineligible: known?.ineligible ?? { total: 0, text: "" },
      preview: { changed: change, skipped: known?.already ?? 0, before: portal.used, after: Math.max(0, portal.used + change * (enabled ? 1 : -1)) },
    };
  }), [portals, current, enabled]);
  // CP1: căutarea ascunde doar rândurile; portalurile bifate rămân bifate și pleacă la „Aplică”.
  const search = usePortalSearch(previews, (portal) => ({ id: portal.portalId, name: portal.name }), { active: mode !== null });
  const selectable = search.visible.filter((portal) => portal.configured && portal.known);
  const chosen = previews.filter((portal) => selectedPortals[portal.portalId] && portal.configured && portal.known);
  const exceeded = chosen.find((portal) => portal.limit !== null && portal.preview.after > portal.limit);
  const changed = chosen.reduce((sum, portal) => sum + portal.preview.changed, 0);
  const mutation = useMutation({
    mutationFn: () => startJob({ data: {
      organizationId, propertyIds: ids, enabled,
      portals: chosen.map((portal) => ({ portalId: portal.portalId, promoted: enabled && portal.promotionFlag ? Boolean(promotions[portal.portalId]) : false })),
    } }),
    onSuccess: (result) => {
      if (result.jobIds.length === 0) {
        // Serverul a recitit starea și nu a găsit nimic de schimbat: spus, nu ascuns.
        toast.info(result.pending > 0 ? "Cererea este deja în lucru pentru aceste anunțuri." : enabled ? "Anunțurile sunt deja publicate pe portalurile alese." : "Anunțurile sunt deja retrase de pe portalurile alese.");
        void state.refetch();
        return;
      }
      onStarted(result.jobIds);
      onClose();
    },
    onError: (error: Error) => toastError(error),
  });
  return <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}><DialogContent className="max-w-2xl rounded-[18px] bg-card"><DialogHeader><DialogTitle className="font-display">{enabled ? "Publică pe portaluri" : "Retrage de pe portaluri"}</DialogTitle><DialogDescription>Alege portalurile pentru cele {propertyIds.length} anunțuri selectate.</DialogDescription></DialogHeader>
    {failed ? <div role="alert" data-bulk-state="error" className="rounded-2xl border border-destructive bg-destructive/5 p-3 text-sm"><p>{BULK_STATE_ERROR}</p><Button type="button" variant="outline" size="sm" className="mt-2 h-9" onClick={() => { void overview.refetch(); void state.refetch(); }}>Reîncearcă</Button></div>
      : !ready ? <p role="status" data-bulk-state="loading" className="rounded-2xl border border-border p-3 text-sm text-muted-foreground">{BULK_STATE_LOADING}</p> : null}
    {ready ? <PortalSearchField {...search.field} /> : null}
    {ready && previews.length > 0 ? <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><Button type="button" variant="outline" size="sm" className="h-9" disabled={selectable.length === 0 || selectable.every((portal) => selectedPortals[portal.portalId])} onClick={() => setSelectedPortals((current) => ({ ...current, ...Object.fromEntries(selectable.map((portal) => [portal.portalId, true])) }))}>{selectAllLabel(search.searching, selectable.length)}</Button><span data-ticked-portals className="text-muted-foreground" aria-live="polite">{tickedPortalsLabel(chosen.length)}</span></div> : null}
    {ready && search.empty ? <PortalSearchEmpty onReset={search.clear} /> : null}
    <div className="max-h-[55vh] space-y-3 overflow-auto" hidden={!ready || search.empty}>{(ready ? search.visible : []).map((portal) => { const checked = Boolean(selectedPortals[portal.portalId]); return <section key={portal.portalId} className={cn("rounded-2xl border border-border p-3", (!portal.configured || !portal.known) && "opacity-55")}><div className="flex items-center gap-3"><Button type="button" variant="ghost" disabled={!portal.configured || !portal.known} aria-label={`Selectează ${portal.name}`} aria-pressed={checked} onClick={() => setSelectedPortals((current) => ({ ...current, [portal.portalId]: !checked }))} className={cn("size-[26px] min-h-0 rounded-lg border p-0", checked ? "border-sidebar bg-sidebar text-sidebar-foreground" : "border-border")}>{checked ? <Check className="size-4" /> : null}</Button><PortalLogoStack portalId={portal.portalId} name={portal.name} size={30} className="rounded-lg border border-border bg-card p-1" /><div className="min-w-0 flex-1"><strong>{portal.name}</strong>{!portal.configured ? <p className="text-xs text-muted-foreground">Neconfigurat</p> : !portal.known ? <p className="text-xs text-muted-foreground">Stare necunoscută</p> : checked ? <><p className="text-sm">{portal.preview.changed} {enabled ? "se publică" : "se retrag"}{portal.preview.skipped ? ` · ${portal.preview.skipped} sunt deja ${enabled ? "publicate" : "retrase"}` : ""}{portal.pending ? ` · ${portal.pending} sunt deja în lucru` : ""}</p>{portal.ineligible.total > 0 ? <p className="text-xs text-muted-foreground">{portal.ineligible.total} {portal.ineligible.total === 1 ? "nu este eligibil" : "nu sunt eligibile"} și {portal.ineligible.total === 1 ? "se omite" : "se omit"}: {portal.ineligible.text}</p> : null}{portal.limit !== null ? <p className={cn("text-xs text-muted-foreground", portal.preview.after > portal.limit && "text-destructive")}>Locuri: {portal.preview.before} → {portal.preview.after} din {portal.limit}</p> : null}</> : null}</div></div>{enabled && checked && portal.promotionFlag ? <Button type="button" variant="ghost" aria-pressed={Boolean(promotions[portal.portalId])} onClick={() => setPromotions((current) => ({ ...current, [portal.portalId]: !current[portal.portalId] }))} className={cn("mt-3 h-7 rounded-full border border-border px-3 text-xs", promotions[portal.portalId] && "bg-sidebar text-sidebar-primary")}>{promotions[portal.portalId] ? "★ și promovează" : "☆ și promovează"}</Button> : null}</section>; })}</div>
    {blocked.count ? <div className="rounded-2xl border border-destructive bg-destructive/5 p-3"><p className="text-sm font-semibold">{blocked.count} anunțuri nu pot fi publicate:</p>{blocked.messages.map((message) => <ContactBlockNotice key={message} message={message} isAdmin={isAdmin} className="mt-1" />)}</div> : null}
    {!enabled ? <p className="rounded-2xl border border-destructive bg-destructive/5 p-3 text-sm">Retragerea scoate anunțul de pe portal. Dacă îl publici din nou, poate primi un anunț nou pe portal, cu alt link.</p> : null}
    {exceeded ? <p className="text-sm font-semibold text-destructive">Depășești limita de locuri pe {exceeded.name}.</p> : null}<DialogFooter><Button variant="outline" onClick={onClose}>Înapoi</Button><Button disabled={!ready || changed === 0 || Boolean(exceeded) || mutation.isPending} onClick={() => mutation.mutate()}>{ready ? `Aplică ${changed} modificări` : "Aplică"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}