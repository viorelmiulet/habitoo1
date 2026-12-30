/**
 * Bula asistentului AI: un singur buton, pe orice pagină din /app, care deschide
 * panoul de chat fără să părăsească pagina. Fără asistentul activ pe agenție,
 * bula nu apare.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { assistantPageContext, isLegacyAssistantPath } from "@/lib/ai/assistant/assistant";
import { AiAssistantPanel } from "./AiAssistantPanel";
import { AiRobot } from "./AiRobot";
import { bubbleLift, measureBars } from "./bubble-lift";
import { HabiRing, HabiTyping } from "./HabiMotion";
import { rememberAssistantPage, setAssistantAvailable, setAssistantOpen, useAssistantBusy, useAssistantOpen } from "./assistant-store";

export function AiAgentBubble() {
  const location = useLocation();
  const { isEnabled } = useAiFeatures();
  const open = useAssistantOpen();
  const busy = useAssistantBusy();
  const { pathname, href } = location;

  useEffect(() => {
    if (!isLegacyAssistantPath(pathname)) rememberAssistantPage(href);
  }, [pathname, href]);

  const enabled = isEnabled("ai_assistant");
  useEffect(() => {
    setAssistantAvailable(enabled);
    return () => setAssistantAvailable(false);
  }, [enabled]);

  // Bula urcă deasupra unei bare de salvare lipite jos; barele apar și dispar odată cu pagina.
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const lift = bubbleLift(rect, measureBars());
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
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [enabled, pathname]);

  if (!enabled) return null;
  const page = assistantPageContext(pathname, location.search as Record<string, unknown>);
  return (
    <>
      <Button
        variant="ghost"
        data-testid="ai-agent-bubble"
        aria-label="Deschide Habi – asistentul AI"
        title="Deschide Habi – asistentul AI"
        aria-expanded={open}
        data-busy={busy ? "true" : "false"}
        onClick={() => setAssistantOpen(true)}
        ref={ref}
        className="ai-agent-bubble lift flex size-14 items-center justify-center gap-2 text-sm md:size-auto md:h-12 md:pl-1.5 md:pr-4"
      >
        {/* Salută o singură dată, la încărcare: animația CSS are un număr fix de repetări. */}
        {/* În așteptare bula „respiră”; cât lucrează Habi, un inel se rotește în jurul robotului. */}
        <span aria-hidden className="habi-breath" />
        <span className="habi-seat relative grid size-11 shrink-0 place-items-center md:size-9">
          {busy ? <HabiRing /> : null}
          <AiRobot hand waving thinking={busy} className="h-8 w-auto md:h-7" />
        </span>
        {busy ? <HabiTyping className="hidden md:inline" /> : <span className="hidden md:inline">Habi – asistentul AI</span>}
        <span aria-hidden className="ai-agent-bubble-dot hidden size-2 rounded-full md:inline-block" />
      </Button>
      <AiAssistantPanel open={open} onOpenChange={setAssistantOpen} page={page} />
    </>
  );
}
