/**
 * RZ1: grupul „Cont bancar pentru rezervări” din Setări → Agenție. Citește rândul agenției cu drepturile
 * utilizatorului și salvează numai prin operația care verifică rolul și IBAN-ul pe server.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  AGENCY_BANK_ANCHOR,
  AGENCY_BANK_NAME_MAX,
  AGENCY_BANK_NOTE,
  AGENCY_BANK_TITLE,
  agencyBankChanged,
  agencyBankForm,
  agencyBankPayload,
  agencyBankRefusal,
  type AgencyBankAccount,
} from "@/lib/agency-bank";
import { formatIban, ibanRefusal } from "@/lib/iban";
import { toastError } from "@/lib/errors";

export function AgencyBankAccountCard({ organizationId, canEdit }: { organizationId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const key = ["agency-bank-account", organizationId];
  const rootRef = useRef<HTMLElement>(null);
  const saved = useQuery({
    queryKey: key,
    queryFn: async (): Promise<AgencyBankAccount> => {
      const { data, error } = await supabase.from("organization_bank_accounts").select("iban,bank_name").eq("organization_id", organizationId).maybeSingle();
      if (error) throw new Error("Contul bancar nu a putut fi citit.");
      return { iban: data?.iban ?? null, bankName: data?.bank_name ?? null };
    },
  });
  const [form, setForm] = useState(agencyBankForm(null));
  const [ibanError, setIbanError] = useState<string | null>(null);
  useEffect(() => { if (saved.data) setForm(agencyBankForm(saved.data)); }, [saved.data]);
  // Legătura directă din atenționări: /app/settings?tab=agency#cont-bancar.
  useEffect(() => {
    if (saved.isPending || window.location.hash !== `#${AGENCY_BANK_ANCHOR}`) return;
    rootRef.current?.scrollIntoView({ block: "start" });
    rootRef.current?.querySelector<HTMLInputElement>("input:not([disabled])")?.focus({ preventScroll: true });
  }, [saved.isPending]);

  const save = useMutation({
    mutationFn: async () => {
      const refusal = agencyBankRefusal(form);
      if (refusal) throw new Error(refusal);
      const next = agencyBankPayload(form);
      const { error } = await supabase.rpc("set_organization_bank_account", { _iban: next.iban ?? "", _bank_name: next.bankName ?? "" });
      if (error) throw new Error(error.message || "Contul bancar nu a putut fi salvat.");
      return next;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(key, next);
      setForm(agencyBankForm(next));
      toast.success(next.iban ? "Contul bancar a fost salvat." : "Contul bancar a fost salvat fără IBAN.");
    },
    onError: (error: Error) => toastError(error),
  });
  const submit = () => {
    const refusal = ibanRefusal(form.iban);
    setIbanError(refusal);
    if (!refusal && canEdit && !save.isPending) save.mutate();
  };
  const onEnter = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Grupul stă în formularul agenției: Enter salvează doar contul bancar, nu tot formularul.
    if (event.key === "Enter") { event.preventDefault(); submit(); }
  };
  const disabled = !canEdit || saved.isPending || saved.isError;

  return (
    <section ref={rootRef} id={AGENCY_BANK_ANCHOR} data-agency-bank className="min-w-0 scroll-mt-24 rounded-[14px] border border-border bg-card p-4 sm:p-5">
      <header className="mb-4 space-y-1 sm:mb-5">
        <h2 className="text-base font-bold text-foreground">{AGENCY_BANK_TITLE}</h2>
        <p className="text-[13px] text-muted-foreground">{AGENCY_BANK_NOTE}</p>
      </header>
      {saved.isError ? (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>Contul bancar nu a putut fi citit.</span>
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => void saved.refetch()}>Reîncearcă</Button>
        </div>
      ) : null}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <Label htmlFor="agency_iban">IBAN</Label>
          <Input
            id="agency_iban"
            className="h-11 font-mono"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="RO00 AAAA 0000 0000 0000 0000"
            value={form.iban}
            disabled={disabled}
            aria-invalid={ibanError ? true : undefined}
            aria-describedby={ibanError ? "agency_iban_error" : undefined}
            onChange={(e) => { setForm((f) => ({ ...f, iban: e.target.value })); if (ibanError) setIbanError(null); }}
            onBlur={() => { const refusal = ibanRefusal(form.iban); setIbanError(refusal); if (!refusal) setForm((f) => ({ ...f, iban: formatIban(f.iban) })); }}
            onKeyDown={onEnter}
          />
          {ibanError ? <p id="agency_iban_error" role="alert" className="text-[13px] text-destructive">{ibanError}</p> : null}
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="agency_bank_name">Banca</Label>
          <Input
            id="agency_bank_name"
            className="h-11"
            autoComplete="off"
            maxLength={AGENCY_BANK_NAME_MAX}
            value={form.bankName}
            disabled={disabled}
            onChange={(e) => setForm((f) => ({ ...f, bankName: e.target.value }))}
            onKeyDown={onEnter}
          />
        </div>
      </div>
      {canEdit ? (
        <div className="mt-4 flex justify-end">
          <Button type="button" variant="outline" className="h-11 max-sm:w-full" disabled={disabled || save.isPending || !agencyBankChanged(form, saved.data)} onClick={submit}>
            {save.isPending ? "Se salvează…" : "Salvează contul bancar"}
          </Button>
        </div>
      ) : (
        <p className="mt-4 text-[13px] text-muted-foreground">Doar administratorul agenției poate modifica aceste date.</p>
      )}
    </section>
  );
}
