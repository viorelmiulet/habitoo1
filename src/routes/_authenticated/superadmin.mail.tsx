import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import DOMPurify from "dompurify";
import {
  Archive,
  ArchiveRestore,
  AlertOctagon,
  ArrowLeft,
  CircleAlert,
  ImageOff,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { PageHeader } from "@/components/app/PageHeader";
import { InlineLoading } from "@/components/app/LoadingState";
import { QueryError } from "@/components/app/QueryError";
import { EmptyState } from "@/components/app/EmptyState";
import { WorkspaceGmailCard } from "@/components/superadmin/WorkspaceGmailCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { appHead } from "@/components/app/app-head";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { sortMessagesNewestFirst } from "@/lib/mail-order";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  getAttachmentUrl,
  getMailboxes,
  getMailMessages,
  getThread,
  getThreads,
  previewMailPurge,
  purgeMailThreads,
  restoreMailThreads,
  setMailThreadRead,
  setMailThreadStatus,
  trashMailThreads,
} from "@/lib/mail-center.functions";
import type {
  MailAttachment,
  MailMailbox,
  MailMessage,
  MailThreadListItem,
} from "@/lib/mail-center.server";

export const Route = createFileRoute("/_authenticated/superadmin/mail")({
  head: () => appHead("Habitoo CRM — email platformă"),
  component: SuperadminMailPage,
});

type Folder = "open" | "archived" | "spam" | "trash" | "sent";
type ThreadFolder = "open" | "archived" | "spam" | "trash";

const FOLDERS: { id: Folder; label: string; icon: typeof Inbox }[] = [
  { id: "open", label: "Primite", icon: Inbox },
  { id: "sent", label: "Trimise", icon: Send },
  { id: "archived", label: "Arhivate", icon: Archive },
  { id: "spam", label: "Spam", icon: AlertOctagon },
  { id: "trash", label: "Coș", icon: Trash2 },
];

type PurgeRequest = { threadIds: string[] } | { all: true };

