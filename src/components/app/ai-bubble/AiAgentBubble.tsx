/**
 * Bula asistentului AI: un singur buton, pe orice pagină din /app, care deschide
 * panoul de chat fără să părăsească pagina. Fără asistentul activ pe agenție,
 * bula nu apare.
 */
import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { assistantPageContext, isLegacyAssistantPath } from "@/lib/ai/assistant/assistant";
import { AiAssistantPanel } from "./AiAssistantPanel";
import { AiRobot } from "./AiRobot";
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
        className="ai-agent-bubble lift fixed right-3 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-40 flex size-14 items-center justify-center gap-2 rounded-full border text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai focus-visible:ring-offset-2 focus-visible:ring-offset-background md:right-4 md:bottom-20 md:size-auto md:h-11 md:px-4 lg:bottom-5"
      >
        {/* Salută o singură dată, la încărcare: animația CSS are un număr fix de repetări. */}
        {/* În așteptare bula „respiră”; cât lucrează Habi, un inel se rotește în jurul robotului. */}
        <span aria-hidden className="habi-breath" />
        <span className="relative grid size-10 shrink-0 place-items-center md:size-8">
          {busy ? <HabiRing /> : null}
          <AiRobot hand waving thinking={busy} className="h-9 w-auto md:h-7" />
        </span>
        {busy ? <HabiTyping className="hidden md:inline" /> : <span className="hidden md:inline">Habi – asistentul AI</span>}
        <span aria-hidden className="ai-agent-bubble-dot hidden size-2 rounded-full bg-ai md:inline-block" />
      </Button>
      <AiAssistantPanel open={open} onOpenChange={setAssistantOpen} page={page} />
    </>
  );
}
