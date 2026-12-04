/**
 * Bula asistentului AI: un singur buton, pe orice pagină din /app, care deschide
 * panoul de chat fără să părăsească pagina. Fără asistentul activ pe agenție,
 * bula nu apare.
 */
import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAiFeatures } from "@/hooks/use-ai-features";
import { assistantPageContext, isLegacyAssistantPath } from "@/lib/ai/assistant/assistant";
import { AiAssistantPanel } from "./AiAssistantPanel";
import { rememberAssistantPage, setAssistantOpen, useAssistantOpen } from "./assistant-store";

export function AiAgentBubble() {
  const location = useLocation();
  const { isEnabled } = useAiFeatures();
  const open = useAssistantOpen();
  const { pathname, href } = location;

  useEffect(() => {
    if (!isLegacyAssistantPath(pathname)) rememberAssistantPage(href);
  }, [pathname, href]);

  if (!isEnabled("ai_assistant")) return null;
  const page = assistantPageContext(pathname, location.search as Record<string, unknown>);
  return (
    <>
      <Button
        variant="ghost"
        data-testid="ai-agent-bubble"
        aria-label="Deschide asistentul AI"
        aria-expanded={open}
        onClick={() => setAssistantOpen(true)}
        className="ai-agent-bubble fixed right-3 bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-40 flex size-14 items-center justify-center gap-2 rounded-full border text-sm font-medium transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai focus-visible:ring-offset-2 focus-visible:ring-offset-background md:right-4 md:bottom-20 md:size-auto md:h-11 md:px-4 lg:bottom-5"
      >
        <Sparkles aria-hidden className="size-5 text-ai md:size-4" />
        <span className="hidden md:inline">Asistent AI</span>
        <span aria-hidden className="ai-agent-bubble-dot hidden size-2 rounded-full bg-ai md:inline-block" />
      </Button>
      <AiAssistantPanel open={open} onOpenChange={setAssistantOpen} page={page} />
    </>
  );
}