/** Confirmation with exact counts, computed on the server, before any deletion. */
function PurgeDialog({
  request,
  mailboxId,
  onClose,
  onDone,
}: {
  request: PurgeRequest | null;
  mailboxId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const preview = useServerFn(previewMailPurge);
  const purge = useServerFn(purgeMailThreads);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ["mail", "purge-preview", request, mailboxId],
    queryFn: () =>
      preview({
        data:
          request && "all" in request
            ? { all: true, mailboxId }
            : { threadIds: request?.threadIds ?? [] },
      }),
    enabled: !!request,
    staleTime: 0,
    gcTime: 0,
  });
  const info = query.data;

  const confirm = async () => {
    if (!info?.ok || !info.threadIds.length) return;
    setBusy(true);
    try {
      const res = await purge({ data: { threadIds: info.threadIds } });
      if (!res.ok) toast.error(res.error ?? "Ștergerea a eșuat. Nimic nu a fost șters.");
      else {
        toast.success(
          `Șterse definitiv: ${res.threads} conversații, ${res.messages} mesaje.`,
        );
        onDone();
      }
    } finally {
      setBusy(false);
      onClose();
    }
  };

  return (
    <AlertDialog open={!!request} onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Ștergere definitivă</AlertDialogTitle>
          <AlertDialogDescription>
            {query.isLoading
              ? "Se numără conversațiile…"
              : !info?.ok
                ? (info?.error ?? "Nu se poate calcula ce va fi șters.")
                : !info.threads
                  ? "Coșul este gol."
                  : `Vor fi șterse definitiv ${info.threads} conversații și ${info.messages} mesaje, împreună cu atașamentele lor. Acțiunea nu poate fi anulată.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Anulează</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={busy || !info?.ok || !info.threads}
            onClick={confirm}
          >
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Șterge definitiv
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const DELIVERY_LABELS: Record<string, string> = {
  queued: "În coadă",
  accepted: "Trimis",
  sent: "Trimis",
  delivered: "Livrat",
  received: "Primit",
  temporary_fail: "Eșuat temporar",
  permanent_fail: "Eșuat",
  failed: "Eșuat",
  bounced: "Respins",
  complained: "Reclamație",
  unsubscribed: "Dezabonat",
};

function deliveryBadge(status: string, reason?: string | null) {
  const failed = status === "permanent_fail" || status === "failed" || status === "bounced";
  const tone =
    status === "delivered" || status === "received"
      ? "bg-success/10 text-success border-success/30"
      : failed || status === "complained"
        ? "bg-destructive/10 text-destructive border-destructive/30"
        : status === "temporary_fail"
          ? "bg-warning/10 text-warning border-warning/30"
          : "bg-muted text-muted-foreground border-border";
  return (
    <span className="flex flex-col items-end gap-0.5">
      <Badge variant="outline" className={cn("text-[11px] font-medium", tone)}>
        {DELIVERY_LABELS[status] ?? status}
      </Badge>
      {failed && reason ? (
        <span className="max-w-[16rem] truncate text-[11px] text-destructive" title={reason}>
          {reason}
        </span>
      ) : null}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Igienizare HTML                                                     */
/* ------------------------------------------------------------------ */

/** Numărăm imaginile blocate în timpul igienizării, nu după. */
let blockRemoteImages = true;
let blockedImageCount = 0;
let hooksInstalled = false;

/** Doar scheme inofensive: `javascript:`, `data:` și `vbscript:` cad afară. */
const SAFE_URI = /^(?:https?:|mailto:|tel:|cid:|#|\/)/i;

function installHooks() {
  if (hooksInstalled || typeof window === "undefined") return;
  hooksInstalled = true;

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    const tag = el.tagName?.toUpperCase();

    // Orice atribut de eveniment rămas dispare, indiferent de nume.
    for (const attr of Array.from(el.attributes ?? [])) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
    }

    if (tag === "A") {
      const href = el.getAttribute("href") ?? "";
      if (href && !SAFE_URI.test(href.trim())) el.removeAttribute("href");
      // Linkurile externe se deschid izolat, fără acces la fereastra noastră.
      if (el.getAttribute("href")) {
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    }

    if (tag === "IMG") {
      el.removeAttribute("srcset");
      const src = el.getAttribute("src") ?? "";
      if (src && !SAFE_URI.test(src.trim())) {
        el.removeAttribute("src");
        return;
      }
      // Imaginile la distanță sunt urmăritori de deschidere: implicit nu se
      // încarcă, adresa e păstrată doar ca text până când utilizatorul cere.
      if (blockRemoteImages && /^https?:/i.test(src.trim())) {
        el.removeAttribute("src");
        el.setAttribute("data-blocked-src", src);
        el.setAttribute("alt", el.getAttribute("alt") || "Imagine blocată");
        blockedImageCount += 1;
      } else if (src) {
        el.setAttribute("loading", "lazy");
        el.setAttribute("referrerpolicy", "no-referrer");
      }
    }
  });
}

function sanitizeMailHtml(html: string, showImages: boolean): { html: string; blocked: number } {
  installHooks();
  blockRemoteImages = !showImages;
  blockedImageCount = 0;
  const clean = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      "style",
      "form",
      "input",
      "button",
      "select",
      "textarea",
      "iframe",
      "object",
      "embed",
      "param",
      "applet",
      "script",
      "svg",
      "math",
      "link",
      "meta",
      "base",
      "frame",
      "frameset",
    ],
    FORBID_ATTR: ["srcset", "formaction", "background", "style"],
    ALLOW_DATA_ATTR: false,
    ADD_ATTR: ["target", "rel", "data-blocked-src", "loading", "referrerpolicy"],
  });
  return { html: clean, blocked: blockedImageCount };
}

/* ------------------------------------------------------------------ */
/* Filtre de căutare                                                   */
/* ------------------------------------------------------------------ */

type MailFilters = {
  /** Text liber: expeditor, destinatar, subiect, conținut. */
  q: string;
  unreadOnly: boolean;
  withAttachments: boolean;
  /** Interval pe data ultimului mesaj (input `date`, format YYYY-MM-DD). */
  from: string;
  to: string;
};

const EMPTY_FILTERS: MailFilters = {
  q: "",
  unreadOnly: false,
  withAttachments: false,
  from: "",
  to: "",
};

/** `2026-09-11` -> ISO la începutul/sfârșitul zilei, ca intervalul să fie inclusiv. */
function dayBoundary(value: string, end: boolean): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function MailSearchBar({
  filters,
  onChange,
}: {
  filters: MailFilters;
  onChange: (next: MailFilters) => void;
}) {
  const [term, setTerm] = useState(filters.q);
  const active =
    filters.q || filters.unreadOnly || filters.withAttachments || filters.from || filters.to;

  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onChange({ ...filters, q: term.trim() });
      }}
    >
      <div className="min-w-56 flex-1 space-y-1.5">
        <Label htmlFor="mail-search">Caută</Label>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="mail-search"
            className="pl-8"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Expeditor, destinatar, subiect sau conținut"
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mail-from">De la data</Label>
        <Input
          id="mail-from"
          type="date"
          className="w-40"
          value={filters.from}
          onChange={(e) => onChange({ ...filters, from: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mail-to">Până la data</Label>
        <Input
          id="mail-to"
          type="date"
          className="w-40"
          value={filters.to}
          onChange={(e) => onChange({ ...filters, to: e.target.value })}
        />
      </div>
      <Button type="submit" size="sm">
        <Search className="mr-1.5 h-4 w-4" /> Caută
      </Button>
      <Button
        type="button"
        variant={filters.unreadOnly ? "default" : "outline"}
        size="sm"
        onClick={() => onChange({ ...filters, unreadOnly: !filters.unreadOnly })}
      >
        <Mail className="mr-1.5 h-4 w-4" /> Necitite
      </Button>
      <Button
        type="button"
        variant={filters.withAttachments ? "default" : "outline"}
        size="sm"
        onClick={() => onChange({ ...filters, withAttachments: !filters.withAttachments })}
      >
        <Paperclip className="mr-1.5 h-4 w-4" /> Cu atașamente
      </Button>
      {active && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setTerm("");
            onChange(EMPTY_FILTERS);
          }}
        >
          <X className="mr-1.5 h-4 w-4" /> Golește
        </Button>
      )}
    </form>
  );
}

function SuperadminMailPage() {
  const queryClient = useQueryClient();
  const loadMailboxes = useServerFn(getMailboxes);

  const mailboxesQuery = useQuery({
    queryKey: ["mail", "mailboxes"],
    queryFn: () => loadMailboxes(),
  });
  const mailboxes = useMemo(() => mailboxesQuery.data?.mailboxes ?? [], [mailboxesQuery.data]);

  const [mailboxId, setMailboxId] = useState<string | null>(null);
  const [folder, setFolder] = useState<Folder>("open");
  const [page, setPage] = useState(0);
  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const [filters, setFilters] = useState<MailFilters>(EMPTY_FILTERS);

  // Aleg implicit prima căsuță activă, ca lista să nu pornească goală.
  useEffect(() => {
    if (mailboxId === null && mailboxes.length) {
      setMailboxId((mailboxes.find((m) => m.is_active) ?? mailboxes[0])!.id);
    }
  }, [mailboxes, mailboxId]);

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["mail"] });
  };

  if (mailboxesQuery.isError) {
    return (
      <>
        <PageHeader
          title="Email platformă"
          description="Arhiva căsuței de e-mail a platformei."
        />
        <QueryError error={mailboxesQuery.error} onRetry={() => mailboxesQuery.refetch()} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Email platformă"
        description="Arhiva căsuței de e-mail a platformei, doar pentru Superadmin."
        actions={
          <Button variant="outline" size="sm" onClick={refreshAll}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Reîmprospătează
          </Button>
        }
      />

      <div className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-sm">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="text-muted-foreground">
          Această căsuță este o arhivă, doar pentru citire: din această pagină nu se mai trimit și nu se mai
          primesc e-mailuri. Mesajele și atașamentele păstrate rămân aici. Pentru corespondența platformei
          folosește contul Gmail Habitoo de mai jos.
        </p>
      </div>

      <WorkspaceGmailCard />

      {mailboxesQuery.isLoading ? (
        <InlineLoading label="Se încarcă căsuțele de email…" />
      ) : !mailboxes.length ? (
        <EmptyState
          icon={Mail}
          title="Nicio căsuță configurată"
          description="Arhiva nu are nicio căsuță de e-mail."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Căsuțe + dosare */}
          <aside className="space-y-4">
            <div className="space-y-1.5">
              <Label>Căsuță</Label>
              <Select
                value={mailboxId ?? ""}
                onValueChange={(v) => {
                  setMailboxId(v);
                  setSelectedThread(null);
                  setPage(0);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Alege căsuța" />
                </SelectTrigger>
                <SelectContent>
                  {mailboxes.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.address}
                      {!m.is_active ? " (inactivă)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <nav className="space-y-1">
              {FOLDERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFolder(f.id);
                    setPage(0);
                    setSelectedThread(null);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    folder === f.id
                      ? "bg-accent/15 text-accent-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <f.icon className="h-4 w-4" />
                  {f.label}
                </button>
              ))}
            </nav>
          </aside>

          {/* Listă + detaliu */}
          <div className="min-w-0 space-y-3">
            {folder !== "sent" && !selectedThread && (
              <MailSearchBar
                filters={filters}
                onChange={(next) => {
                  setFilters(next);
                  setPage(0);
                }}
              />
            )}
            {folder === "sent" ? (
              <SentList
                mailboxId={mailboxId}
                page={page}
                setPage={setPage}
                onOpenThread={setSelectedThread}
              />
            ) : selectedThread ? (
              <ThreadView
                threadId={selectedThread}
                onBack={() => setSelectedThread(null)}
                onChanged={refreshAll}
              />
            ) : (
              <ThreadList
                mailboxId={mailboxId}
                status={folder}
                filters={filters}
                page={page}
                setPage={setPage}
                onOpen={(id) => setSelectedThread(id)}
                onChanged={refreshAll}
              />
            )}
          </div>
        </div>
      )}

    </>
  );
}

/* ------------------------------------------------------------------ */
/* Lista de conversații                                                */
/* ------------------------------------------------------------------ */

function ThreadList({
  mailboxId,
  status,
  filters,
  page,
  setPage,
  onOpen,
  onChanged,
}: {
  mailboxId: string | null;
  status: ThreadFolder;
  filters: MailFilters;
  page: number;
  setPage: (p: number) => void;
  onOpen: (threadId: string) => void;
  onChanged: () => void;
}) {
  const load = useServerFn(getThreads);
  const trash = useServerFn(trashMailThreads);
  const restore = useServerFn(restoreMailThreads);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [purgeRequest, setPurgeRequest] = useState<PurgeRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const args = {
    mailboxId,
    status,
    page,
    q: filters.q || null,
    unreadOnly: filters.unreadOnly,
    hasAttachments: filters.withAttachments ? true : null,
    from: dayBoundary(filters.from, false),
    to: dayBoundary(filters.to, true),
  };
  const query = useQuery({
    queryKey: ["mail", "threads", args],
    queryFn: () => load({ data: args }),
    enabled: !!mailboxId,
  });

  // Selecția nu supraviețuiește schimbării de dosar, pagină sau filtre.
  const argsKey = JSON.stringify(args);
  useEffect(() => setSelected(new Set()), [argsKey]);

  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (query.isLoading) return <InlineLoading label="Se încarcă conversațiile…" />;

  const threads = query.data?.threads ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 50));
  const filtered = !!(
    filters.q ||
    filters.unreadOnly ||
    filters.withAttachments ||
    filters.from ||
    filters.to
  );
  const ids = [...selected];
  const allSelected = threads.length > 0 && threads.every((t) => selected.has(t.id));

  const run = async (action: "trash" | "restore") => {
    setBusy(true);
    try {
      const fn = action === "trash" ? trash : restore;
      const res = await fn({ data: { threadIds: ids } });
      if (!res.ok) toast.error(res.error ?? "Acțiunea a eșuat.");
      else {
        toast.success(
          action === "trash"
            ? `${res.count} conversații mutate în Coș.`
            : `${res.count} conversații restaurate.`,
        );
        setSelected(new Set());
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      {threads.length > 0 && (
        <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <Checkbox
            checked={allSelected}
            onCheckedChange={(v) =>
              setSelected(v ? new Set(threads.map((t) => t.id)) : new Set())
            }
            aria-label="Selectează toate"
          />
          {ids.length ? `${ids.length} selectate` : "Selectează"}
        </label>
      )}
      {status !== "trash" ? (
        <Button
          variant="outline"
          size="sm"
          disabled={!ids.length || busy}
          onClick={() => run("trash")}
        >
          <Trash2 className="mr-1.5 h-4 w-4" /> Șterge
        </Button>
      ) : (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={!ids.length || busy}
            onClick={() => run("restore")}
          >
            <ArchiveRestore className="mr-1.5 h-4 w-4" /> Restaurează
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!ids.length || busy}
            onClick={() => setPurgeRequest({ threadIds: ids })}
          >
            <Trash2 className="mr-1.5 h-4 w-4" /> Șterge definitiv
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="ml-auto"
            disabled={!total || busy}
            onClick={() => setPurgeRequest({ all: true })}
          >
            Golește coșul
          </Button>
        </>
      )}
    </div>
  );

  const dialog = (
    <PurgeDialog
      request={purgeRequest}
      mailboxId={mailboxId}
      onClose={() => setPurgeRequest(null)}
      onDone={() => {
        setSelected(new Set());
        onChanged();
      }}
    />
  );

  if (!threads.length) {
    return (
      <EmptyState
        icon={status === "trash" ? Trash2 : Inbox}
        title={filtered ? "Nicio conversație găsită" : "Nicio conversație"}
        description={
          filtered
            ? "Încearcă alt text de căutare sau golește filtrele."
            : status === "open"
              ? "Emailurile primite vor apărea aici."
              : status === "trash"
                ? "Coșul este gol."
                : "Nimic în acest dosar."
        }
      />
    );
  }

  return (
    <div className="space-y-2">
      {toolbar}
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {threads.map((t, i) => (
          <ThreadRow
            key={t.id}
            thread={t}
            first={i === 0}
            onOpen={() => onOpen(t.id)}
            selected={selected.has(t.id)}
            onSelect={(on) => {
              const next = new Set(selected);
              if (on) next.add(t.id);
              else next.delete(t.id);
              setSelected(next);
            }}
          />
        ))}
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Pagina {page + 1} din {totalPages} · {total} conversații
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Următor
            </Button>
          </div>
        </div>
      )}
      {dialog}
    </div>
  );
}

function ThreadRow({
  thread,
  first,
  onOpen,
  selected,
  onSelect,
}: {
  thread: MailThreadListItem;
  first: boolean;
  onOpen: () => void;
  selected: boolean;
  onSelect: (on: boolean) => void;
}) {
  const counterpart =
    thread.participants.find((p) => !p.endsWith("@mail.habitoo.ro")) ??
    thread.participants[0] ??
    "—";
  const unread = thread.unread_count > 0;
  return (
    <div
      className={cn(
        "flex w-full items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60",
        !first && "border-t border-border",
      )}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={(v) => onSelect(v === true)}
        aria-label="Selectează conversația"
      />
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            unread ? "bg-accent/20 text-accent-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          {counterpart.slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span
              className={cn(
                "truncate text-sm",
                unread ? "font-semibold text-foreground" : "font-medium text-foreground/90",
              )}
            >
              {counterpart}
            </span>
            {unread && (
              <Badge className="bg-accent text-accent-foreground">{thread.unread_count} noi</Badge>
            )}
            {thread.has_attachments && <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />}
          </span>
          <span
            className={cn(
              "block truncate text-sm",
              unread ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {thread.subject || "(fără subiect)"}
          </span>
          {thread.preview && (
            <span className="block truncate text-xs text-muted-foreground">{thread.preview}</span>
          )}
        </span>
        <span className="shrink-0 text-right text-xs text-muted-foreground">
          {thread.last_message_at ? formatDateTime(thread.last_message_at) : ""}
          {thread.trashed_at && (
            <span className="block">Mutată în Coș: {formatDateTime(thread.trashed_at)}</span>
          )}
        </span>
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Trimise                                                             */
/* ------------------------------------------------------------------ */

function SentList({
  mailboxId,
  page,
  setPage,
  onOpenThread,
}: {
  mailboxId: string | null;
  page: number;
  setPage: (p: number) => void;
  onOpenThread: (threadId: string) => void;
}) {
  const load = useServerFn(getMailMessages);
  const query = useQuery({
    queryKey: ["mail", "sent", mailboxId, page],
    queryFn: () => load({ data: { mailboxId, direction: "outbound", page } }),
    enabled: !!mailboxId,
  });

  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (query.isLoading) return <InlineLoading label="Se încarcă mesajele trimise…" />;

  const messages = query.data?.messages ?? [];
  if (!messages.length) {
    return (
      <EmptyState
        icon={Send}
        title="Niciun email trimis"
        description="Mesajele trimise din această căsuță vor apărea aici."
      />
    );
  }

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        {messages.map((m, i) => (
          <button
            key={m.id}
            type="button"
            disabled={!m.thread_id}
            onClick={() => m.thread_id && onOpenThread(m.thread_id)}
            className={cn(
              "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 disabled:cursor-default",
              i > 0 && "border-t border-border",
            )}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Send className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                Către: {m.to_emails.join(", ")}
              </span>
              <span className="block truncate text-sm text-muted-foreground">
                {m.subject || "(fără subiect)"}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {deliveryBadge(m.delivery_status)}
              <span className="text-xs text-muted-foreground">
                {formatDateTime(m.sent_at ?? m.created_at)}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={messages.length < 50}
          onClick={() => setPage(page + 1)}
        >
          Următor
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Conversație deschisă                                                */
/* ------------------------------------------------------------------ */

function ThreadView({
  threadId,
  onBack,
  onChanged,
}: {
  threadId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const load = useServerFn(getThread);
  const markRead = useServerFn(setMailThreadRead);
  const setStatus = useServerFn(setMailThreadStatus);
  const getUrl = useServerFn(getAttachmentUrl);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["mail", "thread", threadId],
    queryFn: () => load({ data: { threadId } }),
  });

  const thread = query.data?.thread;
  // Cel mai nou mesaj primul; sortăm o copie, niciodată datele din cache.
  const messages = useMemo(
    () => sortMessagesNewestFirst(query.data?.messages ?? []),
    [query.data],
  );
  const attachments = query.data?.attachments ?? [];

  // La deschidere marcăm ca citit; contoarele se recalculează în baza de date.
  useEffect(() => {
    if (thread && thread.unread_count > 0) {
      void markRead({ data: { threadId, read: true } }).then(() => {
        void queryClient.invalidateQueries({ queryKey: ["mail", "threads"] });
      });
    }
  }, [thread, threadId, markRead, queryClient]);

  const changeStatus = async (status: "open" | "archived" | "spam") => {
    const res = await setStatus({ data: { threadId, status } });
    if (res.error) toast.error(res.error);
    else {
      toast.success(
        status === "open"
          ? "Conversația a fost redeschisă."
          : status === "archived"
            ? "Conversația a fost arhivată."
            : "Conversația a fost mutată în spam.",
      );
      onChanged();
      onBack();
    }
  };

  const trashFn = useServerFn(trashMailThreads);
  const restoreFn = useServerFn(restoreMailThreads);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const trashAction = async (action: "trash" | "restore") => {
    const fn = action === "trash" ? trashFn : restoreFn;
    const res = await fn({ data: { threadIds: [threadId] } });
    if (!res.ok) toast.error(res.error ?? "Acțiunea a eșuat.");
    else {
      toast.success(
        action === "trash" ? "Conversația a fost mutată în Coș." : "Conversația a fost restaurată.",
      );
      onChanged();
      onBack();
    }
  };

  const downloadAttachment = async (attachmentId: string) => {
    const res = await getUrl({ data: { attachmentId } });
    if (res.error || !res.url) toast.error(res.error ?? "Linkul nu a putut fi generat.");
    else window.open(res.url, "_blank", "noopener");
  };

  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  if (query.isLoading || !thread) return <InlineLoading label="Se încarcă conversația…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Înapoi
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">
          {thread.subject || "(fără subiect)"}
        </h2>
        {thread.status === "trash" ? (
          <>
            <Button variant="outline" size="sm" onClick={() => trashAction("restore")}>
              <ArchiveRestore className="mr-1.5 h-4 w-4" /> Restaurează
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPurgeOpen(true)}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Șterge definitiv
            </Button>
          </>
        ) : thread.status !== "open" ? (
          <Button variant="outline" size="sm" onClick={() => changeStatus("open")}>
            <ArchiveRestore className="mr-1.5 h-4 w-4" /> Redeschide
          </Button>
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={() => changeStatus("archived")}>
              <Archive className="mr-1.5 h-4 w-4" /> Arhivează
            </Button>
            <Button variant="outline" size="sm" onClick={() => changeStatus("spam")}>
              <AlertOctagon className="mr-1.5 h-4 w-4" /> Spam
            </Button>
          </>
        )}
        {thread.status !== "trash" && (
          <Button variant="outline" size="sm" onClick={() => trashAction("trash")}>
            <Trash2 className="mr-1.5 h-4 w-4" /> Șterge
          </Button>
        )}
        <PurgeDialog
          request={purgeOpen ? { threadIds: [threadId] } : null}
          mailboxId={thread.mailbox_id}
          onClose={() => setPurgeOpen(false)}
          onDone={() => {
            onChanged();
            onBack();
          }}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            const res = await markRead({ data: { threadId, read: false } });
            if (res.error) toast.error(res.error);
            else {
              toast.success("Marcată ca necitită.");
              void queryClient.invalidateQueries({ queryKey: ["mail", "threads"] });
            }
          }}
        >
          <Mail className="mr-1.5 h-4 w-4" /> Necitită
        </Button>
      </div>

      <div className="space-y-3">
        {messages.map((m) => (
          <MessageCard
            key={m.id}
            message={m}
            attachments={attachments.filter((a) => a.message_id === m.id)}
            onDownload={downloadAttachment}
          />
        ))}
      </div>
    </div>
  );
}

export function MessageCard({
  message,
  attachments,
  onDownload,
}: {
  message: MailMessage;
  attachments: MailAttachment[];
  onDownload: (id: string) => void;
}) {
  const inbound = message.direction === "inbound";
  const [showImages, setShowImages] = useState(false);
  const rendered = useMemo(
    () => (message.html_body ? sanitizeMailHtml(message.html_body, showImages) : null),
    [message.html_body, showImages],
  );
  const html = rendered?.html ?? null;
  const text = message.stripped_text || message.text_body;

  return (
    <article
      className={cn(
        "rounded-xl border p-4",
        inbound ? "border-border bg-surface" : "border-accent/30 bg-accent/5",
      )}
    >
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground",
            inbound ? "bg-muted" : "bg-accent/15 text-accent-foreground",
          )}
        >
          {inbound ? <MailOpen className="h-4 w-4" /> : <Send className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">
            {message.from_name
              ? `${message.from_name} <${message.from_email}>`
              : message.from_email}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            Către: {message.to_emails.join(", ")}
            {message.cc_emails.length ? ` · CC: ${message.cc_emails.join(", ")}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {deliveryBadge(message.delivery_status)}
          <span className="text-xs text-muted-foreground">
            {formatDateTime(message.received_at ?? message.sent_at ?? message.created_at)}
          </span>
        </div>
      </header>

      {html ? (
        <>
          {!showImages && (rendered?.blocked ?? 0) > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <ImageOff className="h-3.5 w-3.5" />
              <span>
                {rendered!.blocked} imagini externe au fost blocate (pot semnala expeditorului că ai
                deschis mesajul).
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-7"
                onClick={() => setShowImages(true)}
              >
                Afișează imaginile
              </Button>
            </div>
          )}
          <div
            className="prose prose-sm max-w-none overflow-x-auto text-foreground [&_a]:text-accent-foreground [&_img]:max-w-full"
            // HTML sanitizat cu DOMPurify mai sus — singura cale de randare.
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </>
      ) : (
        <p className="whitespace-pre-wrap text-sm text-foreground/90">{text || "(mesaj gol)"}</p>
      )}

      {message.last_error && (
        <p className="mt-2 rounded-[12px] bg-danger-tint px-3 py-2 text-xs text-destructive">
          Eroare livrare: {message.last_error}
        </p>
      )}

      {attachments.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
          {attachments.map((a) => (
            <Button
              key={a.id}
              variant="outline"
              size="sm"
              disabled={a.status !== "stored"}
              title={a.status !== "stored" ? (a.rejected_reason ?? "Indisponibil") : a.filename}
              onClick={() => onDownload(a.id)}
            >
              <Paperclip className="mr-1.5 h-3.5 w-3.5" />
              <span className="max-w-48 truncate">{a.filename}</span>
              <span className="ml-1 text-xs text-muted-foreground">
                ({Math.ceil(a.size_bytes / 1024)} KB)
              </span>
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}

