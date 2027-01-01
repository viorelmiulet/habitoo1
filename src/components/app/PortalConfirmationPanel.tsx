/**
 * PI2 — panoul agenției pentru un portal care se activează „cu confirmarea portalului”, în cele patru stări din
 * modelul aprobat: neactivat, în așteptare, activ, refuzat. `PortalConfirmationView` doar afișează; datele și
 * acțiunile vin din `PortalConfirmationPanel`. Textele folosesc numele portalului, nu un nume scris în cod.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ExternalLink } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PortalLogoStack } from "@/components/app/PortalLogo";
import { StatusBadge } from "@/components/app/StatusBadge";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { toastError } from "@/lib/errors";
import { thousands } from "@/lib/ro-numbers";
import { CONFIRMATION_STATE_LABEL, missingSectorText, type PortalConfirmationPanelData, type PortalConfirmationState, type PortalConfirmationStats } from "@/lib/portals/portal-confirmation";
import { cancelPortalConfirmationRequest, getPortalConfirmationPanel, getPortalConfirmationStats } from "@/lib/portal-confirmation.functions";
import { requestPortalActivation } from "@/lib/portal-activation.functions";
import { setAgencyPortalActive } from "@/lib/agency-portal-setup.functions";

const TONE: Record<PortalConfirmationState, "neutral" | "warning" | "success" | "danger"> = {
  inactive: "neutral", pending: "warning", active: "success", rejected: "danger",
};
const BOX = "min-w-0 rounded-[14px] border border-border bg-muted/40 p-4 sm:p-5";
const BOX_TITLE = "text-base font-semibold text-foreground";
const BOX_TEXT = "mt-2 text-sm leading-relaxed text-muted-foreground";

export type PortalConfirmationViewProps = {
  data: PortalConfirmationPanelData;
  /** `undefined` cât se încarcă, `null` când citirea a eșuat. */
  stats?: PortalConfirmationStats | null | undefined;
  busy?: boolean;
  onRequest: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
  onRetryStats?: () => void;
  /** Numai pentru teste și previzualizare: pornește cu formularul de cerere deschis sau cu bifa pusă. */
  initial?: { form?: boolean; consent?: boolean; missingOpen?: boolean };
};

function ExternalButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
        <ExternalLink className="ml-2 size-4 shrink-0" aria-hidden />
        <span className="sr-only"> (se deschide în filă nouă)</span>
      </a>
    </Button>
  );
}

function CompanyDataLink({ children, className }: { children: React.ReactNode; className?: string }) {
  return <Link to="/app/settings" search={{ tab: "agency" }} className={className}>{children}</Link>;
}

/** IM1: pasul făcut în contul portalului, luat din setările lui; lipsește la portalurile fără un asemenea pas. */
function PortalStep({ text }: { text: string | null }) {
  return text ? <p className="mt-2 text-sm leading-relaxed text-foreground" data-confirmation-portal-step>{text}</p> : null;
}

