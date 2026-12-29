/**
 * PR2 — promovările Storia și OLX ale anunțurilor unui ansamblu (contul de dezvoltator): starea pe fiecare anunț,
 * promovarea unuia sau a mai multora cu pas de verificare, progresul și oprirea. Toate regulile sunt pe server.
 */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { LoadingLines } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { STORIA_PROMO_MAX_UNITS } from "@/lib/portals/storia/promotions";
import {
  getStoriaPromotionRequest, getStoriaPromotionSettings, listStoriaPromotionUnits, previewStoriaPromotion, startStoriaPromotion, stopStoriaPromotion,
} from "@/lib/portals/storia/promotions.functions";
import {
  STORIA_PROMO_PAYMENT_NOTE, STORIA_PROMO_SENT_NOTE, advertsText, groupSkipped, progressSummary, promotionBlock, promotionsText, remainingText,
  startButtonLabel, transactionLabel, typeBlock, type StoriaPromotionUnitView,
} from "@/lib/portals/storia/promotions-view";

const PAGE = 60;
const unitName = (u: StoriaPromotionUnitView) => `${u.reference || u.title} · ${transactionLabel(u.transaction)}`;
const stateTone = (state: string) => (state === "active" ? "success" : state === "error" ? "danger" : state === "expired" ? "warning" : "info");
type Settings = Awaited<ReturnType<typeof getStoriaPromotionSettings>>;

