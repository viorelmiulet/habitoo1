// Acasă: sugestia de conectare WhatsApp Business. Apare doar pentru agentul neconectat,
// când integrarea e configurată; „Nu acum” o ascunde 30 de zile, iar conectarea o face să dispară.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { dismissWhatsappPrompt, getWhatsappPrompt } from "@/lib/whatsapp/whatsapp.functions";
import { WHATSAPP_CARD_ANCHOR, WHATSAPP_PROMPT_TEXT, WHATSAPP_SETTINGS_TAB } from "@/lib/whatsapp/messages";

/** Sub cheia cardului de conectare: conectarea sau deconectarea reîmprospătează și sugestia. */
export const WHATSAPP_PROMPT_QUERY_KEY = ["whatsapp-overview", "prompt"] as const;

export function WhatsappConnectPrompt({ className }: { className?: string }) {
  const qc = useQueryClient();
  const load = useServerFn(getWhatsappPrompt);
  const dismiss = useServerFn(dismissWhatsappPrompt);
  const q = useQuery({ queryKey: WHATSAPP_PROMPT_QUERY_KEY, queryFn: () => load() });
  const later = useMutation({
    mutationFn: (_: void) => dismiss(),
    onSuccess: () => qc.setQueryData(WHATSAPP_PROMPT_QUERY_KEY, { show: false }),
    onError: (e: unknown) => toastError(e),
  });
  // Până se află starea nu arătăm nimic, ca sugestia să nu clipească la agenții conectați.
  if (!q.data?.show) return null;
  return (
    <section
      data-whatsapp-prompt
      className={cn("rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6", className)}
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <MessageCircle className="size-5" aria-hidden />
          </span>
          <p className="min-w-0 text-sm font-medium sm:text-base">{WHATSAPP_PROMPT_TEXT}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Button asChild size="sm" className="btn-lift min-h-11 sm:min-h-9">
            <Link to="/app/settings" search={{ tab: WHATSAPP_SETTINGS_TAB } as never} hash={WHATSAPP_CARD_ANCHOR}>
              Conectează
            </Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 sm:min-h-9"
            onClick={() => later.mutate()}
            disabled={later.isPending}
          >
            Nu acum
          </Button>
        </div>
      </div>
    </section>
  );
}
