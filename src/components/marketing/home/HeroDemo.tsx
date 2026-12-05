import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { prefersReducedMotion } from "@/components/motion/use-in-view-once";
import { cn } from "@/lib/utils";

/** Texte demonstrative (fictive) ale consolei din hero. */
export const DEMO_COMMAND = "Completează fișa din anunț și pregătește-l pentru Imobiliare.ro și Storia.";
const STEPS: [string, string][] = [
  ["Câmpuri completate din text și poze", "19 câmpuri"],
  ["Lift și dotări deduse din istoricul adresei", "din istoric"],
  ["Titlu și descriere corectate", "majuscule · punctuație"],
  ["Poze reordonate, coperta aleasă", "14 poze"],
];

export const DEMO_LOOP_MS = 8000;
const TYPE_FROM = 400;
const TYPE_TO = 2600;
const STEP_AT = [2900, 3500, 4100, 4700];
const WAITING_AT = 5300;
const PULSE_FROM = 5900;
const PULSE_TO = 7100;

export type DemoFrame = { chars: number; done: number; waiting: boolean; pulse: boolean };

/** Starea completă: ce arată serverul, vizitatorii fără JavaScript și cei cu mișcare redusă. */
export const DEMO_FINAL: DemoFrame = { chars: DEMO_COMMAND.length, done: STEPS.length, waiting: true, pulse: false };

/** Ce arată demo-ul la `t` milisecunde de la începutul buclei. */
export function demoFrame(t: number): DemoFrame {
  const typed = Math.min(1, Math.max(0, (t - TYPE_FROM) / (TYPE_TO - TYPE_FROM)));
  return {
    chars: Math.round(typed * DEMO_COMMAND.length),
    done: STEP_AT.filter((at) => t >= at).length,
    waiting: t >= WAITING_AT,
    pulse: t >= PULSE_FROM && t < PULSE_TO,
  };
}

function useDemoFrame(paused: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const [frame, setFrame] = useState<DemoFrame | null>(null);

  useEffect(() => {
    if (paused || prefersReducedMotion()) return;
    let onScreen = true;
    const el = ref.current;
    const io =
      el && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver((entries) => {
            onScreen = entries.at(-1)?.isIntersecting ?? true;
          })
        : null;
    if (io && el) io.observe(el);

    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const passed = Math.min(now - last, 250);
      last = now;
      if (!onScreen || document.hidden) return;
      elapsed.current = (elapsed.current + passed) % DEMO_LOOP_MS;
      const next = demoFrame(elapsed.current);
      setFrame((prev) =>
        prev && prev.chars === next.chars && prev.done === next.done && prev.waiting === next.waiting && prev.pulse === next.pulse ? prev : next,
      );
    }, 40);
    return () => {
      window.clearInterval(timer);
      io?.disconnect();
    };
  }, [paused]);

  return { ref, frame };
}

/**
 * Consola AI din hero: decor, fără funcționalitate. Serverul trimite starea completă, cu tot
 * textul; după încărcare rulează în buclă de 8s (tastare, bife, progres, puls pe buton).
 */
export function HeroDemo({ paused = false }: { paused?: boolean }) {
  const { ref, frame } = useDemoFrame(paused);
  const f = frame ?? DEMO_FINAL;

  return (
    <div
      ref={ref}
      aria-hidden
      data-demo={frame ? "loop" : "static"}
      className="ds-panel overflow-hidden border-[color:rgba(91,228,255,0.28)] shadow-[0_40px_120px_-40px_rgba(91,228,255,0.25)]"
    >
      <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="flex gap-1.5"><i className="size-2.5 rounded-full bg-[color:var(--ds-line-strong)]" /><i className="size-2.5 rounded-full bg-[color:var(--ds-line-strong)]" /><i className="size-2.5 rounded-full bg-[color:var(--ds-line-strong)]" /></span>
        <span className="truncate font-mono text-xs ds-text-3">crm.habitoo.ro / proprietăți / nouă</span>
        <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs ds-ai"><span className="ds-live-dot" /> Habi – asistentul AI</span>
      </div>
      <div className="space-y-4 p-4 sm:p-5">
        <p className="ml-auto max-w-[92%] rounded-2xl border border-border bg-[color:var(--ds-bubble)] px-4 py-3 text-[15px] leading-relaxed">
          <span data-demo-typed>{DEMO_COMMAND.slice(0, f.chars)}</span>
          <span className="hero-demo__caret"><span className="ds-cursor" /></span>
          <span className="hero-demo__rest">{DEMO_COMMAND.slice(f.chars)}</span>
        </p>
        <div className="ds-card p-4">
          <p className="font-mono text-[11px] tracking-[0.12em] ds-ai uppercase">✦ Habi – asistentul AI · rulare</p>
          <ul className="mt-3 space-y-2.5 text-sm">
            {STEPS.map(([label, meta], index) => (
              <li key={label} data-done={index < f.done} className="hero-demo__step flex items-center gap-3">
                <span className="hero-demo__mark grid size-5 shrink-0 place-items-center rounded-full bg-[color:rgba(91,228,255,0.14)] ds-ai"><Check className="size-3" /></span>
                <span className="min-w-0 flex-1">{label}</span>
                <span className="hidden font-mono text-[11px] ds-text-3 sm:inline">{meta}</span>
              </li>
            ))}
            <li data-done={f.waiting} className="hero-demo__step flex items-center gap-3">
              <span className="hero-demo__mark grid size-5 shrink-0 place-items-center rounded-full border-2 border-[color:var(--ds-cyan)]"><span className="size-1.5 rounded-full bg-[color:var(--ds-cyan)]" /></span>
              <span className="min-w-0 flex-1">Pregătire pentru Imobiliare.ro și Storia</span>
              <span className="hidden font-mono text-[11px] ds-text-3 sm:inline">aștept aprobarea</span>
            </li>
          </ul>
          <div className="hero-demo__bar mt-4">
            <span data-demo-progress className="hero-demo__bar-fill" style={{ transform: `scaleX(${f.done / STEPS.length})` }} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
          <div className="rounded-2xl border border-[color:rgba(224,178,92,0.35)] bg-[color:rgba(224,178,92,0.05)] p-4">
            <p className="font-mono text-[11px] tracking-[0.12em] text-gold uppercase">Previzualizare anunț</p>
            <p className="mt-1.5 font-display text-base font-semibold">Apartament 3 camere, 78 mp, lângă metrou</p>
            <p className="mt-1 text-xs ds-text-2">Etaj 4/8 · lift · parcare inclusă</p>
          </div>
          <div className="grid gap-2">
            <span className={cn("ds-btn ds-btn-ai", f.pulse && "hero-demo__pulse")}>Aprobă și publică</span>
            <span className="ds-btn ds-btn-ghost">Revizuiește</span>
          </div>
        </div>
        <p className="font-mono text-[11px] ds-text-3">AI-ul propune, tu aprobi. Nimic nu se trimite fără acordul tău.</p>
      </div>
    </div>
  );
}