export function DevelopmentPromotions({ developmentId, organizationId }: { developmentId: string; organizationId: string }) {
  const qc = useQueryClient();
  const loadSettings = useServerFn(getStoriaPromotionSettings), loadUnits = useServerFn(listStoriaPromotionUnits);
  const settings = useQuery({ queryKey: ["storia-promotion-settings", organizationId], queryFn: () => loadSettings({ data: { organizationId } }) });
  const units = useQuery({ queryKey: ["storia-promotion-units", developmentId], queryFn: () => loadUnits({ data: { developmentId } }) });
  // Cererea pornită rămâne vizibilă și după schimbarea filei.
  const activeKey = ["storia-promotion-active", developmentId] as const;
  const { data: activeRequest = null } = useQuery({ queryKey: activeKey, queryFn: () => null as string | null, enabled: false, staleTime: Infinity, initialData: null as string | null });
  const [selected, setSelected] = useState<string[]>([]);
  const [dialogUnits, setDialogUnits] = useState<StoriaPromotionUnitView[] | null>(null);
  const [shown, setShown] = useState(PAGE);

  if (settings.isLoading || units.isLoading) return <section className="ds-card p-4"><LoadingLines /></section>;
  if (settings.isError || units.isError || !settings.data || !units.data) {
    return <section className="ds-card p-4"><p role="alert" className="text-sm text-destructive">Promovările nu au putut fi citite. Reîncarcă pagina.</p></section>;
  }
  const view = settings.data, all = units.data.units;
  const byId = new Map(all.map((u) => [u.unitId, u]));
  const blocked = promotionBlock(view);
  const promotable = all.filter((u) => !u.blockedReason);
  const olxExpired = promotable.filter((u) => u.olxExpired);
  const chosen = selected.flatMap((id) => { const u = byId.get(id); return u && !u.blockedReason ? [u] : []; });
  const pick = (list: StoriaPromotionUnitView[]) => {
    if (list.length > STORIA_PROMO_MAX_UNITS) toast.info(`O cerere poate avea cel mult ${STORIA_PROMO_MAX_UNITS} de anunțuri. Au fost alese primele ${STORIA_PROMO_MAX_UNITS}.`);
    setSelected(list.slice(0, STORIA_PROMO_MAX_UNITS).map((u) => u.unitId));
  };
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["storia-promotion-units", developmentId] }); void qc.invalidateQueries({ queryKey: ["storia-promotion-settings"] }); };

  return (
    <section className="space-y-4" data-storia-promotions="development">
      <div className="space-y-1">
        <h2 className="font-display text-lg">Promovări Storia și OLX</h2>
        <p className="text-sm text-muted-foreground">Fiecare rând este un anunț Storia. O unitate de vânzare și de închiriat are două anunțuri și se numără de două ori.</p>
      </div>

      {blocked ? <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm" data-promotion-block>{blocked}</p> : null}
      {activeRequest ? <PromotionProgress requestId={activeRequest} name={(id) => { const u = byId.get(id); return u ? unitName(u) : "Anunț"; }} onChanged={refresh} onClose={() => qc.setQueryData(activeKey, null)} /> : null}

      {all.length === 0 ? <p className="text-sm text-muted-foreground">Ansamblul nu are încă anunțuri pe contul de dezvoltator Storia.</p> : (
        <>
          {!blocked ? (
            <div className="flex flex-wrap items-center gap-2 border-y border-border py-3">
              <Button variant="outline" className="h-11" disabled={promotable.length === 0} onClick={() => pick(promotable)}>Selectează toate publicate ({promotable.length})</Button>
              <Button variant="outline" className="h-11" disabled={olxExpired.length === 0} onClick={() => pick(olxExpired)}>OLX expirat ({olxExpired.length})</Button>
              {selected.length > 0 ? <Button variant="ghost" className="h-11" onClick={() => setSelected([])}>Golește selecția</Button> : null}
              <Button className="h-11" disabled={chosen.length === 0} onClick={() => setDialogUnits(chosen)}>Promovează selectate ({chosen.length})</Button>
            </div>
          ) : null}
          <ul className="space-y-2">
            {all.slice(0, shown).map((u) => (
              <li key={u.unitId} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-md border border-border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center" data-unit={u.unitId}>
                <Checkbox className="mt-1 sm:mt-0" aria-label={`Selectează ${unitName(u)}`} disabled={Boolean(blocked) || Boolean(u.blockedReason)} checked={selected.includes(u.unitId)}
                  onCheckedChange={(v) => setSelected((ids) => (v ? [...new Set([...ids, u.unitId])] : ids.filter((id) => id !== u.unitId)))} />
                <div className="min-w-0 space-y-1">
                  <p className="min-w-0 break-words text-sm font-medium">{u.title || u.reference}</p>
                  <p className="text-xs text-muted-foreground"><span className="font-mono">{u.reference}</span> · {transactionLabel(u.transaction)}</p>
                  {u.blockedReason ? <p className="text-sm text-muted-foreground" data-unit-blocked>{u.blockedReason}</p> : null}
                  {u.promotions.length > 0 ? (
                    <ul className="space-y-1">
                      {u.promotions.map((p) => (
                        <li key={p.code} className="min-w-0 text-sm">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-medium">{p.label}</span>
                            <StatusBadge tone={stateTone(p.state)}>{p.stateLabel}</StatusBadge>
                            {p.expiresAt ? <span className="text-muted-foreground">{p.state === "expired" ? "a expirat la" : "expiră la"} {formatDate(p.expiresAt)}</span> : null}
                          </span>
                          {p.message ? <span className="block break-words text-destructive">Ultima eroare: {p.message}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : !u.blockedReason ? <p className="text-sm text-muted-foreground">Nicio promovare.</p> : null}
                </div>
                {!u.blockedReason && !blocked ? <Button variant="outline" className="col-span-2 h-11 sm:col-span-1" onClick={() => setDialogUnits([u])}>Promovează</Button> : null}
              </li>
            ))}
          </ul>
          {all.length > shown ? <Button variant="outline" className="h-11" onClick={() => setShown((n) => n + PAGE)}>Arată încă {Math.min(PAGE, all.length - shown)}</Button> : null}
        </>
      )}

      {dialogUnits ? (
        <PromotionDialog units={dialogUnits} view={view} organizationId={organizationId} onClose={() => setDialogUnits(null)}
          onStarted={(requestId) => { qc.setQueryData(activeKey, requestId); setDialogUnits(null); setSelected([]); refresh(); }} />
      ) : null}
    </section>
  );
}

type Preview = Awaited<ReturnType<typeof previewStoriaPromotion>>;

/** Alegerea tipului, apoi pasul de verificare; pornirea cere butonul cu numărul și tipul. */
export function PromotionDialog({ units, view, organizationId, onClose, onStarted }: {
  units: StoriaPromotionUnitView[]; view: Settings; organizationId: string; onClose: () => void; onStarted: (requestId: string) => void;
}) {
  const preview = useServerFn(previewStoriaPromotion), start = useServerFn(startStoriaPromotion);
  const types = view.types.filter((t) => t.enabled);
  const [code, setCode] = useState<string | null>(types.length === 1 && !typeBlock(types[0]!, view.canManage, view.contacts) ? types[0]!.code : null);
  const [duration, setDuration] = useState<number | null>(null);
  const [checked, setChecked] = useState<{ preview: Preview; key: string } | null>(null);
  const lock = useRef(false);
  const type = types.find((t) => t.code === code);
  const needsDuration = (type?.durations.length ?? 0) > 1;
  const names = new Map(units.map((u) => [u.unitId, unitName(u)]));

  const verify = useMutation({
    mutationFn: () => preview({ data: { organizationId, unitIds: units.map((u) => u.unitId), code: code!, ...(duration ? { durationDays: duration } : {}) } }),
    // O cheie pe verificare: apăsarea repetată a butonului de pornire nu creează a doua cerere.
    onSuccess: (result) => setChecked({ preview: result, key: crypto.randomUUID() }),
    onError: (e) => toastError(e),
  });
  const starting = useMutation({
    mutationFn: (input: { preview: Preview; key: string }) => start({
      data: { organizationId, unitIds: units.map((u) => u.unitId), code: input.preview.code, ...(input.preview.durationDays ? { durationDays: input.preview.durationDays } : {}), key: input.key },
    }),
    onSuccess: (result, input) => {
      if (result.total !== input.preview.total) toast.info(`Între timp s-a schimbat starea unor anunțuri: au pornit ${promotionsText(result.total)}.`);
      else toast.success(`Au pornit ${promotionsText(result.total)} ${input.preview.label}.`);
      onStarted(result.requestId);
    },
    onError: (e) => { lock.current = false; toastError(e); },
  });
  const press = () => {
    if (lock.current || !checked || checked.preview.blocked || checked.preview.total < 1) return;
    lock.current = true;
    starting.mutate(checked);
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !starting.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{checked ? "Verifică înainte de a promova" : "Promovează pe Storia"}</DialogTitle>
          <DialogDescription>{advertsText(units.length)} {units.length === 1 ? "ales" : "alese"}{units.length === 1 ? `: ${unitName(units[0]!)}` : ""}.</DialogDescription>
        </DialogHeader>

        {!checked ? (
          <div className="space-y-4">
            {types.length === 0 ? <p className="text-sm">Niciun tip de promovare nu este disponibil.</p> : (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Tipul promovării</legend>
                {types.map((t) => {
                  const reason = typeBlock(t, view.canManage, view.contacts);
                  return (
                    <label key={t.code} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-md border p-3 ${code === t.code ? "border-primary" : "border-border"} ${reason ? "opacity-70" : "cursor-pointer"}`}>
                      <input type="radio" name="storia-promotion-type" className="mt-1 size-4 accent-primary" disabled={Boolean(reason)} checked={code === t.code}
                        onChange={() => { setCode(t.code); setDuration(null); }} aria-label={t.label} />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium">{t.label}</span>
                        <span className="block text-sm text-muted-foreground">{reason ?? `Rămase: ${remainingText(t.remaining)}`}</span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {needsDuration && type ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Durata</legend>
                <div className="flex flex-wrap gap-2">
                  {type.durations.map((d) => <Button key={d} type="button" variant={duration === d ? "default" : "outline"} className="h-11" aria-pressed={duration === d} onClick={() => setDuration(d)}>{d} zile</Button>)}
                </div>
              </fieldset>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="h-11" onClick={onClose}>Renunță</Button>
              <Button className="h-11" disabled={!code || (needsDuration && !duration) || verify.isPending} onClick={() => verify.mutate()}>{verify.isPending ? "Se verifică…" : "Continuă la verificare"}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4" data-promotion-check>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm">
              <dt>Tip</dt><dd className="text-right font-medium">{checked.preview.label}{checked.preview.durationDays ? ` · ${checked.preview.durationDays} zile` : ""}</dd>
              <dt>Se promovează</dt><dd className="text-right font-medium" data-check-total>{advertsText(checked.preview.total)}</dd>
              <dt>Se sar</dt><dd className="text-right font-medium" data-check-skipped>{advertsText(checked.preview.skipped.length)}</dd>
              <dt>Promovări {checked.preview.label} rămase după</dt><dd className="text-right font-medium" data-check-remaining>{remainingText(checked.preview.remainingAfter)}</dd>
            </dl>
            {checked.preview.skipped.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Anunțuri sărite</p>
                <ul className="space-y-2 text-sm">
                  {groupSkipped(checked.preview.skipped).map((g) => (
                    <li key={g.reason} className="rounded-md border border-border p-2">
                      <p>{g.reason} ({g.unitIds.length})</p>
                      <p className="break-words text-muted-foreground">{g.unitIds.slice(0, 8).map((id) => names.get(id) ?? "Anunț").join(", ")}{g.unitIds.length > 8 ? ` și încă ${g.unitIds.length - 8}` : ""}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {checked.preview.blocked ? <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{checked.preview.blocked}</p> : null}
            {!checked.preview.blocked && checked.preview.total === 0 ? <p role="status" className="text-sm">Niciun anunț ales nu se poate promova acum.</p> : null}
            <p className="rounded-md bg-muted/50 p-3 text-sm">{STORIA_PROMO_PAYMENT_NOTE}</p>
            <p className="text-sm text-muted-foreground">{STORIA_PROMO_SENT_NOTE}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="h-11" disabled={starting.isPending} onClick={() => setChecked(null)}>Înapoi</Button>
              <Button className="h-auto min-h-11 whitespace-normal" disabled={Boolean(checked.preview.blocked) || checked.preview.total < 1 || starting.isPending} onClick={press}>
                {startButtonLabel(checked.preview.total, checked.preview.label)}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Progresul unei cereri: câte au reușit, câte au eșuat și de ce, și oprirea celor nepornite. */
export function PromotionProgress({ requestId, name, onChanged, onClose }: { requestId: string; name: (unitId: string) => string; onChanged: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const load = useServerFn(getStoriaPromotionRequest), stop = useServerFn(stopStoriaPromotion);
  const key = ["storia-promotion-request", requestId] as const;
  const seenDone = useRef(false), stopSent = useRef(false);
  const request = useQuery({
    queryKey: key, queryFn: () => load({ data: { requestId } }),
    refetchInterval: (q) => (q.state.data && q.state.data.finishedAt ? false : 3000),
  });
  const stopping = useMutation({
    mutationFn: () => stop({ data: { requestId } }),
    onSuccess: (result) => { toast.success(result.cancelled > 0 ? `${advertsText(result.cancelled)} nu au mai fost trimise.` : "Nu mai era nimic de oprit."); void qc.invalidateQueries({ queryKey: key }); onChanged(); },
    onError: (e) => { stopSent.current = false; toastError(e); },
  });
  if (!request.data) return request.isError ? <p role="alert" className="text-sm text-destructive">Starea promovării nu a putut fi citită.</p> : <LoadingLines />;
  const p = request.data, s = progressSummary(p);
  if (!s.running && !seenDone.current) { seenDone.current = true; queueMicrotask(onChanged); }
  return (
    <div className="space-y-3 rounded-md border border-border p-3" data-promotion-progress role="status">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <p className="min-w-0 break-words text-sm font-medium">{p.label}: {s.headline}</p>
        {!s.running ? <Button variant="ghost" className="h-11" onClick={onClose}>Închide</Button> : null}
      </div>
      <Progress value={s.percent} aria-label="Progresul promovării" />
      <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <li>Reușite: <span className="font-medium" data-progress-ok>{s.succeeded}</span></li>
        <li>Eșuate: <span className="font-medium" data-progress-failed>{s.failed}</span></li>
        <li>Netrimise: <span className="font-medium" data-progress-not-sent>{s.notSent}</span></li>
        <li>În așteptare: <span className="font-medium" data-progress-waiting>{p.waiting}</span></li>
      </ul>
      {s.succeeded > s.confirmed ? <p className="text-sm text-muted-foreground">{s.confirmed} din {s.succeeded} sunt deja confirmate de Storia; restul apar ca active după confirmare.</p> : null}
      {p.stopReason && p.status === "stopped" ? <p className="break-words text-sm">{p.stopReason}</p> : null}
      {s.reasons.length > 0 ? (
        <ul className="space-y-2 text-sm">
          {s.reasons.map((g) => (
            <li key={g.reason} className="rounded-md border border-border p-2">
              <p className="break-words">{g.reason} ({g.unitIds.length})</p>
              <p className="break-words text-muted-foreground">{g.unitIds.slice(0, 8).map(name).join(", ")}{g.unitIds.length > 8 ? ` și încă ${g.unitIds.length - 8}` : ""}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {s.running ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" className="h-11" disabled={!s.canStop || stopping.isPending || stopping.isSuccess} onClick={() => { if (stopSent.current) return; stopSent.current = true; stopping.mutate(); }}>Oprește</Button>
          <span className="min-w-0 text-sm text-muted-foreground">Se opresc numai anunțurile nepornite. {STORIA_PROMO_SENT_NOTE}</span>
        </div>
      ) : null}
    </div>
  );
}
