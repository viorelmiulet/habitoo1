import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { ReplayButton, Seq, useDemoTour } from "./home/demo-tour";

/** Textul de activare al paginii, împărțit în propoziții, fără să i se schimbe vreun cuvânt. */
export function activationSteps(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=\p{Lu})/u).filter(Boolean);
}

/**
 * Mini-demonstrația de pe pagina unui portal: pașii de activare apar pe rând, apoi cardul
 * portalului primește bifa „Publicat”. Serverul trimite starea finală; rulează o dată, doar din
 * CSS, stă pe loc în afara ecranului și la hover/focus și poate fi repornită.
 */
export function PortalActivationDemo({ name, text, steps: ownSteps, logo }: { name: string; text: string; steps?: readonly string[] | undefined; logo: ReactNode }) {
  const tour = useDemoTour(1);
  // Pașii scriși în setările portalului rămân întregi; altfel textul paginii, pe propoziții.
  const steps = ownSteps?.length ? ownSteps : activationSteps(text);
  const published = steps.length * 3 + 3;

  return (
    <div {...tour.root} {...tour.pause} className="demo-tour">
      <div key={tour.run} data-active="true" className="demo-screen demo-screen--flow space-y-5" style={{ pointerEvents: "auto" }}>
        <ul className="space-y-2.5 text-foreground">
          {steps.map((step, i) => (
            <li key={step}>
              <Seq i={i * 3 + 1} className="flex items-start gap-3">
                <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-[color:var(--ds-gold)]" />
                <span>{step}</span>
              </Seq>
            </li>
          ))}
        </ul>
        <Seq i={steps.length * 3 + 1} className="ds-card flex items-center gap-3 p-4" >
          <span className="shrink-0">{logo}</span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold break-words text-navy">{name}</p>
            <p className="truncate text-xs ds-text-3">Apartament 2 camere, zonă centrală</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Seq i={published} kind="demo-on" className="text-xs font-medium ds-ai">Publicat</Seq>
            <Seq i={published} kind="demo-pop" className="grid size-6 place-items-center rounded-full bg-[color:var(--ds-cyan)] text-[color:var(--ds-cyan-ink)]">
              <Check className="size-3.5" aria-hidden />
            </Seq>
          </div>
        </Seq>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ReplayButton tour={tour} />
        <p className="text-xs ds-text-3">Demonstrație cu date fictive.</p>
      </div>
    </div>
  );
}
