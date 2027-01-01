/**
 * CP1: câmpul de căutare comun tuturor listelor de portaluri de pe web.
 * Filtrează pe loc ce lista a primit deja; nu cere nimic de la server și nu
 * atinge selecția (bifele ascunse de căutare rămân bifate).
 */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PORTAL_SEARCH_EMPTY,
  PORTAL_SEARCH_LABEL,
  PORTAL_SEARCH_MIN,
  PORTAL_SEARCH_SHOW_ALL,
  filterPortalsBySearch,
  normalizePortalSearch,
  type PortalSearchTarget,
} from "@/lib/portals/portal-search";
import { cn } from "@/lib/utils";

/**
 * Starea căutării pentru o listă. `active: false` (dialog închis) golește textul.
 * Sub prag câmpul lipsește și lista rămâne întreagă.
 */
export function usePortalSearch<T>(items: readonly T[] | undefined, target: (item: T) => PortalSearchTarget, options: { active?: boolean } = {}) {
  const list = items ?? [];
  const [text, setText] = useState("");
  const active = options.active !== false;
  useEffect(() => { if (!active) setText(""); }, [active]);
  const enabled = list.length >= PORTAL_SEARCH_MIN;
  const query = enabled ? text : "";
  const searching = normalizePortalSearch(query) !== "";
  const visible = filterPortalsBySearch(list, query, target);
  const clear = useCallback(() => setText(""), []);
  return {
    query,
    searching,
    visible,
    empty: searching && visible.length === 0,
    clear,
    /** Se dă direct câmpului: `<PortalSearchField {...search.field} />`. */
    field: { value: query, onChange: setText, total: list.length },
  };
}

export function PortalSearchField({ value, onChange, total, sticky, className, inputClassName }: {
  value: string;
  onChange: (value: string) => void;
  /** Câte portaluri are lista întreagă; sub 6 câmpul nu apare. */
  total: number;
  /** Lipit sus într-un dialog sau panou care derulează. */
  sticky?: "panel";
  className?: string;
  inputClassName?: string;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = total >= PORTAL_SEARCH_MIN;

  // Escape golește întâi căutarea. Ascultăm pe fereastră, în faza de captură,
  // ca dialogul care conține lista să nu se închidă la prima apăsare.
  useEffect(() => {
    if (!shown || !value) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const root = rootRef.current;
      const from = event.target instanceof Node ? event.target : null;
      if (!root) return;
      const dialog = root.closest('[role="dialog"]');
      const inside = from ? root.contains(from) || (dialog !== null && (dialog.contains(from) || from === document.body)) : false;
      if (!inside) return;
      event.preventDefault();
      event.stopPropagation();
      onChange("");
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shown, value, onChange]);

  if (!shown) return null;
  return (
    <div
      ref={rootRef}
      role="search"
      data-portal-search
      className={cn(
        "min-w-0",
        sticky === "panel" && "sticky top-0 z-10 bg-card py-2",
        className,
      )}
    >
      <div className="relative">
      <label htmlFor={id} className="sr-only">{PORTAL_SEARCH_LABEL}</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={PORTAL_SEARCH_LABEL}
        onChange={(event) => onChange(event.target.value)}
        className={cn("pl-9 pr-11", inputClassName)}
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          aria-label="Golește căutarea"
          onClick={() => { onChange(""); inputRef.current?.focus(); }}
          className="absolute right-1 top-1/2 size-9 min-h-0 -translate-y-1/2 rounded-full p-0 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </Button>
      ) : null}
      </div>
    </div>
  );
}

/** „Niciun portal găsit” cu „Arată toate”, în locul listei. */
export function PortalSearchEmpty({ onReset, className }: { onReset: () => void; className?: string }) {
  return (
    <div role="status" data-portal-search-empty className={cn("flex flex-wrap items-center gap-3 py-4 text-sm text-muted-foreground", className)}>
      <span>{PORTAL_SEARCH_EMPTY}</span>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={onReset}>{PORTAL_SEARCH_SHOW_ALL}</Button>
    </div>
  );
}
