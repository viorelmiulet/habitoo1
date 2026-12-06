import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { QrCode, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { InlineLoading } from "@/components/app/LoadingState";
import { toastError } from "@/lib/errors";
import { connectWhatsappGateway, getWhatsappGatewayStatus } from "@/lib/whatsapp/whatsapp.functions";
import {
  WHATSAPP_GATEWAY_CODE_STEPS,
  WHATSAPP_GATEWAY_POLL_MS,
  WHATSAPP_GATEWAY_QR_STEPS,
  WHATSAPP_GATEWAY_REPLACE_TEXT,
  WHATSAPP_NOT_CONFIGURED_MESSAGE,
  shouldPollWhatsappGateway,
} from "@/lib/whatsapp/messages";

const STATUS_KEY = ["whatsapp-gateway-status"] as const;

type Props = {
  /** Secretele gateway-ului există. */
  configured: boolean;
  /** Agentul are acum o conexiune oficială activă, care ar fi înlocuită. */
  officialConnected: boolean;
  /** E singura metodă din card: formularul e deschis direct, fără pasul de alegere. */
  alwaysOpen?: boolean;
  /** Conexiunea s-a schimbat: cardul își recitește starea. */
  onChanged: () => void;
};

/** „Conectare rapidă cu cod QR”: acordul, codul QR sau codul de asociere și starea citită de la gateway. */
export function WhatsappGatewayConnect({ configured, officialConnected, alwaysOpen = false, onChanged }: Props) {
  const qc = useQueryClient();
  const connect = useServerFn(connectWhatsappGateway);
  const readStatus = useServerFn(getWhatsappGatewayStatus);
  const phoneId = useId();
  const [open, setOpen] = useState(alwaysOpen);
  const [byCode, setByCode] = useState(false);
  const [phone, setPhone] = useState("");
  const [active, setActive] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);

  // Codul QR trăiește doar cât e deschis panoul: nu rămâne în memoria aplicației după închidere.
  const status = useQuery({
    queryKey: STATUS_KEY,
    queryFn: () => readStatus(),
    enabled: active,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => {
      if (query.state.status === "error") return false;
      const s = query.state.data?.status;
      return s === undefined || shouldPollWhatsappGateway(s) ? WHATSAPP_GATEWAY_POLL_MS : false;
    },
  });
  const s = status.data;

  const start = useMutation({
    mutationFn: () => connect({ data: byCode ? { pairingPhone: phone.trim() } : {} }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: STATUS_KEY });
      setActive(true);
      onChanged();
    },
    onError: (e: unknown) => toastError(e),
  });

  const isConnected = active && s?.status === "connected";
  useEffect(() => {
    if (!isConnected) return;
    toast.success("WhatsApp a fost conectat.");
    setActive(false);
    setOpen(alwaysOpen);
    onChanged();
  }, [isConnected, alwaysOpen, onChanged]);

  function close() {
    setActive(false);
    setOpen(alwaysOpen);
    qc.removeQueries({ queryKey: STATUS_KEY });
  }
  function generate() {
    if (officialConnected) setConfirmReplace(true);
    else start.mutate();
  }

  const canGenerate = configured && !start.isPending && (!byCode || phone.trim().length > 0);

  return (
    <div className="min-w-0 space-y-3 rounded-lg border p-4" data-whatsapp-gateway>
      <div className="flex items-start gap-3">
        <QrCode className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="font-medium">Conectare rapidă cu cod QR</p>
          <p className="text-sm text-muted-foreground">Asociezi Habitoo ca dispozitiv în WhatsApp de pe telefon.</p>
        </div>
      </div>

      {!open ? (
        <>
          <Button variant="outline" className="btn-lift" onClick={() => setOpen(true)} disabled={!configured}>
            Alege conectarea rapidă
          </Button>
          {!configured ? <p className="text-sm text-muted-foreground">{WHATSAPP_NOT_CONFIGURED_MESSAGE}</p> : null}
        </>
      ) : !active ? (
        <div className="space-y-3">
          {byCode ? (
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor={phoneId}>Numărul tău de WhatsApp</Label>
              <Input
                id={phoneId}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="07xx xxx xxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button className="btn-lift" onClick={generate} disabled={!canGenerate}>
              {start.isPending ? "Se generează…" : byCode ? "Generează codul" : "Generează codul QR"}
            </Button>
            {alwaysOpen ? null : (
              <Button variant="ghost" onClick={close} disabled={start.isPending}>
                Închide
              </Button>
            )}
          </div>
          {!configured ? <p className="text-sm text-muted-foreground">{WHATSAPP_NOT_CONFIGURED_MESSAGE}</p> : null}
          <Button variant="link" className="h-auto p-0" onClick={() => setByCode((v) => !v)} disabled={start.isPending}>
            {byCode ? "Conectează cu codul QR" : "Conectează cu un cod în loc de QR"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3" aria-live="polite">
          {s?.status === "qr_expired" ? (
            <>
              <p className="text-sm font-medium" data-whatsapp-qr-expired>Codul a expirat</p>
              <Button className="btn-lift" onClick={() => start.mutate()} disabled={start.isPending}>
                <RefreshCw className="size-4" /> {start.isPending ? "Se generează…" : "Generează din nou"}
              </Button>
            </>
          ) : byCode && s?.pairingCode ? (
            <>
              <p className="font-mono text-3xl font-semibold tracking-[0.3em]" data-whatsapp-pairing-code>{s.pairingCode}</p>
              <p className="text-sm text-muted-foreground">{WHATSAPP_GATEWAY_CODE_STEPS}</p>
            </>
          ) : !byCode && s?.qr ? (
            <>
              <img
                src={s.qr}
                alt="Cod QR pentru conectarea WhatsApp"
                width={240}
                height={240}
                className="size-60 rounded-lg border bg-white p-2"
                data-whatsapp-qr
              />
              <p className="text-sm text-muted-foreground">{WHATSAPP_GATEWAY_QR_STEPS}</p>
            </>
          ) : status.isError || (s && !shouldPollWhatsappGateway(s.status)) ? (
            <>
              <p className="text-sm text-muted-foreground">Starea conectării nu a putut fi citită.</p>
              <Button variant="outline" onClick={() => start.mutate()} disabled={start.isPending}>
                <RefreshCw className="size-4" /> Generează din nou
              </Button>
            </>
          ) : (
            <InlineLoading />
          )}
          <div>
            <Button variant="ghost" onClick={close}>
              Închide
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmReplace}
        onOpenChange={setConfirmReplace}
        title={WHATSAPP_GATEWAY_REPLACE_TEXT}
        description="Numărul conectat prin Meta va fi deconectat din Habitoo, iar șabloanele lui nu vor mai putea fi folosite. Continui cu conectarea rapidă?"
        confirmLabel="Înlocuiește"
        destructive
        onConfirm={() => start.mutate()}
      />
    </div>
  );
}
