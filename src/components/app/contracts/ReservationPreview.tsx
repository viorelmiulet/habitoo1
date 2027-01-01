import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { commaDiacritics } from "@/lib/contracts/printed";
import { changedLines } from "@/lib/contracts/reservation-form";
import { cn } from "@/lib/utils";

const FLASH_MS = 1600;

/**
 * RZ2B: textul contractului de rezervare lângă formular. La fiecare modificare, rândurile schimbate se evidențiază
 * scurt și primul devine vizibil în panou; se derulează numai panoul, niciodată fereastra, iar focusul rămâne în câmp.
 * Cu mișcare redusă, evidențierea este statică și derularea imediată.
 */
export function ReservationPreview({ text, className }: { text: string; className?: string }) {
  const lines = useMemo(() => commaDiacritics(text).split("\n"), [text]);
  const panel = useRef<HTMLDivElement>(null);
  const before = useRef<string[] | null>(null);
  const [flash, setFlash] = useState<{ lines: ReadonlySet<number>; stamp: number } | null>(null);

  useEffect(() => {
    const previous = before.current;
    before.current = lines;
    if (!previous) return;
    const changed = changedLines(previous, lines);
    if (changed.length === 0) return;
    setFlash({ lines: new Set(changed), stamp: Date.now() });
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    const box = panel.current;
    const row = box?.querySelector<HTMLElement>(`[data-line="${changed[0]}"]`);
    // Panoul ascuns (fila „Formular” pe ecran îngust) nu se derulează.
    if (box && row && box.offsetParent !== null) {
      const top = row.offsetTop - box.offsetTop;
      const visible = top >= box.scrollTop && top + row.offsetHeight <= box.scrollTop + box.clientHeight;
      if (!visible) {
        const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        box.scrollTo?.({ top: Math.max(0, top - box.clientHeight / 3), behavior: reduced ? "auto" : "smooth" });
      }
    }
    return () => window.clearTimeout(timer);
  }, [lines]);

  return (
    <div ref={panel} data-reservation-preview aria-label="Textul contractului" role="region" tabIndex={0}
      className={cn("relative overflow-auto rounded-[14px] border border-border bg-background p-4 text-[14px] leading-[1.6] text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:p-5", className)}>
      {lines.map((line, index) => {
        const marked = flash?.lines.has(index) === true;
        return (
          <p key={marked ? `${index}-${flash.stamp}` : index} data-line={index} data-changed={marked ? "" : undefined}
            className={cn("-mx-1.5 min-h-[1.6em] whitespace-pre-wrap break-words rounded-[6px] px-1.5", marked && "rz-flash")}>
            {line}
          </p>
        );
      })}
    </div>
  );
}

/** Formularul în stânga și contractul în dreapta pe ecran lat; pe ecran îngust, două file. */
export function ReservationLayout({ tab, onTab, form, preview }: { tab: "form" | "contract"; onTab: (tab: "form" | "contract") => void; form: ReactNode; preview: ReactNode }) {
  const tabs = [{ value: "form", label: "Formular" }, { value: "contract", label: "Contract" }] as const;
  return (
    <div className="min-w-0" data-reservation-layout>
      <div role="tablist" aria-label="Formular sau contract" className="mb-4 grid grid-cols-2 gap-1 rounded-[12px] border border-border bg-muted/40 p-1 lg:hidden">
        {tabs.map((item) => (
          <button key={item.value} type="button" role="tab" id={`rz-tab-${item.value}`} aria-selected={tab === item.value} aria-controls={`rz-panel-${item.value}`}
            onClick={() => onTab(item.value)}
            className={cn("min-h-[44px] cursor-pointer rounded-[9px] px-3 text-sm font-semibold outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              tab === item.value ? "bg-gold text-gold-foreground" : "text-muted-foreground hover:text-foreground")}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div role="tabpanel" id="rz-panel-form" aria-labelledby="rz-tab-form" className={cn("min-w-0 space-y-4", tab !== "form" && "hidden lg:block")}>{form}</div>
        <div role="tabpanel" id="rz-panel-contract" aria-labelledby="rz-tab-contract" className={cn("min-w-0 lg:sticky lg:top-0 lg:self-start", tab !== "contract" && "hidden lg:block")}>{preview}</div>
      </div>
    </div>
  );
}
