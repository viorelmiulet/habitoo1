/**
 * SuperAdmin → Noutăți: tarifele folosite de „Calculator rapid” de pe Acasă (AC2). Valorile se verifică aici
 * (`calculatorFormToConfig`) și încă o dată în baza de date, la salvare; numai SuperAdmin poate scrie.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { InlineLoading } from "@/components/app/LoadingState";
import { CALCULATOR_CONFIG_KEY } from "@/components/app/dashboard/HomeCalculatorCard";
import { StatusButton } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import {
  CALCULATOR_MAX_BANDS, DEFAULT_CALCULATOR_CONFIG, calculatorConfigToForm, calculatorFormToConfig, resolveCalculatorConfig,
  type CalculatorBandForm, type CalculatorConfig, type CalculatorConfigForm,
} from "@/lib/home-calculator";

const KEY = ["superadmin", "home-calculator"] as const;
type TextKey = Exclude<keyof CalculatorConfigForm, "bands">;
const AMOUNTS: { key: TextKey; label: string }[] = [
  { key: "minFee", label: "Onorariu minim, lei" },
  { key: "vatPercent", label: "TVA, %" },
  { key: "archiveFee", label: "Arhivare, lei (fără TVA)" },
  { key: "registryPersonPercent", label: "Intabulare persoană fizică, %" },
  { key: "registryCompanyPercent", label: "Intabulare firmă, %" },
  { key: "registryMin", label: "Intabulare minimă, lei" },
  { key: "taxOver3Percent", label: "Impozit, deținut peste 3 ani, %" },
  { key: "taxUpTo3Percent", label: "Impozit, deținut cel mult 3 ani, %" },
];
const BAND_FIELDS: { key: keyof CalculatorBandForm; label: string }[] = [
  { key: "from", label: "De la, lei" },
  { key: "base", label: "Sumă de bază, lei" },
  { key: "percent", label: "Procent, %" },
];

export function HomeCalculatorSettings() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CalculatorConfigForm | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const stored = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("home_calculator_settings").select("config").eq("id", true).maybeSingle();
      if (error) throw error;
      return resolveCalculatorConfig(data?.config ?? null);
    },
  });
  useEffect(() => {
    if (stored.data && !form) setForm(calculatorConfigToForm(stored.data.config));
  }, [stored.data, form]);

  const save = useMutation({
    mutationFn: async (config: CalculatorConfig) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("home_calculator_settings").upsert({ id: true, config, updated_at: new Date().toISOString(), updated_by: auth.user?.id ?? null });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tarifele au fost salvate.");
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: CALCULATOR_CONFIG_KEY });
    },
    onError: (error) => toastError(error),
  });

  const setText = (key: TextKey, value: string) => setForm((current) => (current ? { ...current, [key]: value } : current));
  const setBand = (index: number, key: keyof CalculatorBandForm, value: string) =>
    setForm((current) => (current ? { ...current, bands: current.bands.map((band, i) => (i === index ? { ...band, [key]: value } : band)) } : current));

  function submit(current: CalculatorConfigForm) {
    const check = calculatorFormToConfig(current);
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors([]);
    save.mutate(check.config);
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4" aria-labelledby="calc-settings-title" data-testid="calculator-settings">
      <div>
        <h2 id="calc-settings-title" className="text-lg font-semibold">Tarifele din „Calculator rapid”</h2>
        <p className="mt-1 text-sm text-muted-foreground">Apar pe Acasă, la toate agențiile. O configurație greșită nu se salvează; dacă tarifele nu pot fi citite, cardul folosește valorile din ordin.</p>
        {stored.data?.fallback ? <p className="mt-2 text-sm text-destructive">Tarifele salvate lipsesc sau sunt greșite. Mai jos sunt valorile din ordin; salvează ca să le pui în loc.</p> : null}
      </div>
      {stored.isLoading ? <InlineLoading /> : stored.isError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Tarifele nu au putut fi încărcate.</span>
          <Button variant="outline" size="sm" onClick={() => void stored.refetch()}>Reîncearcă</Button>
        </div>
      ) : form ? (
        <form className="space-y-5" noValidate onSubmit={(event) => { event.preventDefault(); submit(form); }}>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Grila onorariilor, fără TVA, pe prețul în lei</legend>
            <p className="text-xs text-muted-foreground">Pentru prețul de peste „De la”: suma de bază plus procentul din ce depășește pragul. Primul prag pornește de la 0.</p>
            {form.bands.map((band, index) => (
              <div key={index} className="grid grid-cols-[repeat(3,minmax(0,1fr))_auto] items-end gap-2" data-band={index}>
                {BAND_FIELDS.map((field) => (
                  <div key={field.key} className="min-w-0 space-y-1">
                    <Label htmlFor={`calc-band-${index}-${field.key}`} className="block truncate text-xs text-muted-foreground">{index === 0 ? field.label : <span className="sr-only">{`${field.label}, pragul ${index + 1}`}</span>}</Label>
                    <Input id={`calc-band-${index}-${field.key}`} inputMode="decimal" value={band[field.key]} onChange={(event) => setBand(index, field.key, event.target.value)} />
                  </div>
                ))}
                <Button type="button" variant="outline" size="icon" aria-label={`Șterge pragul ${index + 1}`} disabled={form.bands.length <= 1} onClick={() => setForm({ ...form, bands: form.bands.filter((_, i) => i !== index) })}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" disabled={form.bands.length >= CALCULATOR_MAX_BANDS} onClick={() => setForm({ ...form, bands: [...form.bands, { from: "", base: "", percent: "" }] })}>
              <Plus className="size-4" aria-hidden /> Adaugă un prag
            </Button>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {AMOUNTS.map((field) => (
              <div key={field.key} className="min-w-0 space-y-1.5">
                <Label htmlFor={`calc-${field.key}`}>{field.label}</Label>
                <Input id={`calc-${field.key}`} inputMode="decimal" value={form[field.key]} onChange={(event) => setText(field.key, event.target.value)} />
              </div>
            ))}
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-1.5"><Label htmlFor="calc-sourceName">Sursa</Label>
              <Input id="calc-sourceName" maxLength={300} value={form.sourceName} onChange={(event) => setText("sourceName", event.target.value)} /></div>
            <div className="min-w-0 space-y-1.5"><Label htmlFor="calc-sourceUrl">Adresa sursei</Label>
              <Input id="calc-sourceUrl" type="url" maxLength={500} placeholder="https://" value={form.sourceUrl} onChange={(event) => setText("sourceUrl", event.target.value)} /></div>
            <div className="min-w-0 space-y-1.5"><Label htmlFor="calc-verifiedOn">Ultima verificare</Label>
              <Input id="calc-verifiedOn" type="date" value={form.verifiedOn} onChange={(event) => setText("verifiedOn", event.target.value)} /></div>
          </div>
          {errors.length ? (
            <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm" data-testid="calculator-settings-errors">
              <p className="font-medium text-destructive">Tarifele nu au fost salvate:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{errors.map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { setForm(calculatorConfigToForm(DEFAULT_CALCULATOR_CONFIG)); setErrors([]); }}>Pune valorile din ordin</Button>
            <StatusButton type="submit" disabled={save.isPending} pending={save.isPending} failed={save.isError}>Salvează tarifele</StatusButton>
          </div>
        </form>
      ) : null}
    </section>
  );
}
