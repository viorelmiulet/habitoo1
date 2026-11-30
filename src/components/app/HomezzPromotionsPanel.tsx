import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { getHomezzPromotions, promoteHomezzListing, stopHomezzListingPromotion } from "@/lib/portals.functions";
import { HOMEZZ_PROMOTION_CONFIRM, formatHomezzDate } from "@/lib/portals/homezz/promotions";

type Chosen = { promotionId: number; label: string };
type Pending =
  | { kind: "promote"; internalId: string; types: Chosen[] }
  | { kind: "stop"; internalId: string; promotionId: number; label: string };
type Outcome = { promotionId: number; label: string; ok: boolean; message: string };

/**
 * Promovările HomeZZ ale anunțului publicat: fiecare tip activ apare cu perioada
 * și „Retrage”; celelalte tipuri au bifă, mereu activă, și „rămase”. Trimiterea
 * cere confirmare, face câte o cerere per tip bifat și nu se reîncearcă automat;
 * limita Habitoo atinsă apare doar în rezultat, pe tipul respectiv.
 */
export function HomezzPromotionsPanel({ organizationId, propertyId }: { organizationId?: string | undefined; propertyId: string }) {
  const qc = useQueryClient();
  const key = ["homezz-promotions", organizationId, propertyId] as const;
  const load = useServerFn(getHomezzPromotions);
  const promoteFn = useServerFn(promoteHomezzListing);
  const stopFn = useServerFn(stopHomezzListingPromotion);
  const state = useQuery({
    queryKey: key,
    // Erorile nu se ascund: cardul arată mesajul exact.
    queryFn: () => load({ data: { ...(organizationId ? { organizationId } : {}), propertyId } }),
    staleTime: 60 * 1000,
    retry: false,
  });
  const [pending, setPending] = useState<Pending | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  // Rezultatul fiecărui tip trimis, pe ofertă: succes sau mesajul exact al HomeZZ.
  const [outcomes, setOutcomes] = useState<Record<string, Outcome[]>>({});
  const base = (internalId: string) => ({ ...(organizationId ? { organizationId } : {}), propertyId, internalId, confirmed: true as const });

  const send = useMutation({
    // Câte o cerere per tip bifat, pe rând; un refuz nu oprește tipurile următoare și nimic nu se retrimite.
    mutationFn: async (p: Extract<Pending, { kind: "promote" }>) => {
      const results: Outcome[] = [];
      for (const t of p.types) {
        try {
          const r = await promoteFn({ data: { ...base(p.internalId), promotionId: t.promotionId } });
          results.push({ ...t, ok: r.ok, message: r.message });
        } catch (e) {
          results.push({ ...t, ok: false, message: e instanceof Error ? e.message : "Promovarea nu a putut fi trimisă." });
        }
      }
      return results;
    },
    onSuccess: (results, p) => {
      setOutcomes((o) => ({ ...o, [p.internalId]: results }));
      setChecked((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith(`${p.internalId}:`))));
      setPending(null);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => { setPending(null); toastError(e); },
  });
  const stop = useMutation({
    mutationFn: (p: Extract<Pending, { kind: "stop" }>) => stopFn({ data: { ...base(p.internalId), promotionId: p.promotionId } }),
    onSuccess: (r) => { (r.ok ? toast.success : toast.error)(r.message); setPending(null); void qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => { setPending(null); toastError(e); },
  });
  const busy = send.isPending || stop.isPending;

  const offers = state.data?.offers ?? [];
  const readError = state.error
    ? `Promovările HomeZZ nu au putut fi citite: ${state.error instanceof Error ? state.error.message : "eroare necunoscută"}`
    : state.data?.error ?? null;
  if (!offers.length && !readError) return null;
  return (
    <div className="pointer-events-auto mt-2 space-y-2" data-homezz-promotions>
      {readError ? <p role="alert" className="break-words text-xs font-medium text-destructive">{readError}</p> : null}
      {offers.map((o) => {
        const prefix = offers.length > 1 ? (o.transaction === "rent" ? "Închiriere: " : "Vânzare: ") : null;
        const activeIds = new Set(o.actives.map((a) => a.promotionId));
        const chosen = o.types.filter((t) => !activeIds.has(t.id) && checked[`${o.internalId}:${t.id}`]).map((t) => ({ promotionId: t.id, label: t.label }));
        const free = o.types.filter((t) => !activeIds.has(t.id));
        return (
          <div key={o.internalId} className="space-y-1.5 text-xs">
            {o.error ? <p role="alert" className="break-words font-medium text-destructive" data-homezz-read-error>{prefix}{o.error}</p> : o.actives.length === 0 ? (
              <p className="text-muted-foreground">{prefix}Fără promovare activă</p>
            ) : prefix ? <p className="text-muted-foreground">{prefix.replace(": ", "")}</p> : null}
            {o.actives.length ? (
              <ul className="space-y-1" data-homezz-active-promotions>
                {o.actives.map((a) => (
                  <li key={a.promotionId} data-homezz-active-promotion={a.promotionId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="min-w-0 break-words font-medium">
                      Activă: {a.label}{a.startDate || a.endDate ? ` (${formatHomezzDate(a.startDate)} – ${formatHomezzDate(a.endDate)})` : ""}
                    </span>
                    <Button type="button" size="compact" variant="outline" className="shrink-0" disabled={busy}
                      onClick={() => setPending({ kind: "stop", internalId: o.internalId, promotionId: a.promotionId, label: a.label })}>
                      {stop.isPending && stop.variables?.internalId === o.internalId && stop.variables.promotionId === a.promotionId ? "Se retrage…" : "Retrage"}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {free.length ? (
              <ul className="space-y-1.5" data-homezz-promotion-types>
                {free.map((t) => {
                  const id = `homezz-promo-${o.internalId}-${t.id}`;
                  return (
                    <li key={t.id} data-homezz-promotion-type={t.id}>
                      <div className="flex min-h-6 items-center gap-2">
                        <Checkbox id={id} disabled={busy}
                          checked={checked[`${o.internalId}:${t.id}`] === true}
                          onCheckedChange={(v) => setChecked((c) => ({ ...c, [`${o.internalId}:${t.id}`]: v === true }))} />
                        <label htmlFor={id} className="min-w-0 font-medium">{t.label}</label>
                        <span className="text-muted-foreground">
                          rămase: Habitoo {t.habitooRemaining === null ? "nelimitat" : t.habitooRemaining} · HomeZZ {t.homezzRemaining === null ? "necunoscut" : t.homezzRemaining}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {free.length ? (
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="compact" variant="outline" disabled={busy || chosen.length === 0}
                  onClick={() => setPending({ kind: "promote", internalId: o.internalId, types: chosen })}>
                  {send.isPending && send.variables?.internalId === o.internalId ? "Se trimite…" : "Trimite promovarea"}
                </Button>
              </div>
            ) : null}
            {outcomes[o.internalId]?.length ? (
              <ul className="space-y-0.5" data-homezz-promotion-results>
                {outcomes[o.internalId]!.map((r) => (
                  <li key={r.promotionId} role={r.ok ? "status" : "alert"} data-homezz-promotion-result={r.promotionId}
                    className={r.ok ? "break-words font-medium text-success" : "break-words font-medium text-destructive"}>
                    {r.label}: {r.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
      <Dialog open={pending !== null} onOpenChange={(v) => { if (!v && !busy) setPending(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pending?.kind === "stop" ? `Retragi promovarea ${pending.label}?` : `Trimiți pe HomeZZ: ${pending?.types.map((t) => t.label).join(", ") ?? ""}?`}
            </DialogTitle>
            <DialogDescription>
              {pending?.kind === "stop"
                ? "Promovarea se retrage de pe anunț pe HomeZZ și redevine disponibilă în pachetul agenției."
                : `${HOMEZZ_PROMOTION_CONFIRM} Se trimite câte o cerere pentru fiecare tip bifat, fără reîncercare automată.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setPending(null)}>Renunță</Button>
            <Button type="button" disabled={busy} onClick={() => { if (pending?.kind === "promote") send.mutate(pending); else if (pending) stop.mutate(pending); }}>Confirmă</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
