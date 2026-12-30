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
import { Copy, History, Plus, Square, Trash2 } from "lucide-react";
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
import { habiNamedFixed } from "@/lib/habi/habi-texts";
import { MyHabi, useHabiCopy, useHabiNamed, useHabiName } from "@/components/habi/habi-look-context";
import type { HabiState } from "@/lib/habi/habi-look";
import { AgencyAnswerContent } from "@/components/app/ai/AgencyAnswerContent";
import { HabiRing, HabiStatus, HabiTyping } from "./HabiMotion";
import {
  HABI_LIVE_START,
  HABI_RETRY_LABEL,
  HABI_STOP_LABEL,
  HABI_STOPPED_EMPTY,
  HABI_STOPPED_NOTE,
  habiFollows,
  habiLiveAfter,
  runHabiStream,
  savedHabiAnswer,
  stableStreamText,
  type HabiLive,
} from "@/lib/ai/assistant/habi-stream";
import { rememberConversation, rememberedConversation } from "./current-conversation";
import { useHabiTour } from "@/components/app/habi-tour/tour-context";
import { isTourRequest } from "@/lib/habi-tour/tour";
import { GUIDE_SHOW_LABEL } from "@/lib/onboarding-tour";
import { guidesOfMessage } from "@/lib/ai/assistant/help";
import { useOnboardingTour } from "@/components/app/page-guide-context";
import { openHabiStream, stopHabiStream } from "@/lib/ai/assistant/habi-stream-client";
import { setAssistantBusy, takeAssistantDraft, useAssistantDraft } from "./assistant-store";
import {
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  sendAiMessage,
  type AIResponseLike,
} from "@/lib/ai/ai-client";
import {
  decideCrmAction,
  listCrmAgentRuns,
  readPortalActionOutcome,
  type CrmAgentRun,
} from "@/lib/ai/agents/crm/crm-client";
import {
  decideManagerPlan,
  listManagerPlans,
  type ManagerDecisionResult,
  type ManagerRun,
} from "@/lib/ai/agents/manager/manager-client";
import { generateMarketing, type MarketingTurn } from "@/lib/ai/agents/marketing/marketing-client";
import {
  assistantSuggestions,
  routeAssistantMessage,
  type AssistantPage,
  type AssistantRoute,
} from "@/lib/ai/assistant/assistant";
import { CHAT_ERROR, crmDecisionText, managerDecisionText, marketingText, NOT_SAVED } from "@/lib/ai/assistant/turn-text";

type Entry = {
  role: "user" | "assistant";
  content: string;
  warnings?: string[];
  /** Mențiune sub mesaj (ex.: propunere nesalvată). */
  note?: string;
  /** Textul pus în clipboard de butonul „Copiază”. */
  copy?: string;
  /** Ghidurile de pagină din care a răspuns Habi; cel care poate fi arătat primește butonul „Arată-mi”. */
  guides?: { id: string; label: string }[];
};

type Pending = { source: "crm"; run: CrmAgentRun } | { source: "manager"; run: ManagerRun };

type Outcome = {
  entries: Entry[];
  pending?: Pending | null;
  error?: string;
  /** Eroarea se poate relua cu „Încearcă din nou”, fără o a doua întrebare în conversație. */
  retry?: boolean;
};

type TurnInput = { text: string; route: AssistantRoute; typed: boolean };

