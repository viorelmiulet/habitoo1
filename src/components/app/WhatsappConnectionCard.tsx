import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, FileText, Link2Off, MoreHorizontal, QrCode } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { toast } from "@/components/ui/sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WhatsappGatewayConnect } from "@/components/app/whatsapp/WhatsappGatewayConnect";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { toastError } from "@/lib/errors";
import {
  completeWhatsappSignup,
  disconnectWhatsappConnection,
  disconnectWhatsappGateway,
  getWhatsappOverview,
  logWhatsappSignupSession,
} from "@/lib/whatsapp/whatsapp.functions";
import { WHATSAPP_ERROR_MESSAGES, WHATSAPP_NOT_CONFIGURED_MESSAGE, WHATSAPP_OFFICIAL_ENABLED } from "@/lib/whatsapp/messages";
import { loadWhatsappSdk, loginWhatsapp, type FbSdk } from "@/lib/whatsapp/signup";

const KEY = ["whatsapp-overview"] as const;
/** Cât așteptăm datele sesiunii (WABA și număr) după ce Facebook a întors codul. */
const SESSION_WAIT_MS = 8000;

function isFacebookOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return host === "facebook.com" || host.endsWith(".facebook.com");
  } catch {
    return false;
  }
}

type Session = { wabaId: string; phoneNumberId: string };

