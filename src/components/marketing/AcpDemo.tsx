import { FileText, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { ReplayButton, Seq, useDemoTour } from "./home/demo-tour";

/** Textele demonstrației (fictive, fără prețuri), în ordinea în care apar. */
export const ACP_DEMO = {
  address: "Strada Exemplu, Militari, București",
  rooms: "2 camere",
  subject: "Proprietatea ta",
  found: "Comparabile găsite în zonă",
  range: "Interval de preț",
  zones: ["sub piață", "în piață", "peste piață"],
  report: "Raport PDF gata",
} as const;

/** Pașii explicați lângă demonstrație, în aceeași ordine. */
export const ACP_DEMO_STEPS = [
  "Se completează adresa și numărul de camere.",
  "Comparabilele apar pe hartă, pe rând.",
  "Prețul se așază într-un interval: sub piață, în piață sau peste piață.",
  "Raportul PDF este gata pentru client.",
];

/** Comparabilele fictive de pe harta stilizată (poziții în procente). */
const DOTS = [
  { x: 18, y: 30 },
  { x: 34, y: 70 },
  { x: 62, y: 22 },
  { x: 78, y: 58 },
  { x: 46, y: 84 },
  { x: 86, y: 28 },
];

/** Momentele demonstrației, în pași de `--dur-fast`. */
const AT = { address: 1, rooms: 4, dots: 8, found: 8 + DOTS.length * 2, fill: 10 + DOTS.length * 2, marker: 15 + DOTS.length * 2, report: 19 + DOTS.length * 2 };

const field = "rounded-lg border border-[color:var(--ds-line)] px-3 py-2";
const caption = "font-mono text-[11px] ds-text-3";

/**
 * Demonstrația analizei comparative de piață. Serverul trimite starea finală; după încărcare
 * pașii apar pe rând, doar din CSS (`demo-*`), o singură dată. „Rulează din nou” o repornește;
 * în afara ecranului și la hover/focus stă pe loc (`useDemoTour`).
 */
export function AcpDemo() {
  const tour = useDemoTour(1);

  return (
    <div {...tour.root} {...tour.pause} className="demo-tour grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div className="min-w-0">
        <h2 className="text-2xl font-semibold tracking-tight text-balance text-navy sm:text-3xl">De la adresă la raport, pas cu pas.</h2>
        <ol className="mt-5 space-y-3">
          {ACP_DEMO_STEPS.map((step, i) => (
            <li key={step} className="flex items-start gap-3 text-[15px] ds-text-2">
              <span className="font-mono text-xs leading-6 ds-ai">{String(i + 1).padStart(2, "0")}</span>
              {step}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ReplayButton tour={tour} />
          <p className="text-xs ds-text-3">Demonstrație cu date fictive.</p>
        </div>
      </div>

      <div key={tour.run} data-active="true" className="demo-screen demo-screen--flow ds-card min-w-0 overflow-hidden p-4 sm:p-5">
        <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className={field}>
            <p className={caption}>Adresă</p>
            <Seq i={AT.address} kind="demo-on" className="truncate text-sm font-medium">{ACP_DEMO.address}</Seq>
          </div>
          <div className={field}>
            <p className={caption}>Camere</p>
            <Seq i={AT.rooms} kind="demo-on" className="text-sm font-medium">{ACP_DEMO.rooms}</Seq>
          </div>
        </div>

        <div className="acp-demo-map relative mt-3 h-40 overflow-hidden rounded-lg border border-[color:var(--ds-line)] sm:h-44">
          <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5">
            <MapPin className="size-6 text-[color:var(--ds-gold)]" aria-hidden />
            <span className="rounded-full bg-[color:var(--ds-gold)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--ds-cyan-ink)]">{ACP_DEMO.subject}</span>
          </div>
          {DOTS.map((dot, i) => (
            <Seq
              key={i}
              i={AT.dots + i * 2}
              kind="demo-pop"
              className="acp-demo-dot absolute size-3 rounded-full bg-[color:var(--ds-cyan)]"
              style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
            />
          ))}
          <Seq i={AT.found} kind="demo-on" className={cn(caption, "absolute bottom-2 left-2.5 ds-ai")}>{ACP_DEMO.found}</Seq>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between gap-3">
            <p className={caption}>{ACP_DEMO.range}</p>
            <Seq i={AT.report} kind="demo-pop" className="flex shrink-0 items-center gap-1.5 rounded-full border border-[color:var(--ds-gold)] bg-[color:color-mix(in_oklab,var(--ds-gold)_14%,transparent)] px-3 py-1.5 text-xs font-medium">
              <FileText className="size-3.5" aria-hidden /> {ACP_DEMO.report}
            </Seq>
          </div>
          <div className="relative mt-3">
            <div className="h-2.5 overflow-hidden rounded-full bg-[color:var(--ds-line)]">
              <Seq i={AT.fill} kind="demo-fill" className="h-full origin-left rounded-full bg-[color:var(--ds-cyan)]" />
            </div>
            <Seq i={AT.marker} kind="demo-pop" className="absolute top-1/2 left-1/2 -mt-2.5 -ml-2.5 size-5 rounded-full border-2 border-[color:var(--ds-surface,white)] bg-[color:var(--ds-gold)]" />
          </div>
          <ul className="mt-2 grid grid-cols-3 text-center text-xs ds-text-3">
            {ACP_DEMO.zones.map((zone, i) => (
              <li key={zone} className={cn(i === 0 && "text-left", i === 2 && "text-right")}>
                {i === 1 ? <Seq i={AT.marker} kind="demo-on" className="font-semibold ds-ai">{zone}</Seq> : zone}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
