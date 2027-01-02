import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Download, Eye, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { toastError } from "@/lib/errors";
import { SuccessCheck } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand/BrandLogo";
import sidebarLightLogo from "@/assets/habitoo-sidebar-light.png.asset.json";
import { SignaturePad } from "@/components/app/contracts/SignaturePad";
import { SignConfirmation } from "@/components/app/contracts/SignConfirmation";
import { publicHead } from "@/components/marketing/public-head";
import { getSignatureDocumentUrl, getSignatureRequest, submitSignature } from "@/lib/contracts-sign.functions";
import { FINAL_EMAIL_PROMISE } from "@/lib/contracts/final-email";
import { SIGN_EVIDENCE_NOTE, canSubmitSignature } from "@/lib/contracts/sign-confirmation";

export const Route = createFileRoute("/semnare")({
  head: () =>
    publicHead({
      path: "/semnare",
      title: "Semnează documentul — Habitoo CRM",
      description: "Pagină securizată pentru semnarea electronică a documentelor imobiliare.",
      noindex: true,
    }),
  validateSearch: (search: Record<string, unknown>): { t?: string } => ({
    t: typeof search["t"] === "string" ? search["t"] : undefined,
  }),
  component: SignPage,
});

const stateMessages: Record<string, { title: string; text: string }> = {
  invalid: {
    title: "Link invalid",
    text: "Linkul nu este valid. Cere agentului un link nou de semnare.",
  },
  used: {
    title: "Link folosit",
    text: "Acest link a fost deja folosit. Cere agentului un link nou de semnare.",
  },
  expired: {
    title: "Link expirat",
    text: "Linkul a fost valabil 7 zile pentru semnare. Cere agentului un link nou.",
  },
  cancelled: {
    title: "Document anulat",
    text: "Documentul a fost anulat de agenție și nu mai poate fi semnat.",
  },
  deleted: {
    title: "Document indisponibil",
    text: "Documentul nu mai este disponibil. Contactează agenția.",
  },
};

