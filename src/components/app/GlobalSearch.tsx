import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Building2, CalendarClock, Flame, Search, Sparkles, Target, UserRound, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { announceGuideContext } from "@/lib/onboarding-tour";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AiRobot } from "@/components/app/ai-bubble/AiRobot";
import { openAssistantWith, useAssistantAvailable } from "@/components/app/ai-bubble/assistant-store";

type Result =
  | { kind: "property"; id: string; label: string; meta: string }
  | { kind: "contact"; id: string; label: string; meta: string }
  | { kind: "lead"; id: string; label: string; meta: string }
  | { kind: "request"; id: string; label: string; meta: string }
  | { kind: "activity"; id: string; label: string; meta: string };

/** Câte caractere trebuie scrise ca să pornească o căutare. */
export const SEARCH_MIN_CHARS = 2;
const SEARCH_DELAY_MS = 250;

type Found = { results: Result[]; failed: number };

async function search(term: string): Promise<Found> {
  const q = term.trim();
  if (q.length < SEARCH_MIN_CHARS) return { results: [], failed: 0 };
  const like = `%${q}%`;

  const [props, contacts, leads, requests, activities] = await Promise.all([
    supabase
      .from("properties")
      .select("id,title,reference,city,district,external_id,address")
      .or(
        `title.ilike.${like},reference.ilike.${like},city.ilike.${like},address.ilike.${like},external_id.ilike.${like}`,
      )
      // Proprietățile arhivate sunt scoase din circulație: nu apar în căutare.
      .neq("status", "archived" as never)
      .limit(5),
    supabase
      .from("contacts")
      .select("id,first_name,last_name,phone,email,type")
      .or(
        `first_name.ilike.${like},last_name.ilike.${like},phone.ilike.${like},email.ilike.${like}`,
      )
      .limit(5),
    supabase
      .from("leads")
      .select("id,name,phone,stage,email")
      .or(`name.ilike.${like},phone.ilike.${like},email.ilike.${like}`)
      .limit(5),
    supabase.from("requests").select("id,title,kind").ilike("title", like).limit(5),
    supabase.from("activities").select("id,title,kind,starts_at").ilike("title", like).limit(5),
  ]);

  const results: Result[] = [];
  for (const p of props.data ?? [])
    results.push({
      kind: "property",
      id: p.id,
      label: p.title,
      meta: [p.reference, p.city, p.district].filter(Boolean).join(" · "),
    });
  for (const c of contacts.data ?? [])
    results.push({
      kind: "contact",
      id: c.id,
      label: `${c.first_name} ${c.last_name}`.trim(),
      meta: [c.phone, c.email].filter(Boolean).join(" · "),
    });
  for (const l of leads.data ?? [])
    results.push({
      kind: "lead",
      id: l.id,
      label: l.name,
      meta: [l.phone, l.email].filter(Boolean).join(" · "),
    });
  for (const r of requests.data ?? [])
    results.push({ kind: "request", id: r.id, label: r.title, meta: r.kind });
  for (const a of activities.data ?? [])
    results.push({ kind: "activity", id: a.id, label: a.title, meta: a.kind });
  const failed = [props, contacts, leads, requests, activities].filter((answer) => answer.error).length;
  return { results, failed };
}

// ⌘K / Ctrl+K se ascultă o singură dată pe pagină și pune cursorul în varianta
// care se vede: bara lată pe ecrane late, lupa pe ecrane mici.
type ShortcutTarget = { focus: () => void; shown: () => boolean };
const shortcutTargets: ShortcutTarget[] = [];
function onShortcutKey(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    const target = shortcutTargets.find((t) => t.shown()) ?? shortcutTargets[0];
    if (!target) return;
    e.preventDefault();
    target.focus();
  }
}
function registerShortcutTarget(target: ShortcutTarget) {
  if (shortcutTargets.length === 0) window.addEventListener("keydown", onShortcutKey);
  shortcutTargets.push(target);
  return () => {
    const i = shortcutTargets.indexOf(target);
    if (i >= 0) shortcutTargets.splice(i, 1);
    if (shortcutTargets.length === 0) window.removeEventListener("keydown", onShortcutKey);
  };
}
/** Un element ascuns de un părinte (varianta nefolosită la lățimea curentă) nu primește scurtătura. */
function isShown(el: HTMLElement | null): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (window.getComputedStyle(node).display === "none") return false;
  }
  return el !== null;
}

