/**
 * Panoul asistentului AI unic, deschis din bula din colț pe orice pagină din
 * /app. Înlocuiește paginile Habitoo AI, AI CRM, Habitoo Manager și AI
 * Marketing, dar folosește aceleași funcții de server: regulile de acces, de
 * aprobare și consumul de credite rămân ale lor. Interfața nu vede providerul,
 * cheile sau prompturile.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, History, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  AssistantApprovalCard,
  crmApprovalView,
  managerApprovalView,
} from "@/components/app/ai/AssistantApprovalCard";
import { LISTING_CHECK_EVENT } from "@/components/app/listing-check-event";
import { AiRobot } from "./AiRobot";
import { HabiRing, HabiTyping, TypedAnswer } from "./HabiMotion";
import { setAssistantBusy, takeAssistantDraft, useAssistantDraft } from "./assistant-store";
import {
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  sendAiMessage,
  type AIResponseLike,
} from "@/lib/ai/ai-client";
import {
  askCrmAgent,
  decideCrmAction,
  listCrmAgentRuns,
  type CrmAgentRun,
  type CrmAgentTurn,
} from "@/lib/ai/agents/crm/crm-client";
import {
  decideManagerPlan,
  listManagerPlans,
  runManagerPlan,
  type ManagerDecisionResult,
  type ManagerRun,
  type ManagerTurn,
} from "@/lib/ai/agents/manager/manager-client";
import { generateMarketing, type MarketingTurn } from "@/lib/ai/agents/marketing/marketing-client";
import {
  assistantSuggestions,
  routeAssistantMessage,
  type AssistantPage,
  type AssistantRoute,
} from "@/lib/ai/assistant/assistant";
import { CHAT_ERROR, crmDecisionText, managerDecisionText, managerText, marketingText, NOT_SAVED } from "@/lib/ai/assistant/turn-text";

type Entry = {
  role: "user" | "assistant";
  content: string;
  warnings?: string[];
  /** Mențiune sub mesaj (ex.: propunere nesalvată). */
  note?: string;
  /** Textul pus în clipboard de butonul „Copiază”. */
  copy?: string;
  /** Răspuns primit acum (nu din istoric): apare cuvânt cu cuvânt, o singură dată. */
  fresh?: boolean;
};

type Pending = { source: "crm"; run: CrmAgentRun } | { source: "manager"; run: ManagerRun };

type Outcome = {
  entries: Entry[];
  pending?: Pending | null;
  error?: string;
};

/** Conversația deschisă ultima dată pe acest dispozitiv; serverul o arată numai celui care o deține. */
const CURRENT_CONVERSATION_KEY = "habi:conversation";

function rememberConversation(id: string | null) {
  try {
    if (id) window.localStorage.setItem(CURRENT_CONVERSATION_KEY, id);
    else window.localStorage.removeItem(CURRENT_CONVERSATION_KEY);
  } catch {
    // Fără stocare locală, conversația curentă se reia din „Istoric”.
  }
}

function rememberedConversation(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_CONVERSATION_KEY);
  } catch {
    return null;
  }
}

/** Un răspuns nou se scrie o singură dată; la reafișare (panou redeschis) apare întreg. */
function AssistantAnswer({ entry, seen, onStep }: { entry: Entry; seen: WeakSet<Entry>; onStep: () => void }) {
  const [animate] = useState(() => entry.fresh === true && !seen.has(entry));
  useEffect(() => {
    seen.add(entry);
  }, [entry, seen]);
  return <TypedAnswer content={entry.content} animate={animate} onStep={onStep} />;
}