function SignPage() {
  const { t } = Route.useSearch();
  const fetchRequest = useServerFn(getSignatureRequest);
  const runSubmit = useServerFn(submitSignature);
  const [signature, setSignature] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [done, setDone] = useState(false);
  const queryClient = useQueryClient();

  const request = useQuery({
    queryKey: ["signature-request", t],
    enabled: Boolean(t),
    queryFn: () => fetchRequest({ data: { token: t! } }),
  });

  const submit = useMutation({
    // CT1: bifa pleacă numai de la semnatarul care o vede, cu versiunea textului arătat.
    mutationFn: (confirmation: { version: string } | null) =>
      runSubmit({
        data: {
          token: t!,
          signaturePngBase64: signature!,
          ...(confirmation ? { agreed: true, confirmationVersion: confirmation.version } : {}),
        },
      }),
    onSuccess: () => {
      setDone(true);
      // Starea documentului (parțial sau final) se recitește după semnare.
      void queryClient.invalidateQueries({ queryKey: ["signature-request", t] });
    },
    onError: (e: Error) => toastError(e),
  });

  const view = request.data;

  return (
    <main className="flex min-h-dvh flex-col items-center bg-muted px-3 pt-5 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:px-4 sm:pt-10 sm:pb-10">
      <BrandLogo className="mb-5 h-8 w-auto sm:mb-8 sm:h-9 dark:hidden" />
      <img src={sidebarLightLogo.url} alt="Habitoo CRM" className="mb-5 hidden h-8 w-auto sm:mb-8 sm:h-9 dark:block" />
      <div className="w-full max-w-[720px] rounded-[14px] border border-border bg-card p-4 text-[15px] leading-[1.6] text-card-foreground sm:p-5">
        {!t ? (
          <Notice
            tone="warning"
            title="Link incomplet"
            text="Deschide linkul exact așa cum l-ai primit pe email."
          />
        ) : request.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Se verifică linkul…
          </p>
        ) : !view ? (
          <Notice
            tone="warning"
            title="Link invalid"
            text="Linkul nu a putut fi verificat. Încearcă din nou mai târziu."
          />
        ) : "contractTitle" in view === false ? (
          <Notice
            tone="warning"
            title={stateMessages[view.state]?.title ?? "Link indisponibil"}
            text={stateMessages[view.state]?.text ?? "Cere agentului un link nou de semnare."}
          />
        ) : done || view.state === "signed" ? (
          <Notice
            tone="success"
            fresh={done}
            title="Document semnat"
            text="Semnătura a fost înregistrată. Poți vedea și descărca documentul oricând din acest link."
          >
            <p className="text-sm font-medium">
              {view.pendingSignatures
                ? "Mai sunt părți care trebuie să semneze."
                : view.final
                  ? "Documentul este semnat de toate părțile."
                  : null}
            </p>
            {view.pendingSignatures && view.finalByEmail ? (
              <p className="text-sm text-muted-foreground">{FINAL_EMAIL_PROMISE}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">{view.contractTitle}</p>
            {view.hasDocument ? <DocumentButtons token={t} /> : null}
          </Notice>
        ) : (
          <div className="space-y-6">
            <header className="space-y-1">
              <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                {view.contractKind} · {view.agencyName}
              </p>
              <h1 className="text-xl font-semibold sm:text-2xl">{view.contractTitle}</h1>
              <p className="text-sm text-muted-foreground">
                Semnezi în calitate de <strong>{view.partyRole.toLowerCase()}</strong>:{" "}
                {view.partyName}
              </p>
            </header>

            {view.hasDocument ? <DocumentButtons token={t} /> : null}

            <div className="space-y-3">
              <h2 className="text-base font-bold">Semnătura ta</h2>
              <SignaturePad onChange={setSignature} />
            </div>

            <div className="space-y-2">
              {view.confirmation ? (
                <SignConfirmation text={view.confirmation.text} checked={agreed} onChange={setAgreed} />
              ) : null}
              <p className="text-[13px] leading-[1.5] text-muted-foreground sm:text-xs">{SIGN_EVIDENCE_NOTE}</p>
            </div>

            <Button
              className="min-h-[52px] w-full text-base sm:min-h-0 sm:text-sm"
              size="lg"
              disabled={!canSubmitSignature({ hasSignature: Boolean(signature), confirmation: view.confirmation, agreed }) || submit.isPending}
              onClick={() => submit.mutate(view.confirmation ?? null)}
            >
              {submit.isPending ? <Loader2 className="size-4 animate-spin" /> : null} Semnează
              documentul
            </Button>

            <p className="flex items-start gap-2 text-[13px] leading-[1.5] text-muted-foreground sm:text-xs">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Linkul este personal. Poți semna o singură dată, în 7 zile de la primire. După
              semnare, documentul poate fi văzut și descărcat oricând din acest link.
              {view.finalByEmail ? ` ${FINAL_EMAIL_PROMISE}` : ""}
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

/**
 * „Vezi contractul” și „Descarcă PDF”. Adresa fișierului se cere la apăsare și
 * trăiește 5 minute. Pagina nouă se deschide în aceeași apăsare, înainte de
 * răspunsul serverului, ca Safari pe iPhone să nu o blocheze.
 */
function DocumentButtons({ token }: { token: string }) {
  const fetchUrl = useServerFn(getSignatureDocumentUrl);
  const [busy, setBusy] = useState<"view" | "download" | null>(null);
  const lock = useRef(false);

  const open = async (mode: "view" | "download") => {
    if (lock.current) return;
    lock.current = true;
    setBusy(mode);
    const tab = mode === "view" ? window.open("", "_blank") : null;
    try {
      const result = await fetchUrl({ data: { token, mode } });
      if (!result.url) {
        tab?.close();
        toast.error(result.error ?? "Documentul nu a putut fi deschis.");
        return;
      }
      if (tab) {
        tab.opener = null;
        tab.location.replace(result.url);
      } else {
        // Descărcare, sau pagina nouă a fost blocată: fișierul se deschide aici.
        window.location.assign(result.url);
      }
    } catch (error) {
      tab?.close();
      toastError(error as Error);
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-2 pt-1 text-left sm:grid-cols-2">
      <Button
        type="button"
        variant="outline"
        className="min-h-[48px] w-full"
        disabled={busy !== null}
        onClick={() => void open("view")}
      >
        {busy === "view" ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
        Vezi contractul
      </Button>
      <Button
        type="button"
        variant="outline"
        className="min-h-[48px] w-full"
        disabled={busy !== null}
        onClick={() => void open("download")}
      >
        {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
        Descarcă PDF
      </Button>
    </div>
  );
}

function Notice({
  tone,
  fresh = false,
  title,
  text,
  children,
}: {
  children?: ReactNode;
  tone: "success" | "warning";
  /** Semnat chiar acum: bifa de succes animată în locul pictogramei statice. */
  fresh?: boolean;
  title: string;
  text: string;
}) {
  const Icon = tone === "success" ? CheckCircle2 : TriangleAlert;
  return (
    <div className="space-y-2 text-center">
      <div className={tone === "warning" ? "mx-auto w-fit dark:rounded-full dark:bg-gold-tint dark:p-2.5" : "mx-auto w-fit"}>
        {tone === "success" && fresh ? (
          <SuccessCheck className="size-10 text-success" />
        ) : (
          <Icon
            className={`size-10 ${tone === "success" ? "text-success" : "text-warning-foreground"}`}
          />
        )}
      </div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