export function WhatsappConnectionCard() {
  const qc = useQueryClient();
  const load = useServerFn(getWhatsappOverview);
  const complete = useServerFn(completeWhatsappSignup);
  const disconnect = useServerFn(disconnectWhatsappConnection);
  const disconnectGateway = useServerFn(disconnectWhatsappGateway);
  const logSession = useServerFn(logWhatsappSignupSession);
  const [confirm, setConfirm] = useState(false);
  const [confirmReconnect, setConfirmReconnect] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const sdk = useRef<FbSdk | null>(null);
  const session = useRef<Session | null>(null);
  const failed = useRef(false);
  const q = useQuery({ queryKey: KEY, queryFn: () => load() });
  const d = q.data;
  const viaGateway = d?.connection?.provider === "web_gateway";
  const connected = d?.connection?.status === "connected";
  const reconnecting = viaGateway && d?.connection?.status === "reconnecting";
  // Conectarea schimbă și căsuța de mesaje și butoanele WhatsApp din CRM.
  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT] });
  }, [qc]);

  const finish = useMutation({
    mutationFn: (input: { code: string } & Session) => complete({ data: input }),
    onSuccess: () => {
      toast.success("WhatsApp a fost conectat.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: unknown) => {
      toastError(e);
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onSettled: () => setBusy(false),
  });
  const drop = useMutation({
    mutationFn: (_: void) => (viaGateway ? disconnectGateway() : disconnect()),
    onSuccess: () => {
      toast.success("WhatsApp a fost deconectat.");
      setShowQr(false);
      refresh();
    },
    onError: (e: unknown) => toastError(e),
  });

  // SDK-ul se încarcă dinainte: fereastra Facebook trebuie deschisă direct din click.
  useEffect(() => {
    if (!WHATSAPP_OFFICIAL_ENABLED || !d?.configured || !d.appId || connected) return;
    let alive = true;
    loadWhatsappSdk(d.graphVersion)
      .then((fb) => {
        if (alive) sdk.current = fb;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [d?.configured, d?.appId, d?.graphVersion, connected]);

  // Jurnalul sesiunii Embedded Signup: WABA și numărul la final, pasul la renunțare, codul la eroare.
  useEffect(() => {
    if (!WHATSAPP_OFFICIAL_ENABLED || !d?.configured) return;
    const onMessage = (e: MessageEvent) => {
      if (!isFacebookOrigin(e.origin) || typeof e.data !== "string") return;
      let msg: { type?: string; event?: string; data?: Record<string, unknown> };
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type !== "WA_EMBEDDED_SIGNUP") return;
      const data = msg.data ?? {};
      const event = String(msg.event ?? "");
      if (event.startsWith("FINISH")) {
        const wabaId = typeof data["waba_id"] === "string" ? data["waba_id"] : "";
        const phoneNumberId = typeof data["phone_number_id"] === "string" ? data["phone_number_id"] : "";
        if (wabaId && phoneNumberId) session.current = { wabaId, phoneNumberId };
        else {
          failed.current = true;
          toast.error(WHATSAPP_ERROR_MESSAGES.no_phone);
        }
        void logSession({ data: { event: "finish", step: event.slice(0, 80) } }).catch(() => undefined);
      } else if (event === "CANCEL") {
        const step = typeof data["current_step"] === "string" ? data["current_step"].slice(0, 80) : undefined;
        const errorCode = data["error_code"] != null ? String(data["error_code"]).slice(0, 80) : undefined;
        void logSession({
          data: { event: errorCode ? "error" : "cancel", ...(step ? { step } : {}), ...(errorCode ? { errorCode } : {}) },
        }).catch(() => undefined);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [d?.configured, logSession]);

  function start() {
    if (!WHATSAPP_OFFICIAL_ENABLED || !d?.configured || !d.configId) return;
    const fb = sdk.current;
    if (!fb) {
      toast.error(WHATSAPP_ERROR_MESSAGES.sdk);
      return;
    }
    session.current = null;
    failed.current = false;
    setBusy(true);
    loginWhatsapp(fb, d.graphVersion, d.configId,
      (res) => {
        const code = res.authResponse?.code;
        if (!code) {
          setBusy(false);
          if (!failed.current) toast.message(WHATSAPP_ERROR_MESSAGES.cancelled);
          return;
        }
        // Codul și datele sesiunii sosesc pe canale diferite, în orice ordine.
        const started = Date.now();
        const tick = () => {
          const s = session.current;
          if (s) finish.mutate({ code, ...s });
          else if (failed.current) setBusy(false);
          else if (Date.now() - started > SESSION_WAIT_MS) {
            setBusy(false);
            toast.error(WHATSAPP_ERROR_MESSAGES.no_phone);
          } else window.setTimeout(tick, 250);
        };
        tick();
      },
    );
  }

  if (q.isLoading) return <InlineLoading />;
  if (q.isError || !d) return <QueryError error={q.error} onRetry={() => q.refetch()} />;
  const c = d.connection;

  // Avertismentele gateway-ului (risc ridicat, telefon deconectat) sunt deja texte pentru agent.
  const warning = viaGateway && c?.lastError ? (
    <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-whatsapp-warning>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> <span className="min-w-0">{c.lastError}</span>
    </p>
  ) : null;

  return (
    <div className="min-w-0 space-y-4" data-whatsapp-card>
      {(connected || reconnecting) && c ? (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] border border-border bg-card px-3 py-2 text-sm" data-whatsapp-connection-row>
            <WhatsappIcon className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 truncate font-medium" data-whatsapp-number>{c.displayPhoneNumber ?? "Număr conectat"}</span>
            {reconnecting ? (
              <span className="text-muted-foreground" role="status" data-whatsapp-reconnecting>Se reconectează…</span>
            ) : (
              <span className="text-muted-foreground" data-whatsapp-state>Conectat</span>
            )}
            {viaGateway ? (
              <Badge variant="secondary" data-whatsapp-gateway-badge>
                Conectat prin cod QR
              </Badge>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="ml-auto size-9 shrink-0" aria-label="Opțiuni conexiune WhatsApp" data-whatsapp-menu>
                  <MoreHorizontal className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {viaGateway ? null : (
                  <DropdownMenuItem asChild>
                    <Link to="/app/settings/whatsapp-templates">
                      <FileText className="size-4" /> Șabloane WhatsApp
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem data-whatsapp-reconnect onSelect={() => (viaGateway ? setConfirmReconnect(true) : setShowQr(true))}>
                  <QrCode className="size-4" /> Reconectează cu cod QR nou
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem data-whatsapp-disconnect disabled={drop.isPending} onSelect={() => setConfirm(true)}>
                  <Link2Off className="size-4" /> Deconectează
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {warning}
          {!viaGateway && showQr ? (
            <WhatsappGatewayConnect configured={d.gatewayConfigured} officialConnected alwaysOpen onChanged={refresh} />
          ) : null}
        </>
      ) : !WHATSAPP_OFFICIAL_ENABLED ? (
        <>
          <p className="text-sm text-muted-foreground">
            Conectează numărul tău de WhatsApp ca mesajele clienților să ajungă în Habitoo. Aplicația de pe telefon și
            conversațiile din ea rămân neschimbate.
          </p>
          {warning}
          <WhatsappGatewayConnect configured={d.gatewayConfigured} officialConnected={false} alwaysOpen onChanged={refresh} />
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Conectează numărul tău de WhatsApp ca mesajele clienților să ajungă în Habitoo. Aplicația de pe telefon și
            conversațiile din ea rămân neschimbate.
          </p>
          {warning}
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="min-w-0 space-y-3 rounded-lg border p-4" data-whatsapp-official>
              <div className="flex items-start gap-3">
                <WhatsappIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0">
                  <p className="font-medium">Conectare oficială (Meta)</p>
                  <p className="text-sm text-muted-foreground">Prin WhatsApp Business și contul tău Meta, cu șabloane de mesaje.</p>
                </div>
              </div>
              <Button className="btn-lift" onClick={start} disabled={!d.configured || busy || finish.isPending}>
                <WhatsappIcon className="size-4" /> {busy || finish.isPending ? "Se conectează…" : "Conectează WhatsApp"}
              </Button>
              {!d.configured ? (
                <p className="text-sm text-muted-foreground" data-whatsapp-unconfigured>{WHATSAPP_NOT_CONFIGURED_MESSAGE}</p>
              ) : null}
              {d.configured && c?.status === "error" ? (
                <p className="text-sm text-destructive">
                  {WHATSAPP_ERROR_MESSAGES[(c.lastError ?? "") as keyof typeof WHATSAPP_ERROR_MESSAGES] ?? WHATSAPP_ERROR_MESSAGES.exchange_failed}
                </p>
              ) : null}
            </div>
            <WhatsappGatewayConnect configured={d.gatewayConfigured} officialConnected={false} onChanged={refresh} />
          </div>
        </>
      )}
      <ConfirmDialog
        open={confirmReconnect}
        onOpenChange={setConfirmReconnect}
        title="Reconectezi cu un cod QR nou?"
        description="Conexiunea actuală se închide, apoi scanezi un cod nou de pe telefon. Conversațiile rămân în Habitoo."
        confirmLabel="Reconectează"
        onConfirm={() => drop.mutate(undefined)}
      />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Deconectezi WhatsApp?"
        description="Mesajele noi nu vor mai ajunge în Habitoo. Numărul și conversațiile din aplicația de pe telefon rămân neschimbate."
        confirmLabel="Deconectează"
        destructive
        onConfirm={() => drop.mutate(undefined)}
      />
    </div>
  );
}
