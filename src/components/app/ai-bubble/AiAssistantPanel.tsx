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
import { Copy, History, Plus } from "lucide-react";
import { toast } from "sonner";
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
import { setAssistantBusy } from "./assistant-store";
import {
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

const CHAT_ERROR = "Habi nu a putut răspunde. Încearcă din nou.";
const NOT_SAVED = "Propunere. Nu a fost salvată pe proprietate.";

const STEP_LABELS: Record<string, string> = {
  pending: "în așteptare",
  running: "în lucru",
  completed: "finalizat",
  failed: "eșuat",
  blocked: "blocat",
  awaiting_approval: "așteaptă aprobare",
  skipped: "sărit",
};

function managerText(run: ManagerRun): string {
  return [
    run.intentLabel,
    run.summary ?? run.message ?? "",
    ...run.steps.map((step) => `• ${step.title} — ${STEP_LABELS[step.status] ?? step.status}`),
    ...run.notes,
    run.sources.length > 0 ? `Surse folosite: ${run.sources.join(" · ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function marketingText(content: {
  title: string | null;
  body: string;
  cta: string | null;
  hashtags: string[];
}): string {
  return [content.title, content.body, content.cta, content.hashtags.join(" ")]
    .filter(Boolean)
    .join("\n\n");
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
  const endRef = useRef<HTMLDivElement | null>(null);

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
        data: { question: text, leadId: page.leadId, contactId: page.contactId },
      })) as CrmAgentTurn;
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
        data: { request: text, propertyIds: page.propertyId ? [page.propertyId] : [] },
      })) as ManagerTurn;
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
        },
      })) as MarketingTurn;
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
        const rejected = result.run.approved === false;
        const execution = result.run.execution;
        const prefix = rejected
          ? "Acțiune respinsă"
          : execution?.ok === true
            ? "Acțiune aprobată"
            : execution?.code === "denied" || execution?.code === "invalid_input"
              ? "Acțiune blocată"
              : execution
                ? "Acțiune eșuată"
                : "Acțiune procesată";
        const detail =
          execution?.message ??
          (rejected ? "nicio dată nu a fost modificată." : "acțiunea a fost procesată.");
        return { entries: [{ role: "assistant", content: `${prefix}: ${detail}` }], pending: null };
      }
      const result = (await decidePlan({ data })) as ManagerDecisionResult;
      if (!result.ok) return { entries: [], pending: null, error: result.message };
      const rejected = result.run.approved === false;
      const execution = result.run.execution;
      const content = rejected
        ? "Acțiune respinsă: nicio dată nu a fost modificată."
        : execution
          ? `${execution.ok ? "Acțiune aprobată" : "Acțiune eșuată"}: ${execution.message}`
          : "Acțiune procesată.";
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
    mutationFn: (id: string) => fetchConversation({ data: { conversationId: id } }),
    onSuccess: (rows, id) => {
      setConversationId(id);
      setEntries(rows.map((row) => ({ role: row.role, content: row.content })));
      setPending(null);
      setError(null);
      setShowHistory(false);
    },
    onError: () => setError("Conversația nu a putut fi încărcată."),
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
                    <Button
                      key={row.id}
                      variant={row.id === conversationId ? "secondary" : "ghost"}
                      size="sm"
                      className="w-full justify-start truncate"
                      disabled={busy}
                      onClick={() => openConversation.mutate(row.id)}
                    >
                      {row.title}
                    </Button>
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
    </Sheet>
  );
}
