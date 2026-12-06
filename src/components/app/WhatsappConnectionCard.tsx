import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { FileText, Link2Off, MessageCircle } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { toastError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import {
  completeWhatsappSignup,
  disconnectWhatsappConnection,
  getWhatsappOverview,
  logWhatsappSignupSession,
} from "@/lib/whatsapp/whatsapp.functions";
import { WHATSAPP_ERROR_MESSAGES, WHATSAPP_NOT_CONFIGURED_MESSAGE } from "@/lib/whatsapp/messages";

const KEY = ["whatsapp-overview"] as const;
const SDK_URL = "https://connect.facebook.net/en_US/sdk.js";
/** Cât așteptăm datele sesiunii (WABA și număr) după ce Facebook a întors codul. */
const SESSION_WAIT_MS = 8000;

type FbLoginResponse = { authResponse?: { code?: string } | null };
type FbSdk = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: FbLoginResponse) => void, o: Record<string, unknown>) => void;
};
type FbWindow = Window & { FB?: FbSdk; fbAsyncInit?: () => void };

let sdkPromise: Promise<FbSdk> | null = null;

function loadFacebookSdk(appId: string, version: string): Promise<FbSdk> {
  const w = window as FbWindow;
  const init = (fb: FbSdk) => {
    fb.init({ appId, autoLogAppEvents: true, xfbml: false, version });
    return fb;
  };
  if (w.FB) return Promise.resolve(init(w.FB));
  sdkPromise ??= new Promise<FbSdk>((resolve, reject) => {
    w.fbAsyncInit = () => (w.FB ? resolve(w.FB) : reject(new Error("sdk")));
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => {
      sdkPromise = null;
      reject(new Error("sdk"));
    };
    document.head.append(s);
  });
  return sdkPromise.then(init);
}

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
  const logSession = useServerFn(logWhatsappSignupSession);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const sdk = useRef<FbSdk | null>(null);
  const session = useRef<Session | null>(null);
  const failed = useRef(false);
  const q = useQuery({ queryKey: KEY, queryFn: () => load() });
  const d = q.data;
  const connected = d?.connection?.status === "connected";

  const finish = useMutation({
    mutationFn: (input: { code: string } & Session) => complete({ data: input }),
    onSuccess: () => {
      toast.success("WhatsApp Business a fost conectat.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: unknown) => {
      toastError(e);
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onSettled: () => setBusy(false),
  });
  const drop = useMutation({
    mutationFn: (_: void) => disconnect(),
    onSuccess: () => {
      toast.success("WhatsApp Business a fost deconectat.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: unknown) => toastError(e),
  });

  // SDK-ul se încarcă dinainte: fereastra Facebook trebuie deschisă direct din click.
  useEffect(() => {
    if (!d?.configured || !d.appId || connected) return;
    let alive = true;
    loadFacebookSdk(d.appId, d.graphVersion)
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
    if (!d?.configured) return;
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
    if (!d?.configured || !d.configId) return;
    const fb = sdk.current;
    if (!fb) {
      toast.error(WHATSAPP_ERROR_MESSAGES.sdk);
      return;
    }
    session.current = null;
    failed.current = false;
    setBusy(true);
    fb.login(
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
      {
        config_id: d.configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  }

  if (q.isLoading) return <InlineLoading />;
  if (q.isError || !d) return <QueryError error={q.error} onRetry={() => q.refetch()} />;
  const c = d.connection;

  return (
    <div className="min-w-0 space-y-4" data-whatsapp-card>
      {connected && c ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MessageCircle className="size-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="truncate font-medium" data-whatsapp-number>{c.displayPhoneNumber ?? "Număr conectat"}</p>
              <p className="truncate text-sm text-muted-foreground">
                {c.displayName ?? "WhatsApp Business"}
                {c.connectedAt ? ` · conectat pe ${formatDateTime(c.connectedAt)}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/app/settings/whatsapp-templates">
                <FileText className="size-4" /> Șabloane WhatsApp
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setConfirm(true)} disabled={drop.isPending}>
              <Link2Off className="size-4" /> Deconectează
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Conectează numărul tău de WhatsApp Business ca mesajele clienților să ajungă în Habitoo. Aplicația de pe telefon și
            conversațiile din ea rămân neschimbate.
          </p>
          <Button className="btn-lift" onClick={start} disabled={!d.configured || busy || finish.isPending}>
            <MessageCircle className="size-4" /> {busy || finish.isPending ? "Se conectează…" : "Conectează WhatsApp"}
          </Button>
          {!d.configured ? (
            <p className="text-sm text-muted-foreground" data-whatsapp-unconfigured>{WHATSAPP_NOT_CONFIGURED_MESSAGE}</p>
          ) : null}
          {d.configured && c?.status === "error" ? (
            <p className="text-sm text-destructive">
              {WHATSAPP_ERROR_MESSAGES[(c.lastError ?? "") as keyof typeof WHATSAPP_ERROR_MESSAGES] ?? WHATSAPP_ERROR_MESSAGES.exchange_failed}
            </p>
          ) : null}
        </>
      )}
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
