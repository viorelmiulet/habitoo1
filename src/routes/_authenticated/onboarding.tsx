import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, Clock, XCircle } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { toastError } from "@/lib/errors";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { currentUserQueryKey, useCurrentUser } from "@/hooks/use-session";
import { clearAuthenticatedSession } from "@/lib/sign-out";
import { OrgBlocked } from "@/components/app/OrgBlocked";
import { ShellLoading } from "@/components/app/LoadingState";
import { cn } from "@/lib/utils";
import { CuiLookupField, type CuiLookupState } from "@/components/auth/CuiLookupField";
import { DUPLICATE_CUI_MESSAGE } from "@/lib/company-lookup";
import { notifyRegistrationRequestEmail } from "@/lib/registration-requests.functions";
import {
  SUBMIT_NEEDS_ANAF_HINT,
  canSubmitRegistration,
  needsManualTradeRegistry,
} from "@/lib/registration-gate";
import {
  PLAN_KEYS,
  PLAN_LABELS,
  PLAN_PRICES,
  normalizePlan,
  planAgentLimitLabel,
  planFixedPrice,
  planRequestTerm,
  planTermRefusal,
  type PlanKey,
} from "@/lib/plans";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({
    meta: [
      { title: "Configurează agenția — Habitoo CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: OnboardingPage,
});

function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: me, isLoading: loadingMe } = useCurrentUser();
  const [form, setForm] = useState({
    agency: "",
    cui: "",
    tradeRegistry: "",
    fullName: "",
    phone: "",
  });
  // Planul se alege o singură dată, aici. Ulterior îl poate schimba doar echipa Habitoo.
  const [plan, setPlan] = useState<PlanKey>("basic");
  const [term, setTerm] = useState<"30d" | "12m">("30d");
  const [loading, setLoading] = useState(false);
  // Retrimiterea unei cereri respinse: afișează din nou formularul.
  const [resubmit, setResubmit] = useState(false);
  const [cuiState, setCuiState] = useState<CuiLookupState>({ kind: "idle" });
  const onCuiState = (st: CuiLookupState) => {
    setCuiState(st);
    if (st.kind === "found")
      setForm((f) => ({
        ...f,
        agency: f.agency || st.company.legalName,
        tradeRegistry: st.company.tradeRegistryNumber ?? f.tradeRegistry,
      }));
  };
  // Firma vine doar din ANAF; se tastează cel mult numărul de la Registrul Comerțului, când ANAF nu îl are.
  const canSubmit = canSubmitRegistration(cuiState);
  const manualTradeRegistry = needsManualTradeRegistry(cuiState);

  // Precompletează datele din metadata contului (completate la înscriere).
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const meta = data.user?.user_metadata as
        { full_name?: string; agency_name?: string; phone?: string; cui?: string } | undefined;
      if (!meta) return;
      setForm((f) => ({
        ...f,
        fullName: f.fullName || meta.full_name || "",
        agency: f.agency || meta.agency_name || "",
        phone: f.phone || meta.phone || "",
        cui: f.cui || meta.cui || "",
      }));
    });
  }, []);

  // Precompletează formularul din cererea respinsă, ca să nu rescrie totul.
  const request = me?.registration ?? null;
  useEffect(() => {
    if (!request) return;
    setForm((f) => ({
      agency: f.agency || request.agency_name,
      cui: f.cui || request.cui,
      tradeRegistry: f.tradeRegistry || request.trade_registry_number,
      fullName: f.fullName || request.full_name,
      phone: f.phone || request.phone || "",
    }));
    setPlan(normalizePlan(request.requested_plan));
    setTerm(request.requested_term === "12m" ? "12m" : "30d");
  }, [request]);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const notifyPlatform = useServerFn(notifyRegistrationRequestEmail);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cuiState.kind === "duplicate") {
      toast.error(DUPLICATE_CUI_MESSAGE);
      return;
    }
    if (cuiState.kind !== "found" || !canSubmitRegistration(cuiState)) {
      toast.error(SUBMIT_NEEDS_ANAF_HINT);
      return;
    }
    // Solo se plătește numai anual: cererea lui pleacă anuală din orice poziție a comutatorului.
    const requestTerm = planRequestTerm(plan, term);
    const termRefusal = planTermRefusal(plan, requestTerm);
    if (termRefusal) {
      toast.error(termRefusal);
      return;
    }
    setLoading(true);
    // Se înregistrează DOAR cererea de înscriere. Organizația, profilul și rolul
    // de agency_admin se creează abia la aprobarea superadminului.
    const { error } = await supabase.rpc("submit_agency_registration_request", {
      _agency_name: form.agency,
      // Baza de date scrie denumirea din ANAF; argumentul rămâne pentru semnătura funcției.
      _legal_name: cuiState.company.legalName,
      _cui: form.cui,
      _trade_registry_number: form.tradeRegistry,
      _full_name: form.fullName,
      _phone: form.phone,
      _requested_plan: plan,
      _requested_term: requestTerm,
    });
    setLoading(false);
    if (error) {
      toastError(error);
      return;
    }
    // Emailul către platformă pleacă de pe server, fără date de aici; dacă eșuează, cererea rămâne trimisă.
    void notifyPlatform().catch(() => {});
    setResubmit(false);
    await queryClient.invalidateQueries({ queryKey: currentUserQueryKey });
    toast.success("Cererea de înscriere a fost trimisă. Îți activăm accesul după aprobare.");
  };

  if (loadingMe) return <ShellLoading label="Se verifică agenția…" />;
  // Agenție existentă, dar blocată (suspendată/arhivată/anulată).
  if (me?.orgBlocked && !me.isSuperadmin) return <OrgBlocked reason={me.orgBlocked} />;
  // Cererea a fost deja aprobată — accesul e activ.
  if (me?.organization) {
    navigate({ to: "/app", replace: true });
    return <ShellLoading label="Se deschide aplicația…" />;
  }

  const signOut = async () => {
    await clearAuthenticatedSession(queryClient);
    await navigate({ to: "/login", replace: true });
  };

  // Cerere în așteptare → ecran de așteptare, fără formular.
  if (request?.status === "pending") {
    return (
      <AuthShell
        title="Cererea ta a plecat spre noi"
        subtitle="Verificăm datele agenției și îți activăm accesul după aprobare."
        width="md"
        progress={1 / 3}
      >
        <div className="space-y-6 text-sm">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Clock className="size-6" />
          </span>

          <div className="rounded-[12px] border border-border bg-muted/40 p-4">
            <p className="text-[13px] font-medium text-muted-foreground">Datele trimise</p>
            <p className="mt-2 font-semibold">{request.agency_name}</p>
            <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
              <div className="flex justify-between gap-3">
                <dt>Denumire legală</dt>
                <dd className="text-right text-foreground">{request.legal_name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>CUI</dt>
                <dd className="text-right text-foreground">{request.cui}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Reg. Comerțului</dt>
                <dd className="text-right text-foreground">{request.trade_registry_number}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Plan solicitat</dt>
                <dd className="text-right text-foreground">
                  {PLAN_LABELS[normalizePlan(request.requested_plan)]} ·{" "}
                  {request.requested_term === "12m" ? "anual" : "lunar"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Persoană de contact</dt>
                <dd className="text-right text-foreground">
                  {request.full_name}
                  {request.phone ? ` · ${request.phone}` : ""}
                </dd>
              </div>
            </dl>
          </div>

          <ol className="space-y-3">
            {[
              {
                title: "Cererea a fost înregistrată",
                text: "Am primit datele agenției tale.",
                done: true,
              },
              {
                title: "Verificăm datele firmei",
                text: "De regulă în una-două zile lucrătoare.",
                done: false,
              },
              {
                title: "Primești emailul de activare",
                text: "Te autentifici cu același email și intri direct în CRM.",
                done: false,
              },
            ].map((step) => (
              <li key={step.title} className="flex gap-3">
                <span
                  className={
                    step.done
                      ? "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary"
                      : "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                  }
                >
                  <Check className="size-3" />
                </span>
                <div className="min-w-0">
                  <p className="font-medium">{step.title}</p>
                  <p className="text-xs text-muted-foreground">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <p className="text-xs text-muted-foreground">
            Nu trebuie să faci nimic altceva. Dacă vrei să corectezi ceva, scrie-ne la
            contact@habitoo.ro.
          </p>

          <Button variant="outline" className="w-full" onClick={signOut}>
            Deconectare
          </Button>
        </div>
      </AuthShell>
    );
  }

  // Cerere respinsă → motivul și opțiunea de retrimitere.
  if (request?.status === "rejected" && !resubmit) {
    return (
      <AuthShell
        title="Cererea nu a fost aprobată"
        subtitle="Poți corecta datele și trimite din nou cererea — câmpurile rămân precompletate."
      >
        <div className="space-y-5 text-sm">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <XCircle className="size-6" />
          </span>

          <div className="rounded-xl border border-border bg-muted/40 p-4">
            <p className="text-xs font-medium text-muted-foreground">Motivul</p>
            <p className="mt-1">
              {request.rejection_reason ??
                "Nu a fost specificat un motiv. Verifică datele firmei și trimite din nou cererea."}
            </p>
          </div>

          <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">{request.agency_name}</p>
            <p className="mt-1">
              {request.legal_name} · CUI {request.cui} · Reg. Com. {request.trade_registry_number}
            </p>
          </div>

          <Button className="w-full" onClick={() => setResubmit(true)}>
            Corectează și trimite din nou
          </Button>
          <Button variant="outline" className="w-full" onClick={signOut}>
            Deconectare
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Înscrie agenția"
      subtitle="Completează datele firmei. Contul devine activ după validarea echipei Habitoo."
      width="md"
      progress={Object.values(form).filter((v) => String(v ?? "").trim() !== "").length / Math.max(1, Object.keys(form).length)}
    >
      <form onSubmit={submit} className="space-y-7">
        <fieldset className="space-y-4">
          <legend className="text-sm font-semibold">Firma</legend>
          <CuiLookupField
            value={form.cui}
            onChange={(v) => setForm((f) => ({ ...f, cui: v }))}
            onState={onCuiState}
          />
          <div className="space-y-2">
            <Label htmlFor="agency">Numele agenției</Label>
            <Input id="agency" required value={form.agency} onChange={set("agency")} />
            <p className="text-xs text-muted-foreground">
              Poți folosi numele comercial — apare în aplicație și pe anunțuri.
            </p>
          </div>
          {manualTradeRegistry ? (
            <div className="space-y-2">
              <Label htmlFor="tradeRegistry">Nr. Registrul Comerțului</Label>
              <Input
                id="tradeRegistry"
                required
                value={form.tradeRegistry}
                onChange={set("tradeRegistry")}
                placeholder="ex. J40/1234/2020"
              />
            </div>
          ) : null}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-semibold">Persoana de contact</legend>
          <p className="text-xs text-muted-foreground">
            Cu acest cont devii administratorul agenției în Habitoo.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fullName">Numele tău</Label>
              <Input id="fullName" required value={form.fullName} onChange={set("fullName")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Telefon</Label>
              <Input
                id="phone"
                type="tel"
                required
                value={form.phone}
                onChange={set("phone")}
                placeholder="07xx xxx xxx"
                autoComplete="tel"
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-sm font-semibold">Planul dorit</legend>
          <p className="text-xs text-muted-foreground">
            Alege planul cu care pornești. Ulterior poate fi schimbat doar de echipa Habitoo, la
            cererea ta.
          </p>
          <div className="flex w-fit items-center gap-1 rounded-full border border-border p-1">
            {(["30d", "12m"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={term === t}
                onClick={() => setTerm(t)}
                className={cn(
                  "min-h-10 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  term === t
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t === "30d" ? "Lunar" : "Anual"}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PLAN_KEYS.map((k) => {
              const price = term === "12m" ? PLAN_PRICES[k].annualMonthly : PLAN_PRICES[k].monthly;
              // Solo arată același preț la „Lunar” și la „Anual”.
              const fixed = planFixedPrice(k);
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={plan === k}
                  onClick={() => setPlan(k)}
                  className={cn(
                    "min-h-[52px] rounded-[14px] border p-4 text-left transition-colors",
                    plan === k
                      ? "border-2 border-gold bg-gold-tint"
                      : "border-border hover:border-gold/50",
                  )}
                >
                  <p className="text-sm font-semibold">{PLAN_LABELS[k]}</p>
                  {fixed ? (
                    <p className="mt-1 text-lg font-semibold">
                      {fixed.amount} €
                      <span className="text-xs font-medium text-muted-foreground"> {fixed.unit}</span>
                    </p>
                  ) : (
                    <p className="mt-1 text-lg font-semibold">
                      {price}€
                      <span className="text-xs font-medium text-muted-foreground"> + TVA/lună</span>
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">{planAgentLimitLabel(k)}</p>
                  {fixed ? (
                    <p className="mt-1 text-xs text-muted-foreground">{fixed.note}</p>
                  ) : term === "12m" ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      facturat anual, {PLAN_PRICES[k].annualMonthly * 12}€/an + TVA{PLAN_PRICES[k].annualDiscount ? " · -50%" : ""}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        </fieldset>

        <Button
          type="submit"
          className="h-11 w-full"
          disabled={loading || !canSubmit}
        >
          {loading ? "Se trimite…" : "Trimite spre aprobare"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {canSubmit || cuiState.kind === "duplicate"
            ? "Verificarea durează de regulă una-două zile lucrătoare."
            : SUBMIT_NEEDS_ANAF_HINT}
        </p>
      </form>
    </AuthShell>
  );
}