/** Un identificator nou, pentru răspunsul în lucru și pentru conversația care nu există încă pe server. */
function newId(): string {
  return crypto.randomUUID();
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
  const habiCopy = useHabiCopy();
  const named = useHabiNamed();
  const habiName = useHabiName();
  const namedFixed = (text: string) => habiNamedFixed(text, habiName);
  const queryClient = useQueryClient();
  const tour = useHabiTour();
  const pageGuides = useOnboardingTour();
  const send = useServerFn(sendAiMessage);
  const fetchConversations = useServerFn(listAiConversations);
  const fetchConversation = useServerFn(getAiConversation);
  const removeConversation = useServerFn(deleteAiConversation);
  const decideCrm = useServerFn(decideCrmAction);
  const readPortalOutcome = useServerFn(readPortalActionOutcome);
  // HP1: publicarea sau retragerea aprobată, al cărei rezultat de la portaluri încă se așteaptă.
  const [portalRun, setPortalRun] = useState<string | null>(null);
  const fetchCrmRuns = useServerFn(listCrmAgentRuns);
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
  const listRef = useRef<HTMLDivElement | null>(null);
  // Răspunsul pe măsură ce este scris: starea („Mă uit la lead-uri…”) și textul venit până acum.
  const [live, setLive] = useState<HabiLive | null>(null);
  const liveRef = useRef<HabiLive | null>(null);
  const showLive = (next: HabiLive | null) => {
    liveRef.current = next;
    setLive(next);
  };
  // Răspunsul în lucru: identificatorul cu care se cere oprirea și legătura care se închide.
  const running = useRef<{ turnId: string; abort: AbortController; stopped: boolean } | null>(null);
  // Identificatorul conversației noi, ales aici: aceeași întrebare retrimisă ajunge în aceeași conversație.
  const draftConversation = useRef<string | null>(null);
  const [retry, setRetry] = useState<TurnInput | null>(null);
  // Ce aude cititorul de ecran: starea, apoi răspunsul întreg, o singură dată.
  const [spoken, setSpoken] = useState("");
  // Ecranul coboară singur numai cât utilizatorul este deja jos.
  const follows = useRef(true);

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
    // Un singur asistent: mesajul pleacă împreună cu pagina deschisă; calea nu se alege după cuvinte.
    if (!conversationId && !draftConversation.current) draftConversation.current = newId();
    const target = conversationId ?? draftConversation.current;
    const data = {
      message: text,
      conversationId,
      newConversationId: conversationId ? null : draftConversation.current,
      propertyId: page.propertyId,
      leadId: page.leadId,
      contactId: page.contactId,
      home: page.kind === "home",
      shortcut: route.kind === "daily" ? ("daily" as const) : route.kind === "chat" ? (route.preset ?? null) : null,
    };
    const current = { turnId: newId(), abort: new AbortController(), stopped: false };
    running.current = current;
    showLive(HABI_LIVE_START);
    // Răspunsul vine pe bucăți; dacă fluxul lipsește se folosește calea obișnuită, iar după o legătură căzută se
    // cere răspunsul salvat, fără o a doua întrebare.
    const outcome = await runHabiStream<AIResponseLike>({
      open: () => openHabiStream({ surface: "web", turnId: current.turnId, ...data }, current.abort.signal),
      legacy: async () => (await send({ data })) as AIResponseLike,
      saved: async () => {
        if (!target) return null;
        const rows = await fetchConversation({ data: { conversationId: target } });
        const answer = savedHabiAnswer(rows.map((row) => ({ id: row.id, mine: row.role === "user", content: row.content, failed: row.failed, stopped: row.stopped })), text);
        if (!answer) return null;
        return answer.failed
          ? { status: "failed", answer: "", warnings: [], conversationId: target, message: answer.content }
          : { status: "ok", answer: answer.content, warnings: answer.stopped ? [HABI_STOPPED_NOTE] : [], conversationId: target, ...(answer.stopped ? { stopped: true } : {}) };
      },
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      stopped: () => current.stopped,
      onEvent: (event) => {
        if (running.current === current) showLive(habiLiveAfter(liveRef.current ?? HABI_LIVE_START, event));
      },
    });
    if (outcome.kind === "stopped") {
      // Ce s-a scris rămâne în conversație, marcat ca oprit; serverul a păstrat același text.
      const written = stableStreamText(liveRef.current?.text ?? "").trim();
      return { entries: [{ role: "assistant", content: written === "" ? HABI_STOPPED_EMPTY : written, ...(written === "" ? {} : { warnings: [HABI_STOPPED_NOTE] }) }] };
    }
    // Conversația nouă rămâne cu identificatorul ales aici până o confirmă serverul: reluarea ajunge în aceeași.
    if (outcome.kind === "failed") {
      return { entries: [], error: outcome.message, retry: true };
    }
    const response = outcome.result;
    if (response.conversationId) setConversationId(response.conversationId);
    if (response.status !== "ok") return { entries: [], error: response.message ?? CHAT_ERROR, retry: response.stopped !== true };
    return {
      entries: [{ role: "assistant", content: response.answer, warnings: response.warnings, guides: guidesOfMessage(response.sources) }],
      ...(response.stopped ? {} : { pending: response.run?.status === "suspended" ? { source: "crm" as const, run: response.run } : null }),
    };
  }

  /** „Oprește”: serverul află întâi că este o oprire, nu o legătură căzută, apoi fluxul se închide. */
  function stop() {
    const current = running.current;
    if (!current || current.stopped) return;
    current.stopped = true;
    void stopHabiStream(current.turnId).finally(() => current.abort.abort());
  }

  const turn = useMutation({
    mutationFn: (input: TurnInput) => runTurn(input.text, input.route, input.typed),
    onSettled: () => {
      running.current = null;
      showLive(null);
    },
    onSuccess: (outcome, input) => {
      setEntries((prev) => [...prev, ...outcome.entries]);
      if (outcome.pending !== undefined) setPending(outcome.pending);
      setError(outcome.error ?? null);
      setRetry(outcome.error && outcome.retry ? input : null);
      // Răspunsul întreg se anunță o singură dată, după ce s-a terminat.
      setSpoken(outcome.error ? named(outcome.error) : outcome.entries.map((entry) => namedFixed(entry.content)).join("\n"));
      void queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-crm", "runs"] });
      void queryClient.invalidateQueries({ queryKey: ["manager", "plans"] });
    },
    onError: (_error, input) => {
      setError("Serviciul AI nu a putut finaliza cererea. Datele CRM nu au fost modificate.");
      setRetry(input);
    },
  });

  const [hello, setHello] = useState(true);
  const [joy, setJoy] = useState(false);
  const decision = useMutation({
    mutationFn: async (input: { pending: Pending; approved: boolean }): Promise<Outcome> => {
      const data = { runId: input.pending.run.id, approved: input.approved };
      if (input.pending.source === "crm") {
        const result = (await decideCrm({ data })) as
          | { ok: true; run: CrmAgentRun }
          | { ok: false; message: string };
        if (!result.ok) return { entries: [], pending: null, error: result.message };
        const tool = result.run.proposal?.tool;
        if (input.approved && result.run.execution?.ok === true && (tool === "portal_publish" || tool === "portal_withdraw")) setPortalRun(result.run.id);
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
    onSuccess: (outcome, input) => {
      setJoy(input.approved && !outcome.error);
      setEntries((prev) => [...prev, ...outcome.entries]);
      setPending(outcome.pending ?? null);
      setError(outcome.error ?? null);
      void queryClient.invalidateQueries({ queryKey: ["ai-crm", "runs"] });
      void queryClient.invalidateQueries({ queryKey: ["manager", "plans"] });
      void queryClient.invalidateQueries({ queryKey: ["property"] });
    },
    onError: () => setError("Acțiunea nu a putut fi procesată. Datele CRM nu au fost modificate."),
  });

  // După „trimis la publicare”, rezultatul apare singur când răspunde portalul: întrebat la 5 secunde, cel mult 2 minute.
  useEffect(() => {
    if (!portalRun) return;
    let tries = 0;
    let stopped = false;
    const timer = setInterval(() => {
      tries += 1;
      void readPortalOutcome({ data: { runId: portalRun } })
        .then((outcome) => {
          if (stopped) return;
          if (outcome.texts.length > 0) setEntries((prev) => [...prev, ...outcome.texts.map((content) => ({ role: "assistant" as const, content }))]);
          if (!outcome.pending || tries >= 24) {
            setPortalRun(null);
            void queryClient.invalidateQueries({ queryKey: ["property"] });
          }
        })
        .catch(() => { if (tries >= 24) setPortalRun(null); });
    }, 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, [portalRun, readPortalOutcome, queryClient]);

  const openConversation = useMutation({
    mutationFn: (input: { id: string; restore?: boolean }) => fetchConversation({ data: { conversationId: input.id } }),
    onSuccess: (rows, input) => {
      // La redeschidere: o conversație care nu mai există (sau nu este a acestui utilizator) nu se reia.
      if (input.restore && rows.length === 0) {
        rememberConversation(null);
        return;
      }
      setConversationId(input.id);
      setEntries(rows.map((row) => ({ role: row.role, content: row.content, ...(row.role === "assistant" ? { guides: guidesOfMessage(row.sources) } : {}) })));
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
  // Habi salută o dată la deschidere, se gândește cât lucrează și se bucură după o acțiune aprobată și terminată.
  if (busy && hello) setHello(false);
  const habiState: HabiState = busy ? "think" : joy ? "ok" : hello ? "hi" : "idle";

  useEffect(() => {
    if (follows.current) endRef.current?.scrollIntoView?.({ block: "end" });
  }, [entries, pending, busy, live, error]);

  // Doar prezentare: bula din colț află că Habi lucrează; răspunsurile deja afișate nu se mai animă.
  useEffect(() => {
    setAssistantBusy(busy);
    return () => setAssistantBusy(false);
  }, [busy]);
  const streaming = turn.isPending && live !== null;
  const liveText = streaming ? stableStreamText(live.text) : "";

  function submit(message: string, forced?: AssistantRoute) {
    const text = message.trim();
    if (text === "" || busy) return;
    setJoy(false);
    // „fă-mi un tur” este o comandă a ecranului: pornește turul, fără apel la AI și fără credite.
    if (!forced && tour.available && isTourRequest(text)) {
      setInput("");
      onOpenChange(false);
      tour.open();
      return;
    }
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
    setRetry(null);
    setSpoken("");
    // O întrebare nouă aduce ecranul jos, oriunde ar fi fost.
    follows.current = true;
    turn.mutate({ text, route, typed: !forced });
  }

  /** „Încearcă din nou”: aceeași întrebare, fără un al doilea rând în conversație. */
  function tryAgain() {
    if (!retry || busy) return;
    const again = retry;
    setError(null);
    setRetry(null);
    follows.current = true;
    turn.mutate(again);
  }

  function newConversation() {
    rememberConversation(null);
    draftConversation.current = null;
    setConversationId(null);
    setEntries([]);
    setPending(null);
    setError(null);
    setRetry(null);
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
        className="habi-panel flex h-dvh w-screen max-w-none flex-col gap-0 p-0 sm:w-[460px] sm:max-w-[460px]"
      >
        <SheetHeader className="space-y-2 border-b border-border px-4 py-3 pr-14 text-left">
          <SheetTitle className="flex items-center gap-3 text-base">
            <span className="relative grid size-14 shrink-0 place-items-center">
              {busy ? <HabiRing /> : null}
              <MyHabi key={habiState} state={habiState} className="h-14 w-auto" />
            </span>
            {habiCopy.full}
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

        <div
          ref={listRef}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3"
          onScroll={(event) => {
            const box = event.currentTarget;
            follows.current = habiFollows(box.scrollHeight - box.scrollTop - box.clientHeight);
          }}
        >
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
                        <span className="truncate">{namedFixed(row.title)}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 text-muted-foreground sm:size-9"
                        aria-label={`Șterge conversația „${namedFixed(row.title)}”`}
                        disabled={busy || deleteConversation.isPending}
                        onClick={() => setToDelete({ id: row.id, title: namedFixed(row.title) })}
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
                  <MyHabi state="hi" className="h-32 w-auto" />
                  <p className="text-base font-semibold">{habiCopy.greet}</p>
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
                      ? "habi-msg ml-auto max-w-[85%] bg-navy p-3 text-[15px] text-on-navy"
                      : "habi-msg max-w-[92%] bg-muted p-3 text-[15px]"
                  }
                >
                  {entry.role === "assistant" ? (
                    <AgencyAnswerContent content={namedFixed(entry.content)} />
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
                  {(entry.guides ?? []).filter((guide) => pageGuides.canLaunch(guide.id)).slice(0, 2).map((guide, _i, shown) => (
                    // Habi arată pe ecran ce tocmai a explicat: ghidul pornește după ce fereastra se închide.
                    <Button
                      key={guide.id}
                      variant="outline"
                      size="sm"
                      className="mt-2 mr-2"
                      data-testid="habi-show-guide"
                      data-guide-id={guide.id}
                      aria-label={`${GUIDE_SHOW_LABEL}: ${guide.label}`}
                      onClick={() => {
                        onOpenChange(false);
                        setTimeout(() => pageGuides.launch(guide.id), 0);
                      }}
                    >
                      {shown.length > 1 ? `${GUIDE_SHOW_LABEL}: ${guide.label}` : GUIDE_SHOW_LABEL}
                    </Button>
                  ))}
                  {(entry.warnings ?? []).map((warning) => (
                    <Badge key={warning} variant="secondary" className="mt-2 mr-2">
                      {named(warning)}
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
              {streaming && liveText !== "" ? (
                // Textul crește fără să fie anunțat bucată cu bucată: cititorul de ecran primește răspunsul întreg la final.
                <div data-testid="habi-live" aria-hidden className="habi-msg max-w-[92%] bg-muted p-3 text-[15px]">
                  <AgencyAnswerContent content={liveText} />
                </div>
              ) : null}
              {streaming ? (
                live.status ? <p className="text-sm text-muted-foreground"><HabiStatus text={live.status} /></p> : null
              ) : busy ? (
                <p className="text-sm text-muted-foreground"><HabiTyping /></p>
              ) : null}
              {error ? (
                <div role="alert" className="space-y-2 rounded-[12px] bg-danger-tint p-3 text-sm text-destructive">
                  <p>{named(error)}</p>
                  {retry ? (
                    <Button variant="outline" size="sm" disabled={busy} onClick={tryAgain}>
                      {HABI_RETRY_LABEL}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <p role="status" aria-live="polite" className="sr-only" data-testid="habi-spoken">
                {streaming ? (live.status ?? habiCopy.writingSpoken) : spoken}
              </p>
              <div ref={endRef} />
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-border bg-card px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {page.propertyId ? (
            <p className="text-xs text-muted-foreground">
              {habiCopy.withProperty}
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
            aria-label={habiCopy.field}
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
            {streaming ? (
              <Button variant="outline" className="h-11 w-full sm:h-10 sm:w-auto" onClick={stop}>
                <Square className="size-4" />
                {HABI_STOP_LABEL}
              </Button>
            ) : (
              <Button
                className="h-11 w-full sm:h-10 sm:w-auto"
                onClick={() => submit(input)}
                disabled={busy || input.trim() === ""}
              >
                {busy ? "Se trimite…" : "Trimite"}
              </Button>
            )}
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
