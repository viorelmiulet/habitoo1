/**
 * Robotul din colț (RB1): Habi ales de utilizator, întreg, pe orice pagină din /app; apăsat, deschide
 * panoul de chat fără să părăsească pagina. Fără asistentul activ pe agenție nu apare.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { assistantPageContext, isLegacyAssistantPath } from "@/lib/ai/assistant/assistant";
import { AiAssistantPanel } from "./AiAssistantPanel";
import { MyHabi, useHabiCopy } from "@/components/habi/habi-look-context";
import { bubbleLift, measureBars } from "./bubble-lift";
import { assistantShown, readAssistantSeen, rememberAssistantSeen } from "./assistant-shown";
import { useHabiHint, useHabiTourActive } from "@/components/app/habi-tour/tour-store";
import { rememberAssistantPage, setAssistantAvailable, setAssistantOpen, useAssistantBusy, useAssistantOpen } from "./assistant-store";

/** Habi salută o singură dată la intrarea în platformă, nu la fiecare pagină sau remontare. */
let greeted = false;
/** Doar pentru teste. */
export function resetHabiGreeting() {
  greeted = false;
}

export function AiAgentBubble({ owner }: { /** Utilizatorul conectat; ține minte ultimul răspuns al agenției. */ owner?: string | null }) {
  const habiCopy = useHabiCopy();
  const location = useLocation();
  const ai = useAiFeatures();
  const open = useAssistantOpen();
  const busy = useAssistantBusy();
  // În timpul turului robotul din colț nu se vede: el este ghidul.
  const touring = useHabiTourActive();
  // La prima deschidere a unei pagini robotul propune ghidul ei, o singură dată (TR2); apăsat atunci, îl pornește.
  const hint = useHabiHint();
  const { pathname, href } = location;

  useEffect(() => {
    if (!isLegacyAssistantPath(pathname)) rememberAssistantPage(href);
  }, [pathname, href]);

  // Cât răspunsul agenției nu a sosit (încărcare lentă, cerere eșuată), robotul rămâne cum a fost ultima dată.
  const answered = ai.hasAnswer ?? !ai.isLoading;
  const answer = ai.isEnabled("ai_assistant");
  const enabled = assistantShown({ answered, enabled: answer, remembered: readAssistantSeen(owner) });
  useEffect(() => {
    if (answered) rememberAssistantSeen(owner, answer);
  }, [answered, answer, owner]);
  useEffect(() => {
    setAssistantAvailable(enabled);
    return () => setAssistantAvailable(false);
  }, [enabled]);
  // Paginile lasă loc sub ultimul rând numai cât robotul e pe ecran.
  useEffect(() => {
    if (!enabled) return;
    document.documentElement.setAttribute("data-habi-corner", "");
    return () => document.documentElement.removeAttribute("data-habi-corner");
  }, [enabled]);

  const [wave, setWave] = useState(() => !greeted);
  useEffect(() => {
    if (enabled) greeted = true;
  }, [enabled]);
  useEffect(() => {
    if (busy) setWave(false);
  }, [busy]);

  // Robotul urcă deasupra unei bare de salvare lipite jos; barele apar și dispar odată cu pagina.
  const ref = useRef<HTMLButtonElement>(null);
  const restRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = ref.current;
      const mark = restRef.current;
      if (!el || !mark) return;
      const rect = el.getBoundingClientRect();
      // Semnul invizibil stă mereu la locul de odihnă al robotului, oricât ar fi el ridicat acum.
      const bottom = mark.getBoundingClientRect().top;
      const lift = bubbleLift({ left: rect.left, right: rect.right, top: bottom - rect.height, bottom }, measureBars(), window.innerHeight);
      const next = lift > 0 ? `${lift}px` : "";
      if (el.style.getPropertyValue("--habi-lift") !== next) {
        if (next) el.style.setProperty("--habi-lift", next);
        else el.style.removeProperty("--habi-lift");
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    // La capătul paginii bara își părăsește locul lipit; robotul coboară la loc.
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled, pathname]);

  if (!enabled) return null;
  const page = assistantPageContext(pathname, location.search as Record<string, unknown>);
  return (
    <>
      <button
        type="button"
        data-testid="ai-agent-bubble"
        aria-label={habiCopy.open}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-open={open ? "true" : "false"}
        data-busy={busy ? "true" : "false"}
        data-touring={touring ? "true" : undefined}
        data-hint={hint ? "true" : undefined}
        onClick={() => {
          if (hint) hint.start();
          else setAssistantOpen(true);
        }}
        ref={ref}
        className="habi-bub"
      >
        {/* Salutul e o animație CSS cu număr fix de repetări; apoi robotul doar clipește și plutește. */}
        <MyHabi state={busy ? "think" : wave ? "hi" : "idle"} />
        <span aria-hidden className="habi-bub-say">{hint ? hint.text : "Cu ce te ajut?"}</span>
      </button>
      {/* Cititorul de ecran aude propunerea o dată; numele butonului rămâne același. */}
      <span role="status" className="sr-only" data-testid="habi-hint-status">{hint ? hint.text : ""}</span>
      <i ref={restRef} aria-hidden data-habi-rest className="habi-bub-rest" />
      <AiAssistantPanel open={open} onOpenChange={setAssistantOpen} page={page} />
    </>
  );
}
