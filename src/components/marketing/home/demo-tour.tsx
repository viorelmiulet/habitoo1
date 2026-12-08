import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { prefersReducedMotion } from "@/components/motion/use-in-view-once";
import { cn } from "@/lib/utils";

/**
 * Ciclul comun al demonstrațiilor de pe pagina principală (telefonul, ecranul de desktop).
 * Serverul trimite toate ecranele în starea finală. După încărcare, pașii avansează singuri:
 * durata e bara de progres din CSS, iar sfârșitul ei trece la pasul următor, așa că pauza din
 * CSS (`data-hold`: hover, focus, în afara ecranului) oprește și ciclul. Alegerea unui pas
 * oprește avansarea; `replay` o repornește de la primul pas. Cu mișcare redusă nu pornește.
 */
export function useDemoTour(count: number) {
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const [motion, setMotion] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [zone, setZone] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    setMotion(true);
    setPlaying(true);
  }, []);

  useEffect(() => {
    if (!motion || !zone || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setOnScreen(entries.at(-1)?.isIntersecting ?? true), { threshold: 0.2 });
    io.observe(zone);
    return () => io.disconnect();
  }, [motion, zone]);

  // Sfârșitul barei de progres trece la pasul următor (ascultat direct pe element, nu prin timer).
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = fill.current;
    if (!el) return;
    const next = (event: Event) => {
      if (event.target === el) setIndex((i) => (i + 1) % count);
    };
    el.addEventListener("animationend", next);
    return () => el.removeEventListener("animationend", next);
  }, [index, run, playing, count]);

  const hold = motion && (hover || focus || !onScreen);

  return {
    index,
    run,
    playing,
    fill,
    /** Pe elementul care cuprinde ecranele și pașii. */
    root: {
      ref: setZone,
      "data-play": motion ? "true" : undefined,
      "data-hold": hold ? "true" : undefined,
      "data-playing": playing ? "true" : "false",
    },
    /** Pe zonele unde hover-ul și focusul opresc ciclul. */
    pause: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType !== "touch") setHover(true);
      },
      onPointerLeave: () => setHover(false),
      onFocus: () => setFocus(true),
      onBlur: (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
      },
    },
    select: (i: number) => {
      setIndex(i);
      setPlaying(false);
    },
    replay: () => {
      if (prefersReducedMotion()) return;
      setIndex(0);
      setRun((r) => r + 1);
      setMotion(true);
      setPlaying(true);
    },
  };
}

export type DemoTour = ReturnType<typeof useDemoTour>;

/** Un element care apare în ordinea `i` cât ecranul lui e activ; fără animație rămâne în starea finală. */
export function Seq({
  i,
  className,
  children,
  kind = "demo-seq",
  style,
}: {
  i: number;
  className?: string;
  children?: ReactNode;
  kind?: "demo-seq" | "demo-on" | "demo-dim" | "demo-pop" | "demo-move" | "demo-blip" | "demo-press" | "demo-lit" | "demo-fill";
  style?: CSSProperties;
}) {
  return (
    <div className={cn(kind, className)} style={{ ...style, "--i": i } as CSSProperties}>
      {children}
    </div>
  );
}

/** Bara de progres de sub pasul `i`; se umple doar cât pasul e activ și ciclul rulează. */
export function TourProgress({ tour, i, className }: { tour: DemoTour; i: number; className?: string }) {
  return (
    <span aria-hidden className={cn("demo-tour__track block", className)}>
      {i === tour.index && tour.playing ? <span key={`${i}-${tour.run}`} ref={tour.fill} className="demo-tour__fill" /> : null}
    </span>
  );
}

export function ReplayButton({ tour }: { tour: DemoTour }) {
  return (
    <button
      type="button"
      onClick={tour.replay}
      className="motion-toggle inline-flex min-h-11 items-center gap-2 rounded-full border border-[color:var(--ds-line-strong)] px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <RotateCcw className="size-4" aria-hidden /> Rulează din nou
    </button>
  );
}
