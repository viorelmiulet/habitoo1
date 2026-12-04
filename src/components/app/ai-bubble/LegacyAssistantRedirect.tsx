/**
 * Paginile vechi Habitoo AI, AI CRM, Habitoo Manager și AI Marketing nu mai
 * există: linkul duce înapoi la pagina de pe care s-a venit (sau la Acasă), cu
 * panoul asistentului deschis.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "@tanstack/react-router";
import { legacyAssistantTarget } from "@/lib/ai/assistant/assistant";
import { lastAssistantPage, openAssistant } from "./assistant-store";

export function LegacyAssistantRedirect() {
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    openAssistant();
    router.history.replace(legacyAssistantTarget(lastAssistantPage()));
  }, [router]);
  return null;
}
