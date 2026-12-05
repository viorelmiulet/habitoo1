/**
 * Limitele de promovări ale agenției pe un portal: totalul agenției și
 * alocarea pe agent, pe tip, într-un singur tabel cu un singur „Salvează”.
 * Câmp gol = nelimitat. Mesajul portalului (ex. HomeZZ) rămâne lângă agent.
 */
import { LoadingLines } from "@/components/app/LoadingState";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { getPortalDefinition } from "@/lib/portals/registry";
import { promotionLimitTypes, validatePromotionLimits, type PromotionLimitsView } from "@/lib/portals/promotions/limits";
import { getPortalPromotionLimits, savePortalPromotionLimits } from "@/lib/portals/promotions/promotion-limits.functions";

/** Portalul are tabel de promovări (Storia nu; Imobiliare.ro are cardul lui). */
export function portalHasPromotionLimits(portalId: string): boolean {
  return promotionLimitTypes(getPortalDefinition(portalId)).length > 0;
}

const TOTAL = "total";
const cellKey = (row: string, type: string) => `${row}:${type}`;
const text = (v: number | null) => (v === null ? "" : String(v));
const parse = (v: string): number | null => (v.trim() === "" ? null : Number(v));

export function PortalPromotionLimitsCard({ portalId, organizationId }: { portalId: string; organizationId?: string | undefined }) {
  const qc = useQueryClient();
  const key = ["portal-promotion-limits", portalId, organizationId ?? "self"] as const;
  const load = useServerFn(getPortalPromotionLimits);
  const save = useServerFn(savePortalPromotionLimits);
  const view = useQuery({ queryKey: key, queryFn: () => load({ data: { portalKey: portalId, ...(organizationId ? { organizationId } : {}) } }) });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [portalErrors, setPortalErrors] = useState<Record<string, string>>({});
  const data: PromotionLimitsView | undefined = view.data;

  const value = (row: string, type: string, saved: number | null) => draft[cellKey(row, type)] ?? text(saved);
  const values = useMemo(() => {
    if (!data) return null;
    return {
      totals: Object.fromEntries(data.types.map((t) => [t.key, parse(draft[cellKey(TOTAL, t.key)] ?? text(t.total))])),
      agents: data.agents.map((a) => ({
        userId: a.userId, name: a.name,
        values: Object.fromEntries(data.types.map((t) => [t.key, parse(draft[cellKey(a.userId, t.key)] ?? text(a.cells[t.key]?.allocated ?? null))])),
      })),
    };
  }, [data, draft]);
  const errors = data && values
    ? validatePromotionLimits({ types: data.types, totals: values.totals, contract: Object.fromEntries(data.types.map((t) => [t.key, t.contract])), agents: values.agents })
    : [];
  const changed = Object.keys(draft).length > 0;

  const mutation = useMutation({
    mutationFn: () => save({
      data: {
        portalKey: portalId, ...(organizationId ? { organizationId } : {}),
        totals: values!.totals, agents: values!.agents.map((a) => ({ userId: a.userId, values: a.values })),
      },
    }),
    onMutate: () => setPortalErrors({}),
    onSuccess: (result) => {
      setPortalErrors(Object.fromEntries(result.portalErrors.map((e) => [e.userId, e.message])));
      if (result.portalErrors.length) toast.warning("Limitele au fost salvate în Habitoo, dar portalul nu a confirmat toate alocările.");
      else toast.success("Limitele de promovări au fost salvate.");
      setDraft({});
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["portal-promotion-summary"] });
      if (portalId === "homezz") void qc.invalidateQueries({ queryKey: ["homezz-agents"] });
    },
    onError: toastError,
  });

  const input = (row: string, type: string, saved: number | null, label: string) => (
    <Input
      className="h-8 w-20" inputMode="numeric" placeholder="nelimitat" aria-label={label}
      value={value(row, type, saved)}
      onChange={(e) => {
        const next = e.target.value.replace(/\D/g, "");
        setDraft((d) => {
          const rest = Object.fromEntries(Object.entries(d).filter(([k]) => k !== cellKey(row, type)));
          return next === text(saved) ? rest : { ...rest, [cellKey(row, type)]: next };
        });
      }}
    />
  );

  return (
    <section className="space-y-2" data-portal-promotion-limits={portalId}>
      <div>
        <h3 className="text-sm font-semibold">Promovări</h3>
        <p className="text-xs text-muted-foreground">
          Totalul agenției și numărul de promovări al fiecărui agent, pe tip. Câmp gol = nelimitat.
        </p>
      </div>
      {view.isLoading ? <LoadingLines /> : null}
      {view.error ? <p role="alert" className="text-sm text-destructive">{view.error.message}</p> : null}
      {data ? (
        <>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">&nbsp;</th>
                  {data.types.map((t) => <th key={t.key} className="px-3 py-2 font-medium">{t.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr data-promotion-agency-row className="bg-muted/20 align-top">
                  <th scope="row" className="px-3 py-2 text-left font-semibold">Total agenție</th>
                  {data.types.map((t) => (
                    <td key={t.key} className="px-3 py-2">
                      {input(TOTAL, t.key, t.total, `Total agenție ${t.label}`)}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t.contract !== null ? <span data-promotion-contract={t.key}>Contract portal: {t.contract} · </span> : null}
                        {t.used} folosite
                      </p>
                    </td>
                  ))}
                </tr>
                {data.agents.map((a) => (
                  <tr key={a.userId} data-promotion-agent-row={a.userId} className="align-top">
                    <th scope="row" className="max-w-56 px-3 py-2 text-left font-medium">
                      <span className="break-words">{a.name}</span>
                      {portalErrors[a.userId] ? (
                        <p role="alert" className="mt-1 break-words text-xs font-medium text-destructive" data-promotion-portal-error>{portalErrors[a.userId]}</p>
                      ) : null}
                    </th>
                    {data.types.map((t) => {
                      const cell = a.cells[t.key] ?? { allocated: null, used: 0, remaining: null };
                      return (
                        <td key={t.key} className="px-3 py-2">
                          {input(a.userId, t.key, cell.allocated, `${a.name} ${t.label}`)}
                          <p className="mt-1 text-xs text-muted-foreground">
                            {cell.used} folosite / {cell.remaining === null ? "nelimitat" : `${cell.remaining} rămase`}
                          </p>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {errors.length ? (
            <ul role="alert" className="space-y-0.5 text-xs font-medium text-destructive" data-promotion-limit-errors>
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          ) : null}
          <Button type="button" size="sm" disabled={!changed || errors.length > 0 || mutation.isPending} onClick={() => mutation.mutate(undefined)}>
            {mutation.isPending ? "Se salvează…" : "Salvează"}
          </Button>
        </>
      ) : null}
    </section>
  );
}
