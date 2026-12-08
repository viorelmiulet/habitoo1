import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { Check, FileText, Mic, RotateCcw, Search } from "lucide-react";
import { prefersReducedMotion } from "@/components/motion/use-in-view-once";
import { Container, Eyebrow, Section } from "@/components/marketing/Section";
import { cn } from "@/lib/utils";

/** Pașii secțiunii „Habitoo pe telefon”. Textele sunt mereu în pagină; ecranele sunt decor, cu date fictive. */
export const PHONE_STEPS = [
  { id: "acasa", title: "Acasă", text: "Ziua ta dintr-o privire: ce ai de făcut și ce s-a schimbat, pe primul ecran." },
  { id: "proprietati", title: "Proprietăți cu filtre", text: "Găsești repede anunțul potrivit după tip, camere sau zonă." },
  { id: "fisa", title: "Fișa proprietății", text: "Poze, detalii și portalurile pe care e publicat anunțul, într-un singur loc." },
  { id: "contract", title: "Contract din buletin", text: "Fotografiezi actul de identitate, iar datele clientului se completează în contract. Tu le verifici." },
  { id: "dictare", title: "Dictezi în loc să scrii", text: "Spui detaliile proprietății, iar ele ajung în fișă, gata de verificat." },
] as const;

export const DICTATED_TEXT = "Apartament cu două camere, etajul trei, renovat recent, aproape de metrou.";

type SeqProps = { i: number; className?: string; children?: ReactNode; kind?: "phone-seq" | "phone-on" | "phone-dim" };

/** Un element care apare în ordinea `i` cât ecranul lui e activ; fără animație rămâne în starea finală. */
function Seq({ i, className, children, kind = "phone-seq" }: SeqProps) {
  return (
    <div className={cn(kind, className)} style={{ "--i": i } as CSSProperties}>
      {children}
    </div>
  );
}

const line = "border-[color:var(--ds-line)]";
const title = "font-display text-[15px] font-semibold";
const small = "text-[10px] ds-text-3";

function HomeScreen() {
  const tiles: [string, string][] = [["4", "vizionări"], ["7", "mesaje noi"], ["2", "contracte"]];
  const tasks = ["Sună clientul pentru vizionare", "Confirmă întâlnirea de după-amiază", "Reactualizează anunțul din centru"];
  return (
    <>
      <p className={small}>Bună dimineața</p>
      <p className={title}>Ziua ta</p>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {tiles.map(([value, label], i) => (
          <Seq key={label} i={i} className={cn("rounded-xl border p-2", line, i === 0 && "bg-[color:var(--ds-navy-card)]")}>
            <p className={cn("font-[family-name:var(--font-display)] text-lg font-bold", i === 0 && "text-[color:var(--ds-gold)]")}>{value}</p>
            <p className={cn("text-[9px]", i === 0 ? "text-[color:var(--ds-navy-card-text)]" : "ds-text-3")}>{label}</p>
          </Seq>
        ))}
      </div>
      <p className={cn(small, "mt-4 uppercase tracking-widest")}>De făcut azi</p>
      <div className="mt-2 space-y-1.5">
        {tasks.map((task, i) => (
          <Seq key={task} i={i + 3} className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[11px]", line)}>
            <span className={cn("size-3.5 shrink-0 rounded-full border", "border-[color:var(--ds-line-strong)]")} />
            {task}
          </Seq>
        ))}
      </div>
    </>
  );
}

