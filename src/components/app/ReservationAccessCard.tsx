/**
 * RZ5: cardul „Cine poate folosi contractul de rezervare” din Setări → Agenție, numai pentru administrator.
 * Citește și salvează prin operațiile care verifică rolul și agenția pe server; nimic nu se schimbă până la „Salvează”.
 */
import { useEffect, useId, useState } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  RESERVATION_ACCESS_ANCHOR, RESERVATION_ACCESS_NOTE, RESERVATION_ACCESS_OPTIONS, RESERVATION_ACCESS_TITLE, readReservationAccess, reservationAccessChanged,
  reservationAccessSummary, type ReservationAccess, type ReservationAccessMode,
} from "@/lib/contracts/reservation-access";
import { toastError } from "@/lib/errors";

const CARD = "group flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[12px] border border-border bg-card px-3 py-2.5 text-left text-sm text-foreground outline-hidden transition-colors hover:border-gold/60 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 data-[state=checked]:border-gold data-[state=checked]:bg-gold-tint";
const TICK = "flex size-5 shrink-0 items-center justify-center border border-border bg-background text-gold-foreground group-data-[state=checked]:border-gold group-data-[state=checked]:bg-gold";

export function ReservationAccessCard({ organizationId }: { organizationId: string }) {
  const queryClient = useQueryClient();
  const key = ["reservation-access-settings", organizationId];
  const titleId = useId();
  const saved = useQuery({
    queryKey: key,
    queryFn: async (): Promise<ReservationAccess> => {
      const { data, error } = await supabase.rpc("reservation_access_get");
      if (error) throw new Error("Alegerea nu a putut fi citită.");
      return readReservationAccess(data);
    },
  });
  const [mode, setMode] = useState<ReservationAccessMode>("admins");
  // Lista bifată rămâne în memorie și când administratorul trece la altă opțiune și revine.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!saved.data) return;
    setMode(saved.data.mode);
    setPicked(new Set(saved.data.agents.filter((agent) => agent.selected).map((agent) => agent.id)));
  }, [saved.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("reservation_access_set", { _mode: mode, _agents: [...picked] });
      if (error) throw new Error(error.message || "Alegerea nu a putut fi salvată.");
      return readReservationAccess(data);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(key, next);
      void queryClient.invalidateQueries({ queryKey: ["reservation-access"] });
      toast.success("Alegerea a fost salvată.");
    },
    onError: (error: Error) => toastError(error),
  });
  const agents = saved.data?.agents ?? [];
  const disabled = saved.isPending || saved.isError || save.isPending;
  const toggle = (id: string, on: boolean) => setPicked((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });

  return (
    <section id={RESERVATION_ACCESS_ANCHOR} data-reservation-access aria-labelledby={titleId} className="min-w-0 scroll-mt-24 rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <header className="mb-4 space-y-1 sm:mb-5">
        <h2 id={titleId} className="text-base font-bold text-foreground">{RESERVATION_ACCESS_TITLE}</h2>
        <p className="text-[13px] text-muted-foreground">{RESERVATION_ACCESS_NOTE}</p>
      </header>
      {saved.isError ? (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>Alegerea nu a putut fi citită.</span>
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => void saved.refetch()}>Reîncearcă</Button>
        </div>
      ) : null}
      <RadioGroupPrimitive.Root aria-labelledby={titleId} value={mode} disabled={disabled} onValueChange={(value) => setMode(value as ReservationAccessMode)} className="grid gap-2 sm:grid-cols-3">
        {RESERVATION_ACCESS_OPTIONS.map((option) => (
          <RadioGroupPrimitive.Item key={option.value} value={option.value} className={CARD}>
            <span aria-hidden="true" className={`${TICK} rounded-full`}>
              <RadioGroupPrimitive.Indicator><Check className="size-3.5" strokeWidth={3} /></RadioGroupPrimitive.Indicator>
            </span>
            <span className="min-w-0">{option.label}</span>
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>

      {mode === "selected" ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-medium leading-none">Agenții activi ai agenției</p>
          {agents.length === 0 && !saved.isPending ? (
            <p className="text-[13px] text-muted-foreground">Agenția nu are încă agenți activi.</p>
          ) : (
            <ul role="group" aria-label="Agenții activi ai agenției" className="grid gap-2 sm:grid-cols-2">
              {agents.map((agent) => (
                <li key={agent.id} className="min-w-0">
                  <CheckboxPrimitive.Root checked={picked.has(agent.id)} disabled={disabled} onCheckedChange={(on) => toggle(agent.id, on === true)} className={CARD}>
                    <span aria-hidden="true" className={`${TICK} rounded-[6px]`}>
                      <CheckboxPrimitive.Indicator><Check className="size-3.5" strokeWidth={3} /></CheckboxPrimitive.Indicator>
                    </span>
                    <span className="min-w-0 truncate">{agent.name}</span>
                  </CheckboxPrimitive.Root>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-1 items-center gap-3 sm:flex sm:justify-between">
        <p role="status" data-reservation-access-summary className="min-w-0 text-[13px] text-muted-foreground">
          {saved.data ? reservationAccessSummary(mode, agents.filter((agent) => picked.has(agent.id)).length) : ""}
        </p>
        <Button type="button" variant="outline" className="h-11 shrink-0 max-sm:w-full" disabled={disabled || !saved.data || !reservationAccessChanged(saved.data, mode, picked)} onClick={() => save.mutate()}>
          {save.isPending ? "Se salvează…" : "Salvează alegerea"}
        </Button>
      </div>
    </section>
  );
}
