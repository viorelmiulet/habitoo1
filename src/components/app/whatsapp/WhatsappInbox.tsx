import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, MessageCircle, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/app/EmptyState";
import { ListSkeleton } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { cn } from "@/lib/utils";
import { useWhatsappDoorbell, WHATSAPP_QUERY_ROOT } from "@/hooks/use-whatsapp-doorbell";
import { getWhatsappInbox } from "@/lib/whatsapp/inbox.functions";
import {
  filterWhatsappInbox,
  formatInboxTime,
  WHATSAPP_INBOX_NOT_CONNECTED_TEXT,
  WHATSAPP_INBOX_NOT_CONNECTED_TITLE,
  whatsappCreatePrefill,
  whatsappInboxStatusLabel,
  type WhatsappInboxConversation,
} from "@/lib/whatsapp/inbox";
import { WHATSAPP_CARD_ANCHOR, WHATSAPP_SETTINGS_TAB } from "@/lib/whatsapp/messages";
import { WhatsappConversation } from "./WhatsappConversation";

export const WHATSAPP_INBOX_KEY = [WHATSAPP_QUERY_ROOT, "inbox"] as const;
/** Reîmprospătare periodică, pe lângă semnalul live. */
export const WHATSAPP_INBOX_REFRESH_MS = 10_000;

function ConnectButton() {
  return (
    <Button asChild>
      <Link to="/app/settings" search={{ tab: WHATSAPP_SETTINGS_TAB } as never} hash={WHATSAPP_CARD_ANCHOR}>
        Conectează WhatsApp în Setări → Integrări
      </Link>
    </Button>
  );
}

function ConversationHeader({ phone, conv, onBack }: { phone: string; conv: WhatsappInboxConversation | undefined; onBack: () => void }) {
  const prefill = whatsappCreatePrefill({ phone, waName: conv?.waName ?? null });
  return (
    <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-2 sm:flex sm:flex-wrap" data-whatsapp-inbox-header>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Înapoi la conversații" onClick={onBack}>
        <ArrowLeft className="size-5" />
      </Button>
      <div className="min-w-0 sm:mr-auto">
        <h2 className="truncate text-base font-semibold">{conv?.name ?? phone}</h2>
        {conv && conv.name !== phone ? <p className="truncate text-xs text-muted-foreground">{phone}</p> : null}
      </div>
      <div className="col-span-2 flex flex-wrap gap-2">
        {conv?.contactId ? (
          <Button asChild variant="outline" size="sm">
            <Link to="/app/contacts/$id" params={{ id: conv.contactId }} data-whatsapp-inbox-contact>
              <ExternalLink className="size-4" /> Fișa contactului
            </Link>
          </Button>
        ) : null}
        {conv?.leadId ? (
          <Button asChild variant="outline" size="sm">
            <Link to="/app/leads" search={{ lead: conv.leadId }} data-whatsapp-inbox-lead>
              <ExternalLink className="size-4" /> Fișa lead-ului
            </Link>
          </Button>
        ) : null}
        {!conv?.contactId && !conv?.leadId ? (
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/app/contacts" search={prefill} data-whatsapp-inbox-create="contact">
                <UserPlus className="size-4" /> Creează contact
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/app/leads" search={prefill} data-whatsapp-inbox-create="lead">
                <UserPlus className="size-4" /> Creează lead
              </Link>
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Inbox-ul WhatsApp al utilizatorului curent: lista conversațiilor și conversația aleasă. */
export function WhatsappInbox({ selected, onSelect }: { selected: string | null; onSelect: (phone: string | null) => void }) {
  const queryClient = useQueryClient();
  const load = useServerFn(getWhatsappInbox);
  const q = useQuery({ queryKey: WHATSAPP_INBOX_KEY, queryFn: () => load() });
  useWhatsappDoorbell(q.data?.userId);
  const [search, setSearch] = useState("");

  // Lista și conversația deschisă se reîncarcă periodic cât pagina e vizibilă.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void queryClient.invalidateQueries({ queryKey: [WHATSAPP_QUERY_ROOT] });
    }, WHATSAPP_INBOX_REFRESH_MS);
    return () => clearInterval(t);
  }, [queryClient]);

  const all = q.data?.conversations;
  const list = useMemo(() => filterWhatsappInbox(all ?? [], search), [all, search]);

  if (q.isLoading) return <ListSkeleton />;
  if (q.isError || !q.data) return <QueryError error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const viaGateway = d.provider === "web_gateway";

  if (!d.connected && d.conversations.length === 0) {
    return (
      <div data-whatsapp-inbox-not-connected>
        <EmptyState icon={MessageCircle} title={WHATSAPP_INBOX_NOT_CONNECTED_TITLE} description={WHATSAPP_INBOX_NOT_CONNECTED_TEXT} action={<ConnectButton />} />
      </div>
    );
  }

  const current = selected ? d.conversations.find((c) => c.phone === selected) : undefined;

  return (
    <div className="space-y-3">
      {!d.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-card p-3 text-sm" data-whatsapp-inbox-not-connected>
          <span>{WHATSAPP_INBOX_NOT_CONNECTED_TITLE}. Poți citi conversațiile vechi, dar nu poți trimite mesaje.</span>
          <ConnectButton />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]" data-whatsapp-inbox>
        <section aria-label="Conversații WhatsApp" className={cn("min-w-0", selected && "hidden md:block")}>
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Caută după nume sau număr" placeholder="Caută după nume sau număr" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={MessageCircle}
              title={d.conversations.length ? "Nicio conversație găsită" : "Nicio conversație WhatsApp"}
              description={d.conversations.length ? "Încearcă alt nume sau alt număr." : "Mesajele primite pe numărul tău apar aici."}
              compact
            />
          ) : (
            <ul className="max-h-[calc(100dvh-240px)] min-h-[200px] divide-y divide-border overflow-y-auto rounded-[14px] border border-border bg-card">
              {list.map((c) => {
                const status = whatsappInboxStatusLabel(c, viaGateway);
                const active = c.phone === selected;
                return (
                  <li key={c.phone}>
                    <button
                      type="button"
                      data-whatsapp-inbox-item={c.phone}
                      aria-current={active ? "true" : undefined}
                      onClick={() => onSelect(c.phone)}
                      className={cn("grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60", active && "bg-muted")}
                    >
                      <span className={cn("truncate text-sm", c.unread ? "font-semibold" : "font-medium")}>{c.name}</span>
                      <span className="text-[11px] text-muted-foreground">{formatInboxTime(c.lastAt)}</span>
                      <span className={cn("truncate text-xs", c.unread ? "text-foreground" : "text-muted-foreground")}>
                        {c.last.direction === "outbound" ? "Tu: " : ""}
                        {c.last.text}
                      </span>
                      <span className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
                        {status ? <span className={cn(c.last.status === "failed" && "text-destructive")}>{status}</span> : null}
                        {c.unread ? (
                          <span data-whatsapp-inbox-unread className="size-2.5 rounded-full bg-gold" role="img" aria-label={c.unread === 1 ? "1 mesaj necitit" : `${c.unread} mesaje necitite`} />
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Conversația aleasă" className={cn("min-w-0", !selected && "hidden md:block")}>
          {selected ? (
            <>
              <ConversationHeader phone={selected} conv={current} onBack={() => onSelect(null)} />
              <WhatsappConversation key={selected} target={{ phone: selected }} />
            </>
          ) : (
            <EmptyState icon={MessageCircle} title="Alege o conversație" description="Selectează un client din listă ca să vezi mesajele și să răspunzi." />
          )}
        </section>
      </div>
    </div>
  );
}
