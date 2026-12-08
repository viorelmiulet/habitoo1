import { WhatsappIcon } from "@/components/icons/WhatsappIcon";
import { useEffect, useRef, useState } from "react";
import { WHATSAPP_CONNECT_PATH } from "@/lib/whatsapp/messages";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Check, CheckCheck, Clock, FileText, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/app/EmptyState";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { toastError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SuccessCheck, useFreshKeys, useSuccessMarks } from "@/components/motion";
import { useWhatsappDoorbell, WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { getWhatsappConversation, sendWhatsappTextMessage } from "@/lib/whatsapp/messaging.functions";
import { markWhatsappConversationRead } from "@/lib/whatsapp/inbox.functions";
import {
  isWithinWhatsappWindow,
  WHATSAPP_MAX_TEXT,
  WHATSAPP_NO_PHONE_MESSAGE,
  WHATSAPP_NOT_CONNECTED_MESSAGE,
  WHATSAPP_SENT_STATUS_LABELS,
  WHATSAPP_WINDOW_EXPIRED_MESSAGE,
  type WhatsappChatMessage,
  type WhatsappTarget,
} from "@/lib/whatsapp/templates";
import { WhatsappTemplatePicker } from "./WhatsappTemplatePicker";

function StatusMark({ m, viaGateway }: { m: WhatsappChatMessage; viaGateway: boolean }) {
  const label = viaGateway && m.status === "failed" ? "Eșuat" : (WHATSAPP_SENT_STATUS_LABELS[m.status] ?? "Trimis");
  const Icon = m.status === "failed" ? AlertCircle : m.status === "pending" ? Clock : m.status === "delivered" || m.status === "read" ? CheckCheck : Check;
  // Bifa se animă doar când starea se schimbă sub ochii agentului, nu la încărcarea istoricului.
  const first = useRef(m.status);
  const changed = m.status !== first.current;
  return (
    <span
      data-whatsapp-status={m.status}
      className={cn("inline-flex items-center gap-1", m.status === "read" && "text-sky-600 dark:text-sky-400", m.status === "failed" && "text-destructive")}
    >
      <Icon key={m.status} className={cn("size-3.5", changed && "check-pop")} aria-hidden /> {label}
    </span>
  );
}

/** Conversația WhatsApp a agentului cu clientul din fișă (contact sau lead). */
export function WhatsappConversation({ target, initialText }: { target: WhatsappTarget; initialText?: string }) {
  const queryClient = useQueryClient();
  const load = useServerFn(getWhatsappConversation);
  const sendText = useServerFn(sendWhatsappTextMessage);
  const key = [WHATSAPP_QUERY_ROOT, "conversation", target] as const;
  const q = useQuery({ queryKey: key, queryFn: () => load({ data: { target } }) });
  useWhatsappDoorbell(q.data?.userId);

  // Deschiderea conversației marchează citite mesajele primite; insigna din meniu se actualizează.
  const markRead = useServerFn(markWhatsappConversationRead);
  const unread = q.data?.unread ?? 0;
  const targetKey = JSON.stringify(target);
  useEffect(() => {
    if (unread <= 0) return;
    let cancelled = false;
    void Promise.resolve(markRead({ data: { target: JSON.parse(targetKey) as WhatsappTarget } }))
      .then((r) => {
        if (!cancelled && r?.ok) void queryClient.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT] });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [unread, targetKey, markRead, queryClient]);

  // Textul pregătit doar umple câmpul; se trimite numai la apăsarea agentului.
  const [text, setText] = useState(() => (initialText ?? "").slice(0, WHATSAPP_MAX_TEXT));
  const [picker, setPicker] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  const listRef = useRef<HTMLDivElement>(null);
  const count = q.data?.messages.length ?? 0;
  // Doar mesajele sosite după deschidere intră animat; istoricul încărcat rămâne pe loc.
  const isFresh = useFreshKeys(q.data?.messages.map((m) => m.id));
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);

  // Doar prezentare: bifa de succes pe buton, după un mesaj trimis; la eroare rămâne doar toast-ul.
  const sent = useSuccessMarks();
  const send = useMutation({
    mutationFn: (body: string) => sendText({ data: { target, text: body } }),
    onSuccess: () => {
      sent.mark();
      setText("");
      void queryClient.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT, "conversation"] });
    },
    onError: (e) => toastError(e, "Mesajul nu a putut fi trimis."),
  });

  if (q.isLoading) return <InlineLoading />;
  if (q.isError || !q.data) return <QueryError error={q.error} onRetry={() => q.refetch()} compact />;
  const d = q.data;
  // Prin cod QR (WhatsApp Web) nu există fereastra de 24 de ore și nici șabloane.
  const viaGateway = d.provider === "web_gateway";
  const windowOpen = viaGateway || isWithinWhatsappWindow(d.lastInboundAt);
  const canType = d.connected && !!d.phone && windowOpen;
  const submit = () => {
    const body = text.trim();
    if (body && canType && !send.isPending) send.mutate(body);
  };

  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-card" data-whatsapp-conversation>
      <div ref={listRef} className="max-h-[440px] min-h-[160px] space-y-2 overflow-y-auto p-4" aria-live="polite">
        {d.messages.length === 0 ? (
          <EmptyState icon={WhatsappIcon} title="Niciun mesaj WhatsApp" description="Mesajele cu acest client apar aici." compact />
        ) : (
          d.messages.map((m) => {
            const mine = m.direction === "outbound";
            return (
              <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start", isFresh(m.id) && "msg-in")} data-whatsapp-message={m.direction}>
                <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", mine ? "rounded-br-sm bg-primary/10" : "rounded-bl-sm bg-muted")}>
                  {m.templateName ? (
                    <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <FileText className="size-3" aria-hidden /> Șablon · {m.templateName}
                    </p>
                  ) : null}
                  <p className="break-words whitespace-pre-wrap">{m.body ?? (m.messageType ? `[${m.messageType}]` : "[mesaj]")}</p>
                  <p className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-[11px] text-muted-foreground">
                    {m.origin === "phone_app" ? (
                      <span className="inline-flex items-center gap-1">
                        <Smartphone className="size-3" aria-hidden /> de pe telefon
                      </span>
                    ) : null}
                    <span>{formatDateTime(m.at)}</span>
                    {mine ? <StatusMark m={m} viaGateway={viaGateway} /> : null}
                  </p>
                  {m.error ? <p className="mt-1 text-[11px] text-destructive">{m.error}</p> : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-2 border-t border-border p-3">
        {!d.connected ? (
          <p className="text-sm text-muted-foreground" data-whatsapp-not-connected>
            <Link to={WHATSAPP_CONNECT_PATH} className="font-medium text-primary underline">
              {WHATSAPP_NOT_CONNECTED_MESSAGE}
            </Link>
          </p>
        ) : !d.phone ? (
          <p className="text-sm text-muted-foreground">{WHATSAPP_NO_PHONE_MESSAGE}</p>
        ) : (
          <>
            {!windowOpen ? (
              <p className="text-sm text-muted-foreground" data-whatsapp-window-expired>
                {WHATSAPP_WINDOW_EXPIRED_MESSAGE}
              </p>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <Textarea
                aria-label="Mesaj WhatsApp"
                placeholder={windowOpen ? "Scrie un mesaj…" : ""}
                rows={2}
                maxLength={WHATSAPP_MAX_TEXT}
                value={text}
                disabled={!canType || send.isPending}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="flex flex-col gap-2">
                <Button className="btn-lift" disabled={!canType || !text.trim() || send.isPending} onClick={submit}>
                  {sent.has() && !send.isPending ? <SuccessCheck className="size-4" /> : <Send className="size-4" />} {send.isPending ? "Se trimite…" : "Trimite"}
                </Button>
                {viaGateway ? null : (
                  <Button variant="outline" onClick={() => setPicker(true)}>
                    <FileText className="size-4" /> Alege șablon
                  </Button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">Către {d.phone}</p>
          </>
        )}
      </div>
      {viaGateway ? null : <WhatsappTemplatePicker open={picker} onOpenChange={setPicker} target={target} />}
    </div>
  );
}