const GROUPS: Array<{ kind: Result["kind"]; title: string; icon: typeof Building2 }> = [
  { kind: "property", title: "Proprietăți", icon: Building2 },
  { kind: "contact", title: "Contacte", icon: UserRound },
  { kind: "lead", title: "Lead-uri", icon: Flame },
  { kind: "request", title: "Cereri", icon: Target },
  { kind: "activity", title: "Activități", icon: CalendarClock },
];

const WIDE_PLACEHOLDER = "Întreabă Habi – asistentul AI sau caută proprietăți, clienți, cereri…";
const COMPACT_PLACEHOLDER = "Caută în toată agenția…";
/** Înălțimea barei de sus pe telefon, sub care începe lista. */
const COMPACT_BAR_PX = 56;

type Option = { id: string; result: Result | null };

export function GlobalSearch({ compact = false }: { compact?: boolean } = {}) {
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  /** Lista se poate arăta: câmpul e folosit și nu a fost închisă cu Esc sau cu un clic în afară. */
  const [listOn, setListOn] = useState(false);
  /** Doar varianta de pe ecrane mici: câmpul e deschis peste bara de sus. */
  const [barOpen, setBarOpen] = useState(false);
  /** -1 = nicio alegere explicită cu săgețile. */
  const [active, setActive] = useState(-1);
  const [roomPx, setRoomPx] = useState<number | null>(null);
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const habi = useAssistantAvailable();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;

  const typed = term.trim();
  const longEnough = typed.length >= SEARCH_MIN_CHARS;
  const open = listOn && longEnough && (!compact || barOpen);

  const close = useCallback(() => {
    setListOn(false);
    setActive(-1);
  }, []);
  const reset = useCallback(() => {
    setTerm("");
    setDebounced("");
    setListOn(false);
    setActive(-1);
    setBarOpen(false);
  }, []);

  useEffect(
    () =>
      registerShortcutTarget({
        shown: () => isShown(rootRef.current),
        focus: () => {
          if (compact) setBarOpen(true);
          else inputRef.current?.focus();
        },
      }),
    [compact],
  );

  // Pe ecrane mici câmpul apare abia după deschidere; cursorul intră în el imediat.
  useEffect(() => {
    if (compact && barOpen) inputRef.current?.focus();
  }, [compact, barOpen]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [term]);

  // La schimbarea paginii căutarea se închide și textul se șterge.
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (firstPath.current === pathname) return;
    firstPath.current = pathname;
    reset();
  }, [pathname, reset]);

  // Clic în afară sau focus mutat în altă parte; cardul ghidului nu închide căutarea.
  const shownNow = open || (compact && barOpen);
  useEffect(() => {
    if (!shownNow) return;
    const outside = (target: EventTarget | null) =>
      target instanceof Element && !rootRef.current?.contains(target) && !target.closest("[data-guide]");
    const onPointer = (event: Event) => {
      if (!outside(event.target)) return;
      if (compact) reset();
      else close();
    };
    const onFocus = (event: FocusEvent) => {
      if (outside(event.target)) close();
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("focusin", onFocus, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("focusin", onFocus, true);
    };
  }, [shownNow, compact, close, reset]);

  // Pe telefon lista încape în partea de ecran rămasă deasupra tastaturii.
  useEffect(() => {
    if (!compact || !barOpen) return;
    const viewport = window.visualViewport;
    const measure = () => setRoomPx(Math.max(160, (viewport?.height ?? window.innerHeight) - COMPACT_BAR_PX - 8));
    measure();
    viewport?.addEventListener("resize", measure);
    window.addEventListener("resize", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      window.removeEventListener("resize", measure);
    };
  }, [compact, barOpen]);

  const query = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => search(debounced),
    enabled: open && debounced.trim().length >= SEARCH_MIN_CHARS,
  });
  // Rezultatele sunt ale textului de acum numai după întârziere și după răspuns.
  const current = debounced === term;
  const settled = current && query.isSuccess && !query.isFetching;
  const results = useMemo(() => (current ? (query.data?.results ?? []) : []), [current, query.data]);
  const failed = current && (query.isError || (query.data?.failed ?? 0) > 0);

  const options = useMemo<Option[]>(() => {
    const list: Option[] = results.map((result) => ({ id: `${baseId}-${result.kind}-${result.id}`, result }));
    if (habi) list.push({ id: `${baseId}-habi`, result: null });
    return list;
  }, [results, habi, baseId]);
  const activeOption = active >= 0 ? options[active] : undefined;

  useEffect(() => {
    if (!activeOption) return;
    document.getElementById(activeOption.id)?.scrollIntoView?.({ block: "nearest" });
  }, [activeOption]);

  const go = (r: Result) => {
    reset();
    if (r.kind === "property") navigate({ to: "/app/properties/$id", params: { id: r.id } });
    else if (r.kind === "contact") navigate({ to: "/app/contacts/$id", params: { id: r.id } });
    else if (r.kind === "lead") navigate({ to: "/app/leads" });
    else if (r.kind === "activity") navigate({ to: "/app/activities" });
    else navigate({ to: "/app/requests" });
  };
  /** Deschide asistentul existent cu textul în câmpul lui; nu trimite nimic. */
  const askHabi = () => {
    const text = typed;
    reset();
    inputRef.current?.blur();
    openAssistantWith(text);
  };
  const choose = (option: Option) => (option.result ? go(option.result) : askHabi());

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      if (compact) {
        event.preventDefault();
        reset();
      } else if (open) {
        event.preventDefault();
        close();
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!longEnough) return;
      event.preventDefault();
      if (!open) {
        setListOn(true);
        return;
      }
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index < 0 ? (step > 0 ? 0 : options.length - 1) : (index + step + options.length) % options.length));
      return;
    }
    if (event.key === "Enter") {
      if (!open) return;
      event.preventDefault();
      if (activeOption) choose(activeOption);
      // Fără alegere explicită: primul rezultat, dar numai al textului scris acum.
      else if (settled && results[0]) go(results[0]);
    }
  };

  const status = failed
    ? results.length > 0
      ? "Unele rezultate nu au putut fi încărcate. Încearcă din nou."
      : "Căutarea nu a reușit. Încearcă din nou."
    : !settled
      ? "Se caută…"
      : results.length === 0
        ? "Niciun rezultat."
        : null;

  const input = (
    <input
      ref={inputRef}
      data-tour="global-search-input"
      type="text"
      role="combobox"
      aria-label="Caută în agenție"
      aria-expanded={open}
      aria-controls={listId}
      aria-autocomplete="list"
      aria-activedescendant={open ? activeOption?.id : undefined}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="search"
      value={term}
      placeholder={compact ? COMPACT_PLACEHOLDER : WIDE_PLACEHOLDER}
      onChange={(event) => {
        setTerm(event.target.value);
        setActive(-1);
        setListOn(true);
      }}
      onKeyDown={onKeyDown}
      className="h-full min-w-0 flex-1 truncate bg-transparent text-base text-foreground outline-hidden placeholder:text-muted-foreground md:text-sm"
    />
  );

  let optionIndex = -1;
  const list = open ? (
    <div
      data-tour="global-search-results"
      style={compact && roomPx ? { maxHeight: roomPx } : undefined}
      className={cn(
        "absolute z-50 overflow-y-auto overscroll-contain border border-border bg-popover text-popover-foreground shadow-lg animate-in fade-in-0 duration-200 motion-reduce:animate-none",
        compact
          ? "inset-x-0 top-full max-h-[70dvh] rounded-b-control border-x-0"
          : "inset-x-0 top-full mt-1.5 max-h-[min(70dvh,32rem)] rounded-control",
      )}
    >
      {status ? (
        <div
          role={failed ? "alert" : "status"}
          className={cn("px-4 py-3 text-sm", failed ? "text-destructive" : "text-muted-foreground")}
        >
          {status}
        </div>
      ) : null}
      <div id={listId} role="listbox" aria-label="Rezultatele căutării" className="p-1">
        {GROUPS.map(({ kind, title, icon: Icon }) => {
          const items = results.filter((r) => r.kind === kind);
          if (items.length === 0) return null;
          const headingId = `${baseId}-group-${kind}`;
          return (
            <div key={kind} role="group" aria-labelledby={headingId}>
              <div id={headingId} className="px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {title}
              </div>
              {items.map((r) => {
                optionIndex += 1;
                const option = options[optionIndex];
                if (!option) return null;
                return (
                  <SearchRow key={option.id} id={option.id} selected={optionIndex === active} onChoose={() => go(r)}>
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 truncate">{r.label}</span>
                    {r.meta ? (
                      <span className="ml-auto min-w-0 max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">{r.meta}</span>
                    ) : null}
                  </SearchRow>
                );
              })}
            </div>
          );
        })}
        {habi ? (
          <SearchRow
            id={`${baseId}-habi`}
            selected={active === options.length - 1}
            onChoose={askHabi}
            // Rămâne la vedere și când lista e lungă și se derulează.
            className={cn("sticky bottom-0 -mb-1 bg-popover pb-1", (results.length > 0 || status) && "mt-1 border-t border-border pt-1")}
            habi
          >
            <AiRobot className="h-5 w-auto shrink-0" />
            <span className="min-w-0 truncate">Întreabă Habi: „{typed}”</span>
          </SearchRow>
        ) : null}
      </div>
    </div>
  ) : null;

  if (compact) {
    return (
      <div ref={rootRef}>
        <Button
          data-tour="global-search-open"
          type="button"
          onClick={() => {
            setBarOpen(true);
            announceGuideContext("topbar:tools");
          }}
          aria-label="Caută în agenție (⌘K)"
          aria-expanded={barOpen}
          variant="outline"
          size="icon"
          className="size-11 text-muted-foreground sm:size-10"
        >
          <Search className="size-[18px]" />
        </Button>
        {barOpen ? (
          <div className="absolute inset-0 z-50 flex items-center gap-2 bg-background px-3">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-control border border-input bg-surface px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {input}
            </div>
            <Button
              data-tour="global-search-close"
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              aria-label="Închide căutarea"
              onClick={reset}
            >
              <X className="size-5" />
            </Button>
            {list}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      {/* Un clic oriunde pe bară pune cursorul în câmp; nu se deschide nimic. */}
      <div
        data-tour="global-search-open"
        onClick={() => {
          inputRef.current?.focus();
          announceGuideContext("topbar:tools");
        }}
        className="flex h-10 w-full min-w-0 cursor-text items-center gap-2.5 rounded-control border border-input bg-surface px-3 text-sm transition-colors hover:border-primary/40 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring"
      >
        <Sparkles className="size-4 shrink-0 text-ai" aria-hidden />
        {input}
        {term ? (
          <button
            data-tour="global-search-close"
            type="button"
            aria-label="Șterge textul căutării"
            onClick={(event) => {
              event.stopPropagation();
              reset();
              inputRef.current?.focus();
            }}
            className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" />
          </button>
        ) : (
          <kbd className="ml-auto hidden shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline">
            ⌘K
          </kbd>
        )}
      </div>
      {list}
    </div>
  );
}

function SearchRow({
  id,
  selected,
  onChoose,
  habi = false,
  className,
  children,
}: {
  id: string;
  selected: boolean;
  onChoose: () => void;
  habi?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <div
        id={id}
        role="option"
        aria-selected={selected}
        data-habi={habi ? "true" : undefined}
        // Apăsarea nu scoate cursorul din câmp; alegerea se face la clic.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onChoose}
        className={cn(
          "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-muted md:min-h-9",
          selected && "bg-muted ring-1 ring-ring",
        )}
      >
        {children}
      </div>
    </div>
  );
}
