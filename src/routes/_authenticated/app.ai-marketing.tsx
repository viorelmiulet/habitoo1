/**
 * Pagină retrasă: asistentul AI se deschide acum din bula din colț. Linkul vechi
 * redirecționează către pagina anterioară sau către Acasă, cu panoul deschis.
 */
import { createFileRoute } from "@tanstack/react-router";
import { LegacyAssistantRedirect } from "@/components/app/ai-bubble/LegacyAssistantRedirect";

export const Route = createFileRoute("/_authenticated/app/ai-marketing")({
  component: LegacyAssistantRedirect,
});