export function AiAssistantPanel({
  open,
  onOpenChange,
  page,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: AssistantPage;
}) {
  const queryClient = useQueryClient();
  const send = useServerFn(sendAiMessage);
  const fetchConversations = useServerFn(listAiConversations);
  const fetchConversation = useServerFn(getAiConversation);
  const removeConversation = useServerFn(deleteAiConversation);
  const askCrm = useServerFn(askCrmAgent);
  const decideCrm = useServerFn(decideCrmAction);
  const fetchCrmRuns = useServerFn(listCrmAgentRuns);
  const runPlan = useServerFn(runManagerPlan);
  const decidePlan = useServerFn(decideManagerPlan);
  const fetchPlans = useServerFn(listManagerPlans);
  const generate = useServerFn(generateMarketing);

  const [input, setInput] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [toDelete, setToDelete] = useState<{ id: string; title: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Text pregătit din căutarea din bara de sus: ajunge în câmp, fără să fie trimis.
  const draft = useAssistantDraft();
  useEffect(() => {
    if (draft === null) return;
    const text = takeAssistantDraft();
    if (text === null) return;
    setInput(text.slice(0, 4000));
    setShowHistory(false);
  }, [draft]);

  const historyOpen = open && showHistory;
  const conversations = useQuery({
    queryKey: ["ai", "conversations"],
    queryFn: () => fetchConversations(),
    enabled: historyOpen,
  });
  const crmRuns = useQuery({
    queryKey: ["ai-crm", "runs"],
    queryFn: () => fetchCrmRuns(),
    enabled: historyOpen,
  });
  const plans = useQuery({
    queryKey: ["manager", "plans"],
    queryFn: () => fetchPlans(),
    enabled: historyOpen,
  });

  async function runTurn(text: string, route: AssistantRoute, typed: boolean): Promise<Outcome> {
    if (route.kind === "crm") {
      const result = (await askCrm({
        data: { question: text, leadId: page.leadId, contactId: page.contactId, conversationId },
      })) as CrmAgentTurn;
      if (result.conversationId) setConversationId(result.conversationId);
      if (result.status !== "ok") {
        return { entries: [], error: result.message ?? CHAT_ERROR };
      }
      return {
        entries: [{ role: "assistant", content: result.answer, warnings: result.warnings }],
        pending: result.run?.status === "suspended" ? { source: "crm", run: result.run } : null,
      };
    }
    if (route.kind === "manager") {
      const result = (await runPlan({
        data: { request: text, propertyIds: page.propertyId ? [page.propertyId] : [], conversationId },
      })) as ManagerTurn;
      if (result.conversationId) setConversationId(result.conversationId);
      if (!result.run) return { entries: [], error: result.message ?? CHAT_ERROR };
      const outcome: Outcome = {
        entries: [{ role: "assistant", content: managerText(result.run) }],
        pending: managerApprovalView(result.run) ? { source: "manager", run: result.run } : null,
      };
      if (result.status !== "ok" && result.message) outcome.error = result.message;
      return outcome;
    }
    if (route.kind === "marketing" && page.propertyId) {
      const result = (await generate({
        data: {
          propertyIds: [page.propertyId],
          channel: route.channel,
          contentType: route.contentType,
          tone: "professional",
          length: "standard",
          notes: typed ? text : null,
          conversationId,
          message: text,
        },
      })) as MarketingTurn;
      if (result.conversationId) setConversationId(result.conversationId);
      const results = result.run?.results ?? [];
      if (results.length === 0) {
        return {
          entries: [],
          error: result.message ?? result.run?.message ?? "Textul nu a putut fi generat.",
        };
      }
      return {
        entries: results.map((item) => {
          const content = marketingText(item.content);
          return { role: "assistant" as const, content, copy: content, note: NOT_SAVED };
        }),
      };
    }
    const response = (await send({
      data: { message: text, conversationId, propertyId: page.propertyId },
    })) as AIResponseLike;
    if (response.conversationId) setConversationId(response.conversationId);
    if (response.status !== "ok") return { entries: [], error: response.message ?? CHAT_ERROR };
    return {
      entries: [{ role: "assistant", content: response.answer, warnings: response.warnings }],
    };
  }

  const turn = useMutation({
    mutationFn: (input: { text: string; route: AssistantRoute; typed: boolean }) =>
      runTurn(input.text, input.route, input.typed),
    onSuccess: (outcome) => {
      setEntries((prev) => [...prev, ...outcome.entries.map((entry) => ({ ...entry, fresh: true }))]);
      if (outcome.pending !== undefined) setPending(outcome.pending);
      setError(outcome.error ?? null);
      void queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-crm", "runs"] });
      void queryClient.invalidateQueries({ queryKey: ["manager", "plans"] });
    },
    onError: () =>
      setError("Serviciul AI nu a putut finaliza cererea. Datele CRM nu au fost modificate."),
  });

  const decision = useMutation({
    mutationFn: async (input: { pending: Pending; approved: boolean }): Promise<Outcome> => {
      const data = { runId: input.pending.run.id, approved: input.approved };
      if (input.pending.source === "crm") {
        const result = (await decideCrm({ data })) as
          | { ok: true; run: CrmAgentRun }
          | { ok: false; message: string };
        if (!result.ok) return { entries: [], pending: null, error: result.message };
        return { entries: [{ role: "assistant", content: crmDecisionText(result.run) }], pending: null };
      }
      const result = (await decidePlan({ data })) as ManagerDecisionResult;
      if (!result.ok) return { entries: [], pending: null, error: result.message };
      const content = managerDecisionText(result.run);
      return {
        entries: [{ role: "assistant", content }],
        pending: managerApprovalView(result.run) ? { source: "manager", run: result.run } : null,
      };
    },
    onSuccess: (outcome) => {
      setEntries((prev) => [...prev, ...outcome.entries.map((entry) => ({ ...entry, fresh: true }))]);
      setPending(outcome.pending ?? null);
      setError(outcome.error ?? null);
      void queryClient.invalidateQueries({ queryKey: ["ai-crm", "runs"] });
      void queryClient.invalidateQueries({ queryKey: ["manager", "plans"] });
      void queryClient.invalidateQueries({ queryKey: ["property"] });
    },
    onError: () => setError("Acțiunea nu a putut fi procesată. Datele CRM nu au fost modificate."),
  });

  const openConversation = useMutation({
    mutationFn: (input: { id: string; restore?: boolean }) => fetchConversation({ data: { conversationId: input.id } }),
    onSuccess: (rows, input) => {
      // La redeschidere: o conversație care nu mai există (sau nu este a acestui utilizator) nu se reia.
      if (input.restore && rows.length === 0) {
        rememberConversation(null);
        return;
      }
      setConversationId(input.id);
      setEntries(rows.map((row) => ({ role: row.role, content: row.content })));
      setPending(null);
      setError(null);
      setShowHistory(false);
    },
    onError: (_error, input) => {
      if (!input.restore) setError("Conversația nu a putut fi încărcată.");
    },
  });

  // Conversația curentă se ține minte și se reia la redeschiderea ferestrei.
  useEffect(() => {
    if (conversationId) rememberConversation(conversationId);
  }, [conversationId]);
  const restored = useRef(false);
  const restore = openConversation.mutate;
  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    if (conversationId !== null || entries.length > 0) return;
    const id = rememberedConversation();
    if (id && /^[0-9a-f-]{36}$/i.test(id)) restore({ id, restore: true });
  }, [open, conversationId, entries.length, restore]);

  const deleteConversation = useMutation({
    mutationFn: (id: string) => removeConversation({ data: { conversationId: id } }),
    onSuccess: (result, id) => {
      setToDelete(null);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (id === conversationId) newConversation();
      toast.success("Conversația a fost ștearsă.");
      void queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
    },
    onError: () => {
      setToDelete(null);
      toast.error("Conversația nu a putut fi ștearsă.");
    },
  });

  const busy = turn.isPending || decision.isPending || openConversation.isPending;

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [entries, pending, busy]);

  // Doar prezentare: bula din colț află că Habi lucrează; răspunsurile deja afișate nu se mai animă.
  useEffect(() => {
    setAssistantBusy(busy);
    return () => setAssistantBusy(false);
  }, [busy]);
  const typed = useRef(new WeakSet<Entry>());
  const scrollToEnd = () => endRef.current?.scrollIntoView?.({ block: "end" });

  function submit(message: string, forced?: AssistantRoute) {
    const text = message.trim();
    if (text === "" || busy) return;
    const route = forced ?? routeAssistantMessage(text, page);
    if (route.kind === "listing_check") {
      onOpenChange(false);
      window.dispatchEvent(new CustomEvent(LISTING_CHECK_EVENT));
      return;
    }
    setShowHistory(false);
    setEntries((prev) => [...prev, { role: "user", content: text }]);
    setInput("");
    setError(null);
    turn.mutate({ text, route, typed: !forced });
  }

  function newConversation() {
    rememberConversation(null);
    setConversationId(null);
    setEntries([]);
    setPending(null);
    setError(null);
    setShowHistory(false);
  }

  const suggestions = assistantSuggestions(page);
  const approval = pending
    ? pending.source === "crm"
      ? crmApprovalView(pending.run)
      : managerApprovalView(pending.run)
    : null;
  const waitingCrm = (crmRuns.data ?? []).filter((run) => run.status === "suspended");
  const waitingPlans = (plans.data ?? []).filter((run) => run.status === "suspended");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="assistant-panel"
        className="flex h-dvh w-screen max-w-none flex-col gap-0 p-0 sm:w-[460px] sm:max-w-[460px]"
      >
        <SheetHeader className="space-y-2 border-b border-border px-4 py-3 pr-14 text-left">
          <SheetTitle className="flex items-center gap-3 text-base">
            <span className="relative grid size-14 shrink-0 place-items-center">
              {busy ? <HabiRing /> : null}
              <AiRobot variant="full" waving thinking={busy} className="h-14 w-auto" />
            </span>
            Habi – asistentul AI
          </SheetTitle>
          <SheetDescription className="sr-only">
            Întrebări despre datele agenției, acțiuni cu aprobare și texte de marketing.
          </SheetDescription>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={newConversation} disabled={busy}>
              <Plus className="size-4" />
              Conversație nouă
            </Button>
            <Button
              variant={showHistory ? "secondary" : "outline"}
              size="sm"
              aria-pressed={showHistory}
              onClick={() => setShowHistory((value) => !value)}
            >
              <History className="size-4" />
              Istoric
            </Button>
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {showHistory ? (
            <div data-testid="assistant-history" className="space-y-4">
              {waitingCrm.length + waitingPlans.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Propuneri care așteaptă aprobarea ta
                  </p>
                  {waitingCrm.map((run) => (
                    <Button
                      key={run.id}
                      variant="outline"
                      size="sm"
                      className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                      onClick={() => {
                        setPending({ source: "crm", run });
                        setShowHistory(false);
                      }}
                    >
                      {run.proposalLabel ?? run.question}
                    </Button>
                  ))}
                  {waitingPlans.map((run) => (
                    <Button
                      key={run.id}
                      variant="outline"
                      size="sm"
                      className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                      onClick={() => {
                        setPending({ source: "manager", run });
                        setShowHistory(false);
                      }}
                    >
                      {run.approval?.label ?? run.intentLabel}
                    </Button>
                  ))}
                </div>
              ) : null}
              <div className="space-y-1">
                <p className="text-xs font-medium uppercase text-muted-foreground">Conversații</p>
                {conversations.isLoading ? (
                  <p className="text-sm text-muted-foreground">Se încarcă…</p>
                ) : (conversations.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nicio conversație salvată încă.</p>
                ) : (
                  (conversations.data ?? []).map((row) => (
                    <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
                      <Button
                        variant={row.id === conversationId ? "secondary" : "ghost"}
                        size="sm"
                        className="h-11 w-full min-w-0 justify-start sm:h-9"
                        disabled={busy}
                        onClick={() => openConversation.mutate({ id: row.id })}
                      >
                        <span className="truncate">{row.title}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 text-muted-foreground sm:size-9"
                        aria-label={`Șterge conversația „${row.title}”`}
                        disabled={busy || deleteConversation.isPending}
                        onClick={() => setToDelete({ id: row.id, title: row.title })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
              {entries.length === 0 && !approval ? (
                <div data-testid="assistant-empty" className="flex flex-col items-center gap-4 py-6 text-center">
                  <AiRobot variant="full" waving className="h-32 w-auto" />
                  <p className="text-base font-semibold">Salut, sunt Habi. Cu ce te ajut?</p>
                  <p className="text-sm text-muted-foreground">
                    Întreabă despre proprietăți, clienți, lead-uri, cereri, ACP și activități sau
                    cere o acțiune. Orice modificare se face doar după aprobarea ta.
                  </p>
                </div>
              ) : null}
              {entries.map((entry, index) => (
                <div
                  key={`${entry.role}-${index}`}
                  className={
                    entry.role === "user"
                      ? "ml-auto max-w-[85%] rounded-[14px] bg-navy p-3 text-[15px] text-on-navy"
                      : "max-w-[92%] rounded-[14px] bg-muted p-3 text-[15px]"
                  }
                >
                  {entry.role === "assistant" ? (
                    <AssistantAnswer entry={entry} seen={typed.current} onStep={scrollToEnd} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{entry.content}</p>
                  )}
                  {entry.note ? (
                    <p className="mt-2 text-xs text-muted-foreground">{entry.note}</p>
                  ) : null}
                  {entry.copy ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        const text = entry.copy ?? "";
                        void navigator.clipboard
                          ?.writeText(text)
                          .then(() => toast.success("Text copiat."))
                          .catch(() => toast.error("Textul nu a putut fi copiat."));
                      }}
                    >
                      <Copy className="size-4" />
                      Copiază
                    </Button>
                  ) : null}
                  {(entry.warnings ?? []).map((warning) => (
                    <Badge key={warning} variant="secondary" className="mt-2 mr-2">
                      {warning}
                    </Badge>
                  ))}
                </div>
              ))}
              {approval && pending ? (
                <AssistantApprovalCard
                  view={approval}
                  busy={busy}
                  onDecision={(approved) => decision.mutate({ pending, approved })}
                />
              ) : null}
              {busy ? (
                <p className="text-sm text-muted-foreground"><HabiTyping /></p>
              ) : null}
              {error ? (
                <p role="alert" className="rounded-[12px] bg-danger-tint p-3 text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <div ref={endRef} />
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-border bg-card px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {page.propertyId ? (
            <p className="text-xs text-muted-foreground">
              Habi lucrează cu proprietatea deschisă.
            </p>
          ) : null}
          <div data-testid="assistant-suggestions" className="flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion.label}
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => submit(suggestion.message, suggestion.route)}
              >
                {suggestion.label}
              </Button>
            ))}
          </div>
          <Textarea
            aria-label="Mesaj pentru Habi – asistentul AI"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Scrie întrebarea sau cererea ta…"
            rows={2}
            maxLength={4000}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(input);
              }
            }}
          />
          <div className="flex justify-end">
            <Button
              className="h-11 w-full sm:h-10 sm:w-auto"
              onClick={() => submit(input)}
              disabled={busy || input.trim() === ""}
            >
              {busy ? "Se trimite…" : "Trimite"}
            </Button>
          </div>
        </div>
      </SheetContent>
      <AlertDialog open={toDelete !== null} onOpenChange={(value) => (value ? undefined : setToDelete(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ștergi conversația?</AlertDialogTitle>
            <AlertDialogDescription>
              „{toDelete?.title}” și toate mesajele ei se șterg definitiv. Datele din CRM nu se schimbă.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteConversation.isPending}>Renunță</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteConversation.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (toDelete) deleteConversation.mutate(toDelete.id);
              }}
            >
              {deleteConversation.isPending ? "Se șterge…" : "Șterge conversația"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  );
}