function FilterScreen() {
  const chips = ["Apartament", "2 camere", "Zonă centrală"];
  const rows: [string, string, boolean][] = [
    ["Apartament 2 camere", "Zonă centrală", true],
    ["Casă 4 camere", "Zonă de nord", false],
    ["Apartament 2 camere", "Zonă centrală", true],
    ["Teren intravilan", "Zonă de vest", false],
  ];
  return (
    <>
      <p className={title}>Proprietăți</p>
      <div className={cn("mt-2 flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ds-text-3", line)}>
        <Search className="size-3" /> Caută
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {chips.map((chip, i) => (
          <span key={chip} className={cn("relative rounded-full border px-2 py-0.5 text-[10px]", line)}>
            <Seq i={i * 3 + 1} kind="phone-on" className="absolute -inset-px rounded-full border border-[color:var(--ds-gold)] bg-[color:color-mix(in_oklab,var(--ds-gold)_22%,transparent)]" />
            <span className="relative">{chip}</span>
          </span>
        ))}
      </div>
      <Seq i={10} kind="phone-on" className={cn(small, "mt-3")}>2 din 4 anunțuri se potrivesc</Seq>
      <div className="mt-2 space-y-1.5">
        {rows.map(([name, area, match], i) => (
          <div key={`${name}-${i}`} className={cn("flex items-center gap-2 rounded-xl border p-1.5", line, !match && "phone-dim")} style={{ "--i": 10 } as CSSProperties}>
            <span className="size-9 shrink-0 rounded-lg bg-[color:color-mix(in_oklab,var(--ds-cyan)_18%,transparent)]" />
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-medium">{name}</span>
              <span className={cn("block", small)}>{area}</span>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function PropertyScreen() {
  const specs = ["2 camere", "54 mp", "Etaj 3"];
  const portals = ["Portal A", "Portal B", "Portal C"];
  return (
    <>
      <Seq i={0} className="relative h-28 rounded-2xl bg-[linear-gradient(135deg,color-mix(in_oklab,var(--ds-cyan)_30%,transparent),color-mix(in_oklab,var(--ds-gold)_30%,transparent))]">
        <span className="absolute right-2 bottom-2 rounded-full bg-background px-1.5 py-0.5 text-[9px]">1 / 12 poze</span>
      </Seq>
      <Seq i={1} className="mt-3">
        <p className={title}>Apartament 2 camere</p>
        <p className={small}>Zonă centrală · preț la cerere</p>
      </Seq>
      <Seq i={2} className="mt-2 flex gap-1">
        {specs.map((spec) => (
          <span key={spec} className={cn("rounded-full border px-2 py-0.5 text-[10px]", line)}>{spec}</span>
        ))}
      </Seq>
      <p className={cn(small, "mt-4 uppercase tracking-widest")}>Publicat pe</p>
      <div className="mt-2 space-y-1.5">
        {portals.map((portal, i) => (
          <Seq key={portal} i={i * 2 + 4} className={cn("flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px]", line)}>
            {portal}
            <span className="grid size-4 place-items-center rounded-full bg-[color:var(--ds-cyan)] text-[color:var(--ds-cyan-ink)]"><Check className="size-2.5" /></span>
          </Seq>
        ))}
      </div>
    </>
  );
}

function ContractScreen() {
  const fields: [string, string][] = [
    ["Nume", "Maria Exemplu"],
    ["CNP", "• • • • • • • • • • • • •"],
    ["Act", "Seria XX · 000000"],
    ["Adresă", "Str. Exemplu nr. 1"],
  ];
  return (
    <>
      <p className={title}>Contract nou</p>
      <div className={cn("relative mt-2 flex gap-2 overflow-hidden rounded-xl border p-2", line)}>
        <span className="size-10 shrink-0 rounded-md bg-[color:color-mix(in_oklab,var(--ds-cyan)_18%,transparent)]" />
        <span className="flex-1 space-y-1.5 pt-1">
          <span className="block h-1.5 w-4/5 rounded-full bg-[color:var(--ds-line-strong)]" />
          <span className="block h-1.5 w-3/5 rounded-full bg-[color:var(--ds-line)]" />
          <span className="block h-1.5 w-2/3 rounded-full bg-[color:var(--ds-line)]" />
        </span>
        <span className="phone-scan absolute inset-x-0 top-0 h-0.5 bg-[color:var(--ds-cyan)]" />
      </div>
      <p className={cn(small, "mt-1")}>Act de identitate fotografiat</p>
      <div className="mt-3 space-y-1.5">
        {fields.map(([label, value], i) => (
          <div key={label} className={cn("rounded-xl border px-2.5 py-1.5", line)}>
            <p className="text-[9px] ds-text-3">{label}</p>
            <Seq i={i * 3 + 4} className="text-[11px] font-medium">{value}</Seq>
          </div>
        ))}
      </div>
      <Seq i={16} className="mt-3 flex items-center gap-1.5 text-[11px] ds-ai">
        <FileText className="size-3.5" /> Contract completat, de verificat
      </Seq>
    </>
  );
}

const WAVE = [0.4, 0.7, 1, 0.6, 0.85, 0.5, 0.95, 0.65, 0.45, 0.8, 1, 0.55, 0.75, 0.4];

function DictateScreen() {
  const words = DICTATED_TEXT.split(" ");
  return (
    <>
      <p className={title}>Descriere</p>
      <p className={small}>Dictare</p>
      <div className={cn("mt-2 min-h-24 rounded-xl border p-2.5 text-[11px] leading-relaxed", line)}>
        {words.map((word, i) => (
          <span key={`${word}-${i}`} className="phone-on" style={{ "--i": i * 1.5 + 2 } as CSSProperties}>{word} </span>
        ))}
      </div>
      <div className="mt-5 flex h-10 items-center justify-center gap-[3px]">
        {WAVE.map((h, i) => (
          <span key={i} className="phone-wave__bar h-full w-[3px] rounded-full bg-[color:var(--ds-cyan)]" style={{ "--h": h, "--i": i } as CSSProperties} />
        ))}
      </div>
      <div className="mt-4 grid place-items-center">
        <span className="grid size-12 place-items-center rounded-full bg-[color:var(--ds-gold)] text-[color:var(--ds-gold-ink)]"><Mic className="size-5" /></span>
        <p className={cn(small, "mt-2")}>Vorbește, noi scriem</p>
      </div>
    </>
  );
}

const SCREENS = [HomeScreen, FilterScreen, PropertyScreen, ContractScreen, DictateScreen];

/**
 * „Habitoo pe telefon”: un telefon desenat, cu cinci ecrane, și pașii lor. Serverul trimite toți
 * pașii și ecranele în starea finală. După încărcare, pașii avansează singuri: durata e bara de
 * progres din CSS, iar sfârșitul ei trece la pasul următor, așa că pauza din CSS oprește și ciclul.
 * Apăsarea unui pas oprește avansarea; „Rulează din nou” o repornește de la primul pas.
 */
export function PhoneTour() {
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const [motion, setMotion] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [zone, setZone] = useState<HTMLDivElement | null>(null);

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

  const paused = motion && (hover || focus || !onScreen);
  const pause = {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== "touch") setHover(true);
    },
    onPointerLeave: () => setHover(false),
    onFocus: () => setFocus(true),
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocus(false);
    },
  };

  // Sfârșitul barei de progres trece la pasul următor (ascultat direct pe element, nu prin timer).
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = fill.current;
    if (!el) return;
    const next = (event: Event) => {
      if (event.target === el) setIndex((i) => (i + 1) % PHONE_STEPS.length);
    };
    el.addEventListener("animationend", next);
    return () => el.removeEventListener("animationend", next);
  }, [index, run, playing]);

  const select = (i: number) => {
    setIndex(i);
    setPlaying(false);
  };
  const replay = () => {
    if (prefersReducedMotion()) return;
    setIndex(0);
    setRun((r) => r + 1);
    setMotion(true);
    setPlaying(true);
  };

  return (
    <Section id="pe-telefon" className="pb-0 sm:pb-0 lg:pb-0">
      <Container>
        <Eyebrow>Mobil</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-3xl text-balance sm:text-5xl">Habitoo pe telefon</h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed ds-text-2 sm:text-lg">Aceleași unelte și când ești pe teren, între două vizionări.</p>

        <div
          ref={setZone}
          className="phone-tour mt-12 grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16"
          data-play={motion ? "true" : undefined}
          data-hold={paused ? "true" : undefined}
          data-playing={playing ? "true" : "false"}
        >
          <div aria-hidden {...pause} className="relative mx-auto h-[540px] w-[270px] shrink-0 rounded-[42px] border border-[color:var(--ds-line-strong)] bg-[color:var(--ds-navy-card)] p-2.5 shadow-[0_40px_90px_-50px_rgba(14,30,43,0.6)]">
            <span className="absolute top-4 left-1/2 z-10 h-4 w-16 -translate-x-1/2 rounded-full bg-[color:var(--ds-navy-card)]" />
            <div className="relative h-full overflow-hidden rounded-[32px] bg-background">
              {SCREENS.map((Screen, i) => (
                <div key={`${PHONE_STEPS[i]?.id}-${run}`} className="phone-screen px-3.5 pt-10 pb-4" data-screen={PHONE_STEPS[i]?.id} data-active={i === index ? "true" : "false"}>
                  <Screen />
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0">
            <ol {...pause} className="space-y-2">
              {PHONE_STEPS.map((step, i) => {
                const active = i === index;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={() => select(i)}
                      aria-current={active ? "step" : undefined}
                      className={cn(
                        "grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-4 rounded-2xl border px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active ? "border-[color:var(--ds-line-strong)] bg-[color:var(--ds-wash-strong)]" : "border-transparent",
                      )}
                    >
                      <span className={cn("font-mono text-xs leading-7", active ? "text-[color:var(--ds-gold)]" : "ds-text-3")}>{String(i + 1).padStart(2, "0")}</span>
                      <span className="min-w-0">
                        <span className="block text-lg font-semibold">{step.title}</span>
                        <span className="mt-1 block text-sm leading-relaxed ds-text-2">{step.text}</span>
                        <span aria-hidden className="phone-tour__track mt-3 block">
                          {active && playing ? <span key={`${i}-${run}`} ref={fill} className="phone-tour__fill" /> : null}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-4">
              <button
                type="button"
                onClick={replay}
                className="motion-toggle inline-flex min-h-11 items-center gap-2 rounded-full border border-[color:var(--ds-line-strong)] px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <RotateCcw className="size-4" aria-hidden /> Rulează din nou
              </button>
              <p className="text-xs ds-text-3">Ecrane demonstrative, cu date fictive.</p>
            </div>
          </div>
        </div>
      </Container>
    </Section>
  );
}
