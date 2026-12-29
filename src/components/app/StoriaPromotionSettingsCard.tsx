/**
 * PR2 — setările de promovare pe contul de dezvoltator Storia (unitățile din ansambluri), numai pentru administrator:
 * pornirea pentru agenți, tipurile permise, totalul agenției și numerele pe agent, cu ce s-a folosit și ce a rămas.
 * Regulile sunt pe server; aici se arată și se trimit numai modificările.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { LoadingLines } from "@/components/app/LoadingState";
import { StatusBadge } from "@/components/app/StatusBadge";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { toastError } from "@/lib/errors";
import { getStoriaPromotionSettings, resetStoriaPromotionUsage, saveStoriaPromotionSettings } from "@/lib/portals/storia/promotions.functions";
import { STORIA_PROMO_UNLIMITED, STORIA_PROMO_UNLIMITED_HINT, STORIA_PROMO_ZERO_HINT, accountBlock, parseCount, remainingText, resetUsageText } from "@/lib/portals/storia/promotions-view";

const text = (v: number | null | undefined) => (v == null ? "" : String(v));
const digits = (v: string) => v.replace(/\D/g, "").slice(0, 6);

export function StoriaPromotionSettingsCard({ organizationId }: { organizationId?: string | undefined }) {
  const qc = useQueryClient();
  const key = ["storia-promotion-settings", organizationId ?? "self"] as const;
  const load = useServerFn(getStoriaPromotionSettings), save = useServerFn(saveStoriaPromotionSettings), reset = useServerFn(resetStoriaPromotionUsage);
  const org = organizationId ? { organizationId } : {};
  const view = useQuery({ queryKey: key, queryFn: () => load({ data: org }) });
  const [agentsOn, setAgentsOn] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [totals, setTotals] = useState<Record<string, string>>({});
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [resetTarget, setResetTarget] = useState<{ userId: string; code: string } | null>(null);
  const data = view.data;

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["storia-promotion-settings"] }); };
  const saving = useMutation({
    mutationFn: () => save({
      data: {
        ...org, agentsCanPromote: agentsOn ?? data!.agentsCanPromote,
        types: data!.types.filter((t) => t.code in enabled || t.code in totals)
          .map((t) => ({ code: t.code, enabled: enabled[t.code] ?? t.enabled, agencyTotal: t.code in totals ? parseCount(totals[t.code] ?? "") : (t.agencyTotal ?? null) })),
        allocations: Object.entries(amounts).map(([cell, value]) => {
          const [userId = "", code = ""] = cell.split(":");
          return { userId, code, amount: parseCount(value) };
        }),
      },
    }),
    onSuccess: () => { toast.success("Setările de promovare au fost salvate."); setAgentsOn(null); setEnabled({}); setTotals({}); setAmounts({}); refresh(); },
    onError: (e) => toastError(e),
  });
  const resetting = useMutation({
    mutationFn: (target: { userId: string; code: string }) => reset({ data: { ...org, ...target } }),
    onSuccess: () => { toast.success("Promovările folosite au fost resetate."); setResetTarget(null); refresh(); },
    onError: (e) => toastError(e),
  });

  if (view.isLoading) return <section className="ds-card p-4"><LoadingLines /></section>;
  if (view.isError) return <section className="ds-card p-4"><p role="alert" className="text-sm text-destructive">Setările de promovare nu au putut fi citite. Reîncarcă pagina.</p></section>;
  if (!data || !data.canManage) return null;

  const title = <h3 className="font-display text-base">Promovări Storia și OLX pentru unitățile din ansambluri</h3>;
  const missing = accountBlock(data);
  if (missing) {
    return (
      <section className="ds-card space-y-2 p-4" data-storia-promotions="blocked">
        {title}
        <p role="status" className="text-sm">{missing}</p>
        <p className="text-sm text-muted-foreground">Setările de promovare apar după ce contul de dezvoltator este conectat și are dreptul de promovare.</p>
      </section>
    );
  }

  const isEnabled = (code: string, saved: boolean) => enabled[code] ?? saved;
  const shownTypes = data.types.filter((t) => isEnabled(t.code, t.enabled));
  const changed = agentsOn !== null || Object.keys(enabled).length + Object.keys(totals).length + Object.keys(amounts).length > 0;
  const target = resetTarget ? {
    agent: data.agents.find((a) => a.userId === resetTarget.userId), type: data.types.find((t) => t.code === resetTarget.code),
  } : null;

  return (
    <section className="ds-card space-y-5 p-4" data-storia-promotions="settings">
      <div className="space-y-1">
        {title}
        <p className="text-sm text-muted-foreground">Promovările se plătesc din contul Storia al agenției. Aici alegi cine poate promova din Habitoo și câte promovări poate folosi.</p>
      </div>

      <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-medium">Agenții pot promova din Habitoo</span>
          <span className="block text-sm text-muted-foreground">Oprit: numai administratorul poate promova. Pornit: fiecare agent promovează unitățile lui, în limita numerelor de mai jos.</span>
        </span>
        <Switch aria-label="Agenții pot promova din Habitoo" checked={agentsOn ?? data.agentsCanPromote} onCheckedChange={(v) => setAgentsOn(v === data.agentsCanPromote ? null : v)} />
      </label>

      <div className="space-y-3">
        <h4 className="text-sm font-semibold">Tipuri permise și totalul agenției</h4>
        {data.typesStale ? <p role="status" className="text-sm text-muted-foreground">Lista promovărilor nu a putut fi citită acum de la Storia. Tipurile noi se pot permite după ce lista este citită din nou.</p> : null}
        {data.types.length === 0 ? <p className="text-sm text-muted-foreground">Storia nu a trimis încă niciun tip de promovare pentru acest cont.</p> : null}
        <ul className="space-y-3">
          {data.types.map((t) => {
            const on = isEnabled(t.code, t.enabled);
            const total = t.code in totals ? parseCount(totals[t.code] ?? "") : (t.agencyTotal ?? null);
            const used = t.agencyUsed ?? 0;
            return (
              <li key={t.code} className="space-y-2 rounded-md border border-border p-3">
                <label className="flex min-w-0 items-center gap-2">
                  <Checkbox aria-label={`Permite ${t.label}`} checked={on} disabled={!t.available && !on}
                    onCheckedChange={(v) => setEnabled((d) => { const next = { ...d }; if ((v === true) === t.enabled) delete next[t.code]; else next[t.code] = v === true; return next; })} />
                  <span className="min-w-0 break-words text-sm font-medium">{t.label}</span>
                  {!t.available ? <StatusBadge tone="warning">Nu mai este la Storia</StatusBadge> : null}
                </label>
                {on ? (
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-center">
                    <div className="space-y-1">
                      <label htmlFor={`storia-total-${t.code}`} className="block text-xs text-muted-foreground">Total pe agenție</label>
                      <Input id={`storia-total-${t.code}`} className="h-11" inputMode="numeric" placeholder={STORIA_PROMO_UNLIMITED} aria-label={`Total pe agenție – ${t.label}`}
                        value={totals[t.code] ?? text(t.agencyTotal)}
                        onChange={(e) => { const v = digits(e.target.value); setTotals((d) => { const next = { ...d }; if (v === text(t.agencyTotal)) delete next[t.code]; else next[t.code] = v; return next; }); }} />
                    </div>
                    <p className="text-sm text-muted-foreground" data-agency-usage={t.code}>
                      {total === null ? `${STORIA_PROMO_UNLIMITED_HINT} ` : ""}Folosite: {used} · Rămase: {total === null ? STORIA_PROMO_UNLIMITED : Math.max(total - used, 0)}
                    </p>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {shownTypes.length > 0 ? (
        <div className="space-y-3">
          <h4 className="text-sm font-semibold">Numere pe agent</h4>
          <p className="text-sm text-muted-foreground">{STORIA_PROMO_UNLIMITED_HINT} {STORIA_PROMO_ZERO_HINT}</p>
          <ul className="space-y-3">
            {data.agents.map((a) => (
              <li key={a.userId} className="space-y-2 rounded-md border border-border p-3" data-agent={a.userId}>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 break-words text-sm font-medium">{a.name}</span>
                  {a.isAdmin ? <StatusBadge tone="info">Administrator</StatusBadge> : null}
                </div>
                {a.isAdmin ? <p className="text-xs text-muted-foreground">Administratorul respectă numai totalul agenției.</p> : null}
                <ul className="space-y-2">
                  {shownTypes.map((t) => {
                    const cell = a.cells[t.code] ?? { amount: null, used: 0 };
                    const id = `${a.userId}:${t.code}`;
                    const amount = id in amounts ? parseCount(amounts[id] ?? "") : cell.amount;
                    return (
                      <li key={t.code} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)_auto] sm:items-center">
                        <span className="min-w-0 break-words text-sm">{t.label}</span>
                        {a.isAdmin ? <span className="text-sm text-muted-foreground">—</span> : (
                          <Input className="h-11" inputMode="numeric" placeholder={STORIA_PROMO_UNLIMITED} aria-label={`${a.name} – ${t.label}`}
                            value={amounts[id] ?? text(cell.amount)}
                            onChange={(e) => { const v = digits(e.target.value); setAmounts((d) => { const next = { ...d }; if (v === text(cell.amount)) delete next[id]; else next[id] = v; return next; }); }} />
                        )}
                        <span className="text-sm text-muted-foreground" data-agent-usage={id}>
                          Folosite: {cell.used} · Rămase: {a.isAdmin ? "din totalul agenției" : remainingText(amount === null ? null : Math.max(amount - cell.used, 0))}
                        </span>
                        {cell.used > 0 ? <Button variant="outline" className="h-11" onClick={() => setResetTarget({ userId: a.userId, code: t.code })}>Resetează</Button> : <span className="hidden sm:block" />}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button className="h-11" disabled={!changed || saving.isPending} onClick={() => saving.mutate()}>{saving.isPending ? "Se salvează…" : "Salvează setările de promovare"}</Button>
        {changed ? <span className="text-sm text-muted-foreground">Ai modificări nesalvate.</span> : null}
      </div>

      <AlertDialog open={resetTarget !== null} onOpenChange={(open) => { if (!open && !resetting.isPending) setResetTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resetezi promovările folosite?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {target?.agent && target.type ? resetUsageText({
                  name: target.agent.name, label: target.type.label, used: target.agent.cells[target.type.code]?.used ?? 0,
                  amount: target.agent.isAdmin ? null : (target.agent.cells[target.type.code]?.amount ?? null),
                  agencyUsed: target.type.agencyUsed ?? 0, agencyTotal: target.type.agencyTotal ?? null,
                }).map((line) => <p key={line}>{line}</p>) : null}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resetting.isPending}>Renunță</AlertDialogCancel>
            <AlertDialogAction disabled={resetting.isPending} onClick={(e) => { e.preventDefault(); if (resetTarget && !resetting.isPending) resetting.mutate(resetTarget); }}>Resetează</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