function RequestForm({ data, busy, onRequest, initialConsent }: { data: PortalConfirmationPanelData; busy: boolean; onRequest: () => void; initialConsent: boolean }) {
  const [consent, setConsent] = useState(initialConsent);
  const consentId = `portal-consent-${data.portalId}`;
  return (
    <>
      <div className={BOX}>
        <h3 className={BOX_TITLE}>Ai nevoie de un cont verificat pe {data.name}</h3>
        <p className={BOX_TEXT}>Îți faci contul acolo, accepți Termenii lor și ceri verificarea firmei. Folosește același CUI ca în Habitoo.</p>
        <PortalStep text={data.portalStep} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {data.accountUrl ? <ExternalButton href={data.accountUrl}>Creează cont pe {data.name}</ExternalButton> : null}
          <p className="text-sm text-muted-foreground" data-confirmation-cui>
            CUI în Habitoo:{" "}
            {data.cui ? <span className="font-semibold text-foreground">{data.cui}</span> : <CompanyDataLink className="font-semibold text-foreground underline">necompletat</CompanyDataLink>}
          </p>
        </div>
      </div>

      {data.rules.length > 0 ? (
        <div className="min-w-0">
          <h3 className={BOX_TITLE}>Înainte să ceri activarea</h3>
          <dl className="mt-3 grid grid-cols-[84px_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm sm:grid-cols-[120px_minmax(0,1fr)]">
            {data.rules.map((rule) => (
              <div key={rule.label} className="contents">
                <dt className="text-muted-foreground">{rule.label}</dt>
                <dd className="min-w-0 leading-relaxed text-foreground">{rule.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div className="flex items-start gap-3">
        <Checkbox id={consentId} className="mt-0.5 size-5 shrink-0" checked={consent} onCheckedChange={(value) => setConsent(value === true)} />
        <label htmlFor={consentId} className="min-w-0 text-sm leading-relaxed text-foreground">{data.consentText}</label>
      </div>

      <Button type="button" className="h-12 w-full" data-confirmation-request disabled={busy || !consent || !data.cui} onClick={onRequest}>
        Cere activarea
      </Button>
      {!data.cui ? (
        <p className="text-sm text-muted-foreground" data-confirmation-no-cui>
          Agenția nu are CUI în Habitoo. <CompanyDataLink className="font-medium text-foreground underline">Completează datele firmei</CompanyDataLink>, apoi cere activarea.
        </p>
      ) : null}
    </>
  );
}

function Step({ done, title, detail }: { done: boolean; title: string; detail: string }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={done ? "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-gold text-navy" : "mt-0.5 size-7 shrink-0 rounded-full border-2 border-muted-foreground/60"}
        aria-hidden
      >
        {done ? <Check className="size-4" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{title}{done ? <span className="sr-only"> (făcut)</span> : null}</span>
        <span className="block text-sm text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

function ActiveBody({ data, stats, busy, onDeactivate, onRetryStats, initialOpen }: { data: PortalConfirmationPanelData; stats: PortalConfirmationStats | null | undefined; busy: boolean; onDeactivate: () => void; onRetryStats?: (() => void) | undefined; initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const limit = stats?.limit ?? data.listingLimit;
  const published = stats?.published ?? null;
  const share = published !== null && limit ? Math.min(100, Math.round((published / limit) * 100)) : 0;
  const missing = stats?.missingSector ?? null;
  return (
    <>
      <div className={BOX}>
        <h3 className={BOX_TITLE}>Poți publica pe {data.name}</h3>
        <p className={BOX_TEXT}>Alege anunțurile din fișa fiecărei proprietăți sau mai multe odată, din listă. Nimic nu pleacă singur.</p>
        <PortalStep text={data.portalStep} />
        <Button asChild className="mt-4 h-11">
          <Link to="/app/properties">Alege anunțurile</Link>
        </Button>
      </div>

      <div className="min-w-0" data-confirmation-published>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className={BOX_TITLE}>Publicate</h3>
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{published === null ? "–" : thousands(published)}</span>
            {limit ? ` din ${thousands(limit)}` : ""}
          </p>
        </div>
        {limit ? (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Anunțuri publicate din limită" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={published ?? 0}>
            <div className="h-full rounded-full bg-info" style={{ width: `${share}%` }} />
          </div>
        ) : null}
        {limit ? <p className="mt-3 text-sm text-muted-foreground">Peste limită, {data.name} refuză anunțul, iar motivul apare în fișa proprietății.</p> : null}
        {stats === null ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Cifrele nu s-au încărcat.{" "}
            {onRetryStats ? <button type="button" className="font-medium text-foreground underline" onClick={onRetryStats}>Reîncearcă</button> : null}
          </p>
        ) : null}
      </div>

      {missing && missing.count > 0 ? (
        <div className="min-w-0 rounded-[14px] border border-gold/40 bg-gold-tint p-4 sm:p-5" data-confirmation-missing-sector>
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <p className="min-w-0 text-sm leading-relaxed text-warning-foreground">{missingSectorText(missing.count)}</p>
            <Button type="button" variant="outline" className="h-11 justify-self-start sm:justify-self-end" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
              Completează
            </Button>
          </div>
          {open ? (
            <ul className="mt-3 space-y-1 border-t border-gold/40 pt-3 text-sm">
              {missing.items.map((item) => (
                <li key={item.id} className="min-w-0">
                  <Link to="/app/properties/$id" params={{ id: item.id }} className="block min-h-11 truncate py-2.5 font-medium text-warning-foreground underline sm:min-h-0 sm:py-1">
                    {item.label}
                  </Link>
                </li>
              ))}
              {missing.count > missing.items.length ? (
                <li className="text-warning-foreground">și încă {thousands(missing.count - missing.items.length)}</li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div>
        <button type="button" className="min-h-11 text-left text-sm font-semibold text-destructive underline-offset-4 hover:underline disabled:opacity-60" disabled={busy} onClick={onDeactivate}>
          Dezactivează și retrage anunțurile
        </button>
      </div>
    </>
  );
}

export function PortalConfirmationView({ data, stats, busy = false, onRequest, onCancel, onDeactivate, onRetryStats, initial }: PortalConfirmationViewProps) {
  const [form, setForm] = useState(initial?.form === true);
  const showForm = data.state === "inactive" || (data.state === "rejected" && form);
  const badge = showForm ? "inactive" : data.state;
  return (
    <div className="min-w-0 space-y-6" data-portal-confirmation={data.state}>
      <div className="flex items-center gap-4">
        <PortalLogoStack portalId={data.portalId} name={data.name} size={52} className="shrink-0" />
        <div className="min-w-0">
          <h2 className="text-xl font-semibold break-words">{data.name}</h2>
          <StatusBadge tone={TONE[badge]} className="mt-1.5">{CONFIRMATION_STATE_LABEL[badge]}</StatusBadge>
        </div>
      </div>

      {showForm ? (
        <RequestForm data={data} busy={busy} onRequest={onRequest} initialConsent={initial?.consent === true} />
      ) : data.state === "pending" ? (
        <>
          <div className={BOX}>
            <h3 className={BOX_TITLE}>Așteptăm confirmarea {data.name}</h3>
            <p className={BOX_TEXT}>Verifică firma după CUI și ne confirmă contul. Te anunțăm în Habitoo când portalul este activ. Până atunci nu se trimite niciun anunț.</p>
            <PortalStep text={data.portalStep} />
          </div>
          <ol className="space-y-5">
            <Step done title="Cererea trimisă" detail={data.requestedAt ?? ""} />
            <Step done={false} title={`${data.name} verifică firma`} detail="Confirmarea vine de la ei" />
            <Step done={false} title="Portalul devine activ" detail="Apoi alegi ce anunțuri publici" />
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            {data.accountUrl ? (
              <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal">
                <a href={data.accountUrl} target="_blank" rel="noopener noreferrer">Deschide contul {data.name}<span className="sr-only"> (se deschide în filă nouă)</span></a>
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={onCancel}>Anulează cererea</Button>
          </div>
        </>
      ) : data.state === "active" ? (
        <ActiveBody data={data} stats={stats} busy={busy} onDeactivate={onDeactivate} onRetryStats={onRetryStats} initialOpen={initial?.missingOpen === true} />
      ) : (
        <>
          <div className="min-w-0 rounded-[14px] border border-danger-border bg-danger-tint p-4 sm:p-5" role="status">
            <h3 className={BOX_TITLE}>{data.name} nu a confirmat contul</h3>
            {data.rejectionReason ? <p className="mt-2 text-sm leading-relaxed text-foreground">Motivul primit: {data.rejectionReason}</p> : null}
          </div>
          <p className="text-sm text-muted-foreground">Corectează datele, apoi trimite din nou cererea. Nu s-a trimis niciun anunț.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-11" onClick={() => setForm(true)}>Cere din nou activarea</Button>
            <Button asChild variant="outline" className="h-11">
              <CompanyDataLink>Datele firmei</CompanyDataLink>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function PortalConfirmationPanel({ portalId }: { portalId: string }) {
  const queryClient = useQueryClient();
  const loadPanel = useServerFn(getPortalConfirmationPanel);
  const loadStats = useServerFn(getPortalConfirmationStats);
  const runRequest = useServerFn(requestPortalActivation);
  const runCancel = useServerFn(cancelPortalConfirmationRequest);
  const runActive = useServerFn(setAgencyPortalActive);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const panelKey = ["portal-confirmation", portalId] as const;
  const panel = useQuery({ queryKey: panelKey, queryFn: () => loadPanel({ data: { portalId } }) });
  const active = panel.data?.state === "active";
  const stats = useQuery({ queryKey: ["portal-confirmation-stats", portalId], queryFn: () => loadStats({ data: { portalId } }), enabled: active });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: panelKey });
    void queryClient.invalidateQueries({ queryKey: ["portal-confirmation-stats", portalId] });
    void queryClient.invalidateQueries({ queryKey: ["agency-portal-setup", portalId] });
    void queryClient.invalidateQueries({ queryKey: ["agency-portal-catalog"] });
  };
  const request = useMutation({
    // Bifa este pusă când butonul se poate apăsa; serverul refuză oricum o cerere fără acord.
    mutationFn: () => runRequest({ data: { portalId, consent: true } }),
    onSuccess: () => { toast.success("Cererea a fost trimisă. Te anunțăm în Habitoo când portalul este activ."); refresh(); },
    onError: (error: Error) => toastError(error),
  });
  const cancel = useMutation({
    mutationFn: () => runCancel({ data: { portalId } }),
    onSuccess: () => { toast.success("Cererea a fost anulată."); refresh(); },
    onError: (error: Error) => { toastError(error); refresh(); },
  });
  const deactivate = useMutation({
    mutationFn: () => runActive({ data: { portalId, activated: false } }),
    onSuccess: () => { toast.success("Portalul a fost dezactivat. Anunțurile se retrag de pe portal."); refresh(); },
    onError: (error: Error) => toastError(error),
  });

  if (panel.isLoading) return <InlineLoading label="Se încarcă portalul…" />;
  if (panel.isError || !panel.data) return <QueryError error={new Error("Portalul nu s-a încărcat. Încearcă din nou.")} onRetry={() => panel.refetch()} />;
  const data = panel.data;
  return (
    <>
      <PortalConfirmationView
        key={data.state}
        data={data}
        stats={stats.isError ? null : stats.data}
        busy={request.isPending || cancel.isPending || deactivate.isPending}
        onRequest={() => request.mutate()}
        onCancel={() => cancel.mutate()}
        onDeactivate={() => setConfirmDeactivate(true)}
        onRetryStats={() => stats.refetch()}
      />
      <ConfirmDialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title={`Dezactivezi ${data.name} și retragi anunțurile?`}
        description={`Anunțurile tale dispar de pe ${data.name} și portalul nu mai primește nimic de la agenția ta. Ca să publici din nou, ceri iar activarea.`}
        confirmLabel="Dezactivează și retrage"
        destructive
        onConfirm={() => { deactivate.mutate(); setConfirmDeactivate(false); }}
      />
    </>
  );
}
