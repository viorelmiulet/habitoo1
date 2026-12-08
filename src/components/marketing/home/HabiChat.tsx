import { CalendarCheck, CheckCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { ReplayButton, Seq, useDemoTour } from "./demo-tour";

/** Textele conversației demonstrative (fictive), în ordinea în care apar. */
export const HABI_CHAT = {
  ask: "Bună ziua, mai e disponibil apartamentul din Militari?",
  draftTitle: "Habi a pregătit răspunsul",
  draft: "Bună ziua, da, oferta este disponibilă: https://www.habitoo.ro/oferta/… Cu ce informații vă putem ajuta?",
  viewing: "Mulțumim. Am putea veni la o vizionare săptămâna aceasta?",
  slotTitle: "Habi propune un interval",
  slot: "Sigur, vă putem aștepta joi, între orele 17 și 18. Vă convine?",
  calendar: "Vizionare adăugată în calendar",
} as const;

/** Pașii explicați lângă conversație, în aceeași ordine. */
export const HABI_CHAT_STEPS = [
  "Clientul întreabă pe WhatsApp.",
  "Habi pregătește răspunsul, cu linkul ofertei.",
  "Tu îl trimiți sau îl editezi.",
  "Vizionarea stabilită ajunge în calendar.",
];

/** Momentele conversației, în pași de `--dur-fast`. */
const AT = { ask: 1, typing1: 5, draft: 11, press: 18, delivered: 21, read: 27, typing2: 30, viewing: 36, typing3: 40, slot: 46, calendar: 54 };

const bubble = "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed";
const incoming = cn(bubble, "self-start bg-[color:var(--ds-bubble)]");
const habiCard = "max-w-[85%] self-end rounded-2xl border border-[color:color-mix(in_oklab,var(--ds-cyan)_45%,transparent)] bg-[color:color-mix(in_oklab,var(--ds-cyan)_6%,transparent)] px-3.5 py-3 text-sm leading-relaxed";
const label = "flex items-center gap-1.5 font-mono text-[11px] ds-ai";
const fakeButton = "rounded-full px-3 py-1 text-xs font-medium";

/**
 * Conversația WhatsApp din secțiunea despre Habi. Serverul trimite toată conversația, în starea
 * finală; după încărcare mesajele apar pe rând, doar din CSS (`demo-*`), o singură dată.
 * „Rulează din nou” o repornește; în afara ecranului stă pe loc (`useDemoTour`).
 */
export function HabiChat() {
  const tour = useDemoTour(1);

  return (
    <div {...tour.root} className="demo-tour mt-12 grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
      <div className="min-w-0">
        <h3 className="text-2xl text-balance sm:text-3xl">De la întrebare la vizionare, într-o conversație.</h3>
        <ol className="mt-5 space-y-3">
          {HABI_CHAT_STEPS.map((step, i) => (
            <li key={step} className="flex items-start gap-3 text-[15px] ds-text-2">
              <span className="font-mono text-xs leading-6 ds-ai">{String(i + 1).padStart(2, "0")}</span>
              {step}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <ReplayButton tour={tour} />
          <p className="text-xs ds-text-3">Conversație demonstrativă, cu date fictive.</p>
        </div>
      </div>

      <div key={tour.run} data-active="true" className="demo-screen demo-screen--flow ds-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-[color:var(--ds-line)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Client</p>
            <div className="relative h-4 font-mono text-[11px] ds-text-3" aria-hidden>
              <Seq i={AT.typing2} kind="demo-blip" className="absolute inset-0">scrie…</Seq>
              <Seq i={AT.typing1} kind="demo-blip" className="absolute inset-0 ds-ai">Habi scrie…</Seq>
              <Seq i={AT.typing3} kind="demo-blip" className="absolute inset-0 ds-ai">Habi scrie…</Seq>
            </div>
          </div>
          <Seq i={AT.calendar} kind="demo-pop" className="flex shrink-0 items-center gap-1.5 rounded-full border border-[color:var(--ds-gold)] bg-[color:color-mix(in_oklab,var(--ds-gold)_14%,transparent)] px-3 py-1.5 text-xs font-medium">
            <CalendarCheck className="size-3.5" aria-hidden /> {HABI_CHAT.calendar}
          </Seq>
        </div>

        <div className="flex flex-col gap-2.5 p-4">
          <Seq i={AT.ask} className={incoming}>{HABI_CHAT.ask}</Seq>

          <Seq i={AT.draft} className={habiCard}>
            <p className={label}><Sparkles className="size-3.5" aria-hidden /> {HABI_CHAT.draftTitle}</p>
            <p className="mt-1.5 break-words">{HABI_CHAT.draft}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Seq i={AT.press} kind="demo-press" className={cn(fakeButton, "bg-[color:var(--ds-cyan)] text-[color:var(--ds-cyan-ink)]")}>Trimite</Seq>
              <span className={cn(fakeButton, "border border-[color:var(--ds-line-strong)]")}>Editează</span>
              <div className="relative ml-auto flex h-5 items-center gap-1 text-[11px]">
                <Seq i={AT.delivered} kind="demo-on" className="relative size-4">
                  <CheckCheck className="absolute inset-0 size-4 ds-text-3" aria-hidden />
                  <Seq i={AT.read} kind="demo-on" className="absolute inset-0 ds-ai">
                    <CheckCheck className="size-4" aria-hidden />
                  </Seq>
                </Seq>
                <div className="relative h-4 w-10">
                  <Seq i={AT.delivered} kind="demo-blip" className="absolute inset-0 ds-text-3">Livrat</Seq>
                  <Seq i={AT.read} kind="demo-on" className="absolute inset-0 ds-ai">Citit</Seq>
                </div>
              </div>
            </div>
          </Seq>

          <Seq i={AT.viewing} className={incoming}>{HABI_CHAT.viewing}</Seq>

          <Seq i={AT.slot} className={habiCard}>
            <p className={label}><Sparkles className="size-3.5" aria-hidden /> {HABI_CHAT.slotTitle}</p>
            <p className="mt-1.5">{HABI_CHAT.slot}</p>
          </Seq>
        </div>
      </div>
    </div>
  );
}
